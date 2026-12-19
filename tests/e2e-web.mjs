// Website <-> extension test. Serves dist-web/, opens it in one browser (phone-sized window, no extension) and the
// extension in another. They pair through the UI, the extension sends a file to the website, the website sends a
// file back, and both arrive byte for byte identical (SHA-256).
//   npm run build:site && npm run e2e:web        HOPDROP_E2E_MB=300 for a bigger file
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const MB = Number(process.env.HOPDROP_E2E_MB || 120);
const PORT = 4173;
const work = mkdtempSync(join(process.env.HOPDROP_E2E_TMP || tmpdir(), 'hopdrop-web-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

function makeFile(path, mb) {
  const buf = randomBytes(mb * 1024 * 1024);
  writeFileSync(path, buf);
  return sha(buf);
}

async function until(what, fn, timeout = 120000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(500);
  }
  throw new Error(`timed out: ${what}`);
}

const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'preview', '--mode', 'web', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
let ext, web;
try {
  await until('preview server', async () => (await fetch(`http://localhost:${PORT}/app`)).ok, 30000);
  const toWeb = join(work, 'to-web.bin');
  const toExt = join(work, 'to-extension.bin');
  const hashToWeb = makeFile(toWeb, MB);
  const hashToExt = makeFile(toExt, Math.max(5, Math.round(MB / 4)));

  // Extension side.
  const prof = join(work, 'ext');
  const downloads = join(work, 'ext-downloads');
  mkdirSync(join(prof, 'Default'), { recursive: true });
  mkdirSync(downloads, { recursive: true });
  writeFileSync(join(prof, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
  ext = await puppeteer.launch({ headless: true, userDataDir: prof, enableExtensions: [resolve('dist')], protocolTimeout: 120000 });
  const sw = await ext.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
  const extId = new URL(sw.url()).host;
  const pe = await ext.newPage();
  await pe.goto(`chrome-extension://${extId}/app.html`);
  await pe.waitForSelector('[aria-label="Your device code"]');

  // Website side, phone-sized.
  web = await puppeteer.launch({ headless: true, userDataDir: join(work, 'web'), protocolTimeout: 120000 });
  const pw = await web.newPage();
  pw.on('pageerror', (e) => log('web pageerror', e.message));
  await pw.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pw.goto(`http://localhost:${PORT}/app?e2e`);
  await pw.waitForSelector('[aria-label="Your device code"]');

  const code = (page) => page.$eval('[aria-label="Your device code"]', (el) => el.textContent.trim());
  await until('both online', async () => (await pe.$eval('body', (b) => /online/i.test(b.innerText))) && (await pw.$eval('body', (b) => /online/i.test(b.innerText))));
  const ce = await code(pe);
  const cw = await code(pw);
  log(`extension ${ce}, website ${cw}`);

  // Website adds the extension through its UI; the extension accepts the "wants to connect" request.
  await pw.type('input[aria-label="Device code"]', ce);
  await pw.keyboard.press('Enter');
  await until('request on extension', () => pe.$eval('body', (b) => /wants to connect/i.test(b.textContent)));
  await pe.$$eval('button', (bs) => bs.find((b) => b.textContent.trim() === 'Add')?.click());
  await until('paired', () => pw.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.paired && d.pairedBack && d.online)));
  log('paired');
  await pw.screenshot({ path: join(process.env.HOPDROP_SHOTS || work, 'web-app-mobile.png'), fullPage: true });

  // Extension -> website.
  const t0 = Date.now();
  await (await pe.$('input[type="file"][multiple]')).uploadFile(toWeb);
  await pe.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Send \d+ file/.test(b.textContent.trim())));
  await pe.$$eval('button', (bs) => [...bs].find((b) => /^Send \d+ file/.test(b.textContent.trim()))?.click());
  const got = await until(
    'website received',
    () =>
      pw.evaluate(async () => {
        const t = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in' && x.kind === 'files');
        if (t?.status === 'failed') throw new Error(t.error);
        if (t?.status !== 'done') return null;
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('hopdrop-incoming');
        const f = await (await dir.getFileHandle(t.files[0].saved.key)).getFile();
        const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
        return { size: f.size, hash: Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('') };
      }),
    600000,
  );
  if (got.hash !== hashToWeb) throw new Error('extension -> website: hash mismatch');
  log(`extension -> website: ${MB} MB in ${((Date.now() - t0) / 1000).toFixed(1)} s, sha256 matches`);
  if (!(await pw.$('[data-celebration]'))) throw new Error('no completion animation on the website after receiving');
  log('completion animation shown on the website');

  // Website -> extension, through the website's file picker.
  await (await pw.$('input[type="file"][multiple]')).uploadFile(toExt);
  await pw.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Send \d+ file/.test(b.textContent.trim())));
  await pw.$$eval('button', (bs) => [...bs].find((b) => /^Send \d+ file/.test(b.textContent.trim()))?.click());
  const target = join(downloads, 'DropKiwi', 'to-extension.bin');
  await until('extension saved it', async () => existsSync(target) && statSync(target).size === statSync(toExt).size && !existsSync(`${target}.crdownload`), 600000);
  await sleep(500);
  if (sha(readFileSync(target)) !== hashToExt) throw new Error('website -> extension: hash mismatch');
  log('website -> extension: sha256 matches');
  log('PASS');
} catch (e) {
  log('FAIL', e);
  process.exitCode = 1;
} finally {
  await ext?.close().catch(() => undefined);
  await web?.close().catch(() => undefined);
  server.kill();
  if (!process.env.HOPDROP_E2E_KEEP) rmSync(work, { recursive: true, force: true });
}
