// The connected / disconnected island. Two browsers open the website: they pair, both show "Connected"; one closes,
// the other shows "Disconnected"; a device that comes back after a crash (no goodbye) is accepted again quickly.
//   npm run build:web && npm run preview:web (in another terminal) && node tests/e2e-connect.mjs [screenshot dir]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const shots = process.argv[2];
const work = mkdtempSync(join(tmpdir(), 'hopdrop-connect-'));
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
/** Ends the browser with all its processes, as a crash does; a part left over would keep its storage locked. */
const kill = (x) => (process.platform === 'win32' ? execFileSync('taskkill', ['/T', '/F', '/PID', String(x.process().pid)], { stdio: 'ignore' }) : x.process().kill('SIGKILL'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const island = (p, kind, timeout = 20000) => p.waitForSelector(`[data-connection="${kind}"]`, { timeout });
const linked = (p) => p.waitForFunction(() => window.__hopdrop.getState().devices.some((d) => d.paired && d.pairedBack && d.online), { timeout: 30000 });

const open = async (b, phone, theme = 'light') => {
  const p = await b.newPage();
  if (phone) {
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
  } else await p.setViewport({ width: 1440, height: 900 });
  await p.evaluateOnNewDocument((t) => localStorage.setItem('hopdrop:theme', t), theme);
  await p.goto(`${SITE}/app?e2e`);
  await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
  return p;
};
const me = (p) => p.evaluate(() => window.__hopdrop.getState().me.code);

const a = await puppeteer.launch({ headless: true, userDataDir: join(work, 'a') });
let b = await puppeteer.launch({ headless: true, userDataDir: join(work, 'b') });
try {
  const [pa, pb] = await Promise.all([open(a, false), open(b, true, 'dark')]);
  const ca = await me(pa);

  // The phone scans while the code is open on the computer: it opens the home page address with the code in it (and a
  // key from an older app, which no longer skips the question). Nothing is connected before somebody accepts.
  const answer = async (p, yes) => {
    await p.waitForSelector('[data-asks]', { timeout: 30000 });
    await p.$$eval('[data-asks] button', (l, t) => l.find((x) => x.textContent.trim() === t).click(), yes ? 'Accept' : 'Decline');
  };
  const scan = async () => {
    await pb.goto('about:blank');
    await pb.goto(`${SITE}/?e2e#c=${ca}&k=oldkey123456`);
  };
  await scan();
  await pa.waitForSelector('[data-asks]', { timeout: 30000 });
  await sleep(900);
  if (shots) await Promise.all([pa.screenshot({ path: join(shots, 'ask-desktop.png') }), pb.screenshot({ path: join(shots, 'ask-phone-waiting.png') })]);
  if (await pa.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.paired))) throw new Error('connected without asking');
  if (await pa.$('[data-connection]')) throw new Error('shown before the other side accepted');
  await answer(pa, false);
  await pb.waitForSelector('[data-declined]', { timeout: 10000 });
  if (shots) await pb.screenshot({ path: join(shots, 'ask-phone-declined.png') });
  if (await pb.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.paired))) throw new Error('still saved after a no');
  if (await pa.$('[data-asks]')) throw new Error('still asking after a no');
  log('declined, and the phone says so');
  await pa.$$eval('button', (l) => l.find((x) => /QR code/.test(x.ariaLabel ?? ''))?.click());
  await scan();
  if (shots) {
    await pa.waitForSelector('[data-asks]', { timeout: 30000 });
    await sleep(700);
    await pa.screenshot({ path: join(shots, 'ask-desktop-2.png') });
  }
  await answer(pa, true);
  if (shots) await Promise.all([pa.waitForSelector('[data-stage]'), pb.waitForSelector('[data-stage]')]);
  await Promise.all([island(pa, 'on'), island(pb, 'on')]);
  log('both sides show Connected');
  if (shots) {
    await sleep(700);
    await Promise.all([pa.screenshot({ path: join(shots, 'conn-desktop-1.png') }), pb.screenshot({ path: join(shots, 'conn-phone-1.png') })]);
    await sleep(800);
    await Promise.all([pa.screenshot({ path: join(shots, 'conn-desktop-2.png') }), pb.screenshot({ path: join(shots, 'conn-phone-2.png') })]);
  }
  await pa.waitForSelector('[data-connection]', { hidden: true, timeout: 6000 }); // and it goes away by itself

  // The phone's browser dies without a goodbye and comes straight back.
  // Chrome writes localStorage to disk late, up to a minute after many changes. Killed before that it forgets the new
  // device, which is Chrome's to decide and not what is tested here.
  await sleep(65000);
  kill(b);
  await sleep(1500);
  b = await puppeteer.launch({ headless: true, userDataDir: join(work, 'b') });
  const from = Date.now();
  const pb2 = await open(b, true);
  await linked(pb2).catch(async (e) => {
    const list = (p) => p.evaluate(() => JSON.stringify([window.__hopdrop.getState().me.code, window.__hopdrop.getState().me.status, ...window.__hopdrop.getState().devices.map((d) => [d.code, d.paired, d.pairedBack, d.online])]));
    throw new Error(`not connected again: phone ${await list(pb2)}, computer ${await list(pa)}. ${e.message}`);
  });
  log(`back after a crash, connected again in ${((Date.now() - from) / 1000).toFixed(1)} s`);

  // A clean close shows Disconnected on the other side.
  await pb2.close({ runBeforeUnload: false });
  await b.close();
  await island(pa, 'off');
  log('Disconnected shown');
  if (shots) {
    await sleep(1300);
    await pa.screenshot({ path: join(shots, 'conn-desktop-off.png') });
  }
  log('PASS');
} catch (e) {
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await a.close().catch(() => undefined);
  await b.close().catch(() => undefined);
  await sleep(300);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
