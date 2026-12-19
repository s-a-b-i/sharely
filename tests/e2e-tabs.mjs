// Website: one active tab per browser, and the home page drop area. Opens DropKiwi in two tabs of the same browser: the second tab must offer to
// take over instead of fighting over the device code; taking over must move it cleanly; a reload must reconnect fast.
//   npm run build:site && npm run preview:web (in another terminal) && node tests/e2e-tabs.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const work = mkdtempSync(join(tmpdir(), 'hopdrop-tabs-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p) => p.evaluate(() => document.body.innerText);
async function until(what, fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return;
    await sleep(250);
  }
  throw new Error(`timed out: ${what}`);
}

const browser = await puppeteer.launch({ headless: true, userDataDir: join(work, 'p') });
try {
  const t1 = await browser.newPage();
  await t1.goto(`${SITE}/app`);
  await until('tab 1 online', async () => /Online/.test(await text(t1)));
  log('tab 1 online');

  const t2 = await browser.newPage();
  await t2.goto(`${SITE}/app`);
  await until('tab 2 offers to take over', async () => /open in another tab/i.test(await text(t2)));
  if (/already in use|Not connected/i.test(await text(t1))) throw new Error('tab 1 lost its connection');
  log('tab 2 shows "open in another tab", tab 1 still online');

  await t2.bringToFront();
  await t2.$$eval('button', (bs) => [...bs].find((b) => /Use DropKiwi in this tab/.test(b.textContent))?.click());
  await until('tab 2 online after takeover', async () => /Online/.test(await text(t2)));
  await until('tab 1 shows moved', async () => /moved to another tab/i.test(await text(t1)));
  log('takeover: tab 2 online, tab 1 shows "moved"');

  const t0 = Date.now();
  await t2.reload();
  await until('tab 2 online after reload', async () => /Online/.test(await text(t2)), 20000);
  const secs = (Date.now() - t0) / 1000;
  if (/already in use/i.test(await text(t2))) throw new Error('code in use after reload');
  log(`reload: online again in ${secs.toFixed(1)} s`);

  // Home page drop area: picking files there opens the app with them listed, ready to send.
  const b2 = await puppeteer.launch({ headless: true, userDataDir: join(work, 'q') });
  try {
    const home = await b2.newPage();
    await home.goto(`${SITE}/`);
    await home.waitForSelector('input[type="file"]');
    const f = join(work, 'holiday.mov');
    writeFileSync(f, Buffer.alloc(1024 * 1024, 3));
    await (await home.$('input[type="file"]')).uploadFile(f);
    await until('app opened from home', async () => new URL(home.url()).pathname === '/app');
    await until('file listed in app', async () => /holiday\.mov \(1\.00 MB\) is ready to send/.test(await text(home)));
    log('home page drop: app opened at /app with the file listed');
  } finally {
    await b2.close();
  }
  log('PASS');
} catch (e) {
  log('FAIL', e);
  for (const pg of await browser.pages()) log('page', pg.url(), (await pg.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 200).replace(/\s+/g, ' '));
  process.exitCode = 1;
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
