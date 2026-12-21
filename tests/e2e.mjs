// End-to-end test: two separate browsers (two profiles = two "computers"), each with the built extension.
// They pair by code over the real signalling server, then A sends a big file (default 2.2 GB, over the 2 GB mark)
// to B while B has no DropKiwi page open (the offscreen engine receives), B sends text back, and the received file
// is compared byte for byte (SHA-256) with the original.
//   npm run build && npm run e2e            HOPDROP_E2E_MB=500 npm run e2e   (smaller file)
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const DIST = resolve('dist');
const MB = Number(process.env.HOPDROP_E2E_MB || 2200);
const work = mkdtempSync(join(process.env.HOPDROP_E2E_TMP || tmpdir(), 'hopdrop-e2e-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

async function makeFile(path, mb) {
  const out = createWriteStream(path);
  const block = randomBytes(1024 * 1024);
  for (let i = 0; i < mb; i++) {
    block.writeUInt32LE(i, 0); // every MB differs, so a misplaced block would change the hash
    if (!out.write(Buffer.from(block))) await once(out, 'drain');
  }
  out.end();
  await once(out, 'finish');
}

async function sha256(path) {
  const h = createHash('sha256');
  for await (const c of createReadStream(path, { highWaterMark: 8 * 1024 * 1024 })) h.update(c);
  return h.digest('hex');
}

async function launch(name) {
  const profile = join(work, `profile-${name}`);
  const downloads = join(work, `downloads-${name}`);
  mkdirSync(join(profile, 'Default'), { recursive: true });
  mkdirSync(downloads, { recursive: true });
  writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false, directory_upgrade: true } }));
  const browser = await puppeteer.launch({
    headless: process.env.HOPDROP_E2E_HEADFUL ? false : true,
    userDataDir: profile,
    enableExtensions: [DIST],
    args: ['--no-first-run', '--no-default-browser-check'],
    protocolTimeout: 60000,
  });
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'), { timeout: 30000 });
  const id = new URL(sw.url()).host;
  return { name, browser, id, downloads };
}

/** Reads the engine state from an extension page through the same channel the UI uses. */
async function state(page) {
  return page.evaluate(
    () =>
      new Promise((res, rej) => {
        const bc = new BroadcastChannel('hopdrop-engine');
        const t = setTimeout(() => rej(new Error('no state')), 8000);
        bc.onmessage = (e) => {
          if (e.data?.kind === 'state') {
            clearTimeout(t);
            bc.close();
            res(e.data.state);
          }
        };
        bc.postMessage({ kind: 'hello' });
      }),
  );
}

async function waitFor(page, what, fn, timeout = 60000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await state(page);
      if (fn(last)) return last;
    } catch {
      /* engine still starting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${what}. Last state: ${JSON.stringify(last?.me)} ${JSON.stringify(last?.transfers?.slice(0, 2))}`);
}

async function openApp(x) {
  const page = await x.browser.newPage();
  page.on('pageerror', (e) => log(x.name, 'pageerror', e.message));
  page.on('console', (m) => m.type() === 'error' && log(x.name, 'console', m.text()));
  await page.goto(`chrome-extension://${x.id}/app.html`);
  await page.waitForSelector('[aria-label="Your device code"]', { timeout: 30000 });
  return page;
}

let A, B;
try {
  log(`work dir ${work}`);
  const src = join(work, 'big-test-file.bin');
  log(`writing a ${MB} MB test file…`);
  await makeFile(src, MB);
  const srcHash = await sha256(src);
  log(`source sha256 ${srcHash.slice(0, 16)}…`);

  [A, B] = await Promise.all([launch('A'), launch('B')]);
  const [pa, pb] = await Promise.all([openApp(A), openApp(B)]);
  const [sa, sb] = await Promise.all([waitFor(pa, 'A online', (s) => s.me.status === 'online'), waitFor(pb, 'B online', (s) => s.me.status === 'online')]);
  log(`A = ${sa.me.code}, B = ${sb.me.code}, both online`);

  // A made-up code is refused and not saved: no device answers it.
  {
    const ABC = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
    const fake = Array.from(randomBytes(8), (b) => ABC[b % ABC.length]).join('');
    await pa.type('input[aria-label="Device code"]', `${fake.slice(0, 4)}-${fake.slice(4)}`);
    await pa.keyboard.press('Enter');
    await pa.waitForFunction(() => [...document.querySelectorAll('p')].some((p) => p.textContent?.startsWith('No device with the code')), { timeout: 40000 });
    const after = await state(pa);
    if (after.devices.some((d) => d.code === fake)) throw new Error('a made-up code was saved');
    log(`made-up code ${fake} refused, not saved`);
  }

  // Pair through the UI the way people do: A types B's code and presses Add; B is asked and presses Accept.
  await pa.click('input[aria-label="Device code"]');
  await pa.keyboard.down('Control');
  await pa.keyboard.press('KeyA');
  await pa.keyboard.up('Control');
  await pa.keyboard.press('Backspace');
  await pa.type('input[aria-label="Device code"]', `${sb.me.code.slice(0, 4)}-${sb.me.code.slice(4)}`.toLowerCase());
  await pa.keyboard.press('Enter');
  await pb.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Accept'), { timeout: 40000 });
  await pb.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Accept')?.click());
  await waitFor(pa, 'A sees B online', (s) => s.devices.some((d) => d.code === sb.me.code && d.online && d.paired && d.pairedBack));
  await waitFor(pb, 'B sees A online', (s) => s.devices.some((d) => d.code === sa.me.code && d.online && d.paired && d.pairedBack));
  log('paired both ways');


  // B closes its DropKiwi page: receiving must still work (offscreen engine).
  await pb.close();
  const watch = (await B.browser.pages())[0] ?? (await B.browser.newPage());
  await watch.goto(`chrome-extension://${B.id}/popup.html`);

  const input = await pa.$('input[type="file"][multiple]');
  await input.uploadFile(src);
  await pa.waitForSelector('[data-held]');
  await pa.$eval('[data-send]', (b) => b.click()); // the only device is chosen already
  log('sending…');
  const t0 = Date.now();
  let lastPct = -1;
  await waitFor(
    pa,
    'transfer done on A',
    (s) => {
      const t = s.transfers.find((x) => x.direction === 'out');
      if (t && t.total) {
        const pct = Math.floor((t.done / t.total) * 10) * 10;
        if (pct !== lastPct) {
          lastPct = pct;
          log(`  ${t.status} ${pct}%  ${(t.speed / 1048576).toFixed(1)} MB/s`);
        }
      }
      if (t && ['failed', 'cancelled', 'declined'].includes(t.status)) throw new Error(`transfer ${t.status}: ${t.error}`);
      return t?.status === 'done';
    },
    30 * 60 * 1000,
  );
  const secs = (Date.now() - t0) / 1000;
  log(`sent ${MB} MB in ${secs.toFixed(1)} s (${(MB / secs).toFixed(1)} MB/s)`);

  const sbDone = await waitFor(watch, 'B received', (s) => s.transfers.some((t) => t.direction === 'in' && t.status === 'done'));
  log(`B status: ${sbDone.transfers[0].status}`);

  // Wait for Chrome to finish writing it into Downloads/DropKiwi.
  const outDir = join(B.downloads, 'DropKiwi');
  const target = join(outDir, 'big-test-file.bin');
  const end = Date.now() + 10 * 60 * 1000;
  while (Date.now() < end && !(existsSync(target) && statSync(target).size === MB * 1024 * 1024 && !readdirSync(outDir).some((f) => f.endsWith('.crdownload')))) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!existsSync(target)) throw new Error(`not saved: ${existsSync(outDir) ? readdirSync(outDir) : 'no DropKiwi folder'}`);
  const gotHash = await sha256(target);
  if (gotHash !== srcHash) throw new Error(`hash mismatch ${gotHash} != ${srcHash}`);
  log(`received file matches (sha256), ${statSync(target).size} bytes`);

  // Text back from B (popup page only) to A.
  await watch.evaluate(
    (code) =>
      new Promise((res) => {
        const bc = new BroadcastChannel('hopdrop-engine');
        bc.onmessage = (e) => e.data?.kind === 'res' && res(e.data);
        bc.postMessage({ kind: 'cmd', id: 'x1', cmd: 'sendText', args: [code, 'https://example.com/hello'] });
      }),
    sa.me.code,
  );
  await waitFor(pa, 'text on A', (s) => s.transfers.some((t) => t.direction === 'in' && t.kind === 'text' && t.status === 'done' && t.text === 'https://example.com/hello'));
  log('text received on A');

  // The staging copy is removed once Chrome has the file.
  await new Promise((r) => setTimeout(r, 2000));
  log('PASS');
} catch (e) {
  log('FAIL', e);
  process.exitCode = 1;
} finally {
  await A?.browser.close().catch(() => undefined);
  await B?.browser.close().catch(() => undefined);
  if (!process.env.HOPDROP_E2E_KEEP) rmSync(work, { recursive: true, force: true });
}
