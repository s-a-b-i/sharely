// Nearby detection across the website and the extension. Starts the self-hosted nearby service (same rules as
// the Netlify Function), opens the website in two browsers and the extension in a third. All three share one
// address (this machine), so they must find each other without codes; one tap on "Connect" must pair two of them.
//   npm run build:site && npm run preview:web (in another terminal) && node tests/e2e-nearby.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';
import { startNearby } from '../server/nearby.mjs';

const SITE = process.env.SHARELY_SITE || 'http://localhost:4173';
const NEARBY = 'http://localhost:8788/api/nearby';
const work = mkdtempSync(join(tmpdir(), 'sharely-nearby-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p) => p.evaluate(() => document.body.innerText);
async function until(what, fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return;
    await sleep(400);
  }
  throw new Error(`timed out: ${what}`);
}

const server = await startNearby(8788);
const browsers = [];
try {
  async function webDevice(name) {
    const b = await puppeteer.launch({ headless: true, userDataDir: join(work, name) });
    browsers.push(b);
    const p = await b.newPage();
    await p.setViewport({ width: 1280, height: 900 });
    // Point this device at the local nearby service and give it a name, before the app starts.
    await p.evaluateOnNewDocument((url, n) => localStorage.setItem('sharely:settings', JSON.stringify({ discoveryUrl: url, deviceName: n })), NEARBY, name);
    await p.goto(`${SITE}/app`);
    return p;
  }
  const phone = await webDevice('Phone');
  const laptop = await webDevice('Laptop');

  const eb = await puppeteer.launch({ headless: true, userDataDir: join(work, 'ext'), enableExtensions: [resolve('dist')] });
  browsers.push(eb);
  const sw = await eb.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
  const ext = await eb.newPage();
  await ext.goto(`chrome-extension://${new URL(sw.url()).host}/app.html`);
  await ext.waitForSelector('[aria-label="Your device code"]');
  await ext.evaluate(
    (url) =>
      new Promise((res) => {
        const bc = new BroadcastChannel('sharely-engine');
        bc.onmessage = (e) => e.data?.kind === 'res' && res(1);
        bc.postMessage({ kind: 'cmd', id: 'n1', cmd: 'updateSettings', args: [{ discoveryUrl: url, deviceName: 'Office PC' }] });
      }),
    NEARBY,
  );

  await until('phone sees laptop and Office PC nearby', async () => {
    const t = await text(phone);
    return /Nearby on your network/.test(t) && /Laptop/.test(t) && /Office PC/.test(t);
  });
  log('website (Phone) sees the website (Laptop) and the extension (Office PC) without codes');
  await until('extension sees both websites nearby', async () => {
    const t = await text(ext);
    return /Nearby/.test(t) && /Phone/.test(t) && /Laptop/.test(t);
  });
  log('extension sees both websites');

  // One tap on the phone: connect to the extension.
  await phone.$$eval('li', (lis) => {
    const li = lis.find((l) => /Office PC/.test(l.textContent) && /Connect/.test(l.textContent));
    [...(li?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Connect')?.click();
  });
  await until('request on the extension', async () => /Wants to connect/i.test(await text(ext)));
  await ext.$$eval('button', (bs) => [...bs].find((b) => b.textContent.trim() === 'Add')?.click());
  await until('paired both ways', () =>
    phone.evaluate(() => [...document.querySelectorAll('li')].some((l) => /Office PC/.test(l.textContent) && /Online/.test(l.textContent) && !/Connect/.test(l.textContent))),
  );
  log('one tap on Connect, accepted on the extension: paired and online');
  log('PASS');
} catch (e) {
  log('FAIL', e);
  process.exitCode = 1;
} finally {
  for (const b of browsers) await b.close().catch(() => undefined);
  server.close();
  rmSync(work, { recursive: true, force: true });
}
