// Website: one active tab per browser, the download page, and old /app links. Opens Hopdrop in two tabs of the same browser: the second tab must offer to
// take over instead of fighting over the device code; taking over must move it cleanly; a reload must reconnect fast.
//   npm run build:site && npm run preview:web (in another terminal) && node tests/e2e-tabs.mjs
import { mkdtempSync, rmSync } from 'node:fs';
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
  await t1.goto(`${SITE}/`);
  await until('tab 1 online', async () => /Online/.test(await text(t1)));
  log('tab 1 online');

  const t2 = await browser.newPage();
  await t2.goto(`${SITE}/`);
  await until('tab 2 offers to take over', async () => /open in another tab/i.test(await text(t2)));
  if (/already in use|Not connected/i.test(await text(t1))) throw new Error('tab 1 lost its connection');
  log('tab 2 shows "open in another tab", tab 1 still online');

  await t2.bringToFront();
  await t2.$$eval('button', (bs) => [...bs].find((b) => /Use Hopdrop in this tab/.test(b.textContent))?.click());
  await until('tab 2 online after takeover', async () => /Online/.test(await text(t2)));
  await until('tab 1 shows moved', async () => /moved to another tab/i.test(await text(t1)));
  log('takeover: tab 2 online, tab 1 shows "moved"');

  const t0 = Date.now();
  await t2.reload();
  await until('tab 2 online after reload', async () => /Online/.test(await text(t2)), 20000);
  const secs = (Date.now() - t0) / 1000;
  if (/already in use/i.test(await text(t2))) throw new Error('code in use after reload');
  log(`reload: online again in ${secs.toFixed(1)} s`);

  // The download page, and old /app links landing on the app (the home page).
  const b2 = await puppeteer.launch({ headless: true, userDataDir: join(work, 'q') });
  try {
    const pg = await b2.newPage();
    await pg.goto(`${SITE}/download`);
    await until('download page', async () => /Get Hopdrop on every device/.test(await text(pg)) && /Download the extension/.test(await text(pg)));
    const zip = await fetch(`${SITE}/hopdrop-extension.zip`);
    if (!zip.ok || (await zip.arrayBuffer()).byteLength < 10000) throw new Error('extension zip missing');
    await pg.goto(`${SITE}/app`);
    await until('old /app link opens the app at /', async () => new URL(pg.url()).pathname === '/' && /Your device code|Connect your first device/.test(await text(pg)));
    log('download page works, the extension zip is there, /app opens the app at /');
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
