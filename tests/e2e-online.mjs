// Who is online is shown as online. Saved devices come and go at awkward moments, the connection server drops out, a
// browser crashes: each time both sides have to show each other as connected soon, and keep doing so.
//   npm run build:web && npm run preview:web (in another terminal) && node tests/e2e-online.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
/** Ends the browser with all its processes, as a crash does; a part left over would keep its storage locked. */
const kill = (x) => (process.platform === 'win32' ? execFileSync('taskkill', ['/T', '/F', '/PID', String(x.process().pid)], { stdio: 'ignore' }) : x.process().kill('SIGKILL'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const work = mkdtempSync(join(tmpdir(), 'kiwi-online-'));
let failed = 0;

const page = async (ctx) => {
  const p = await ctx.newPage();
  await p.goto(`${SITE}/app?e2e`);
  return p;
};
const ready = (p) => p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
const code = (p) => p.evaluate(() => window.__hopdrop.getState().me.code);
const linked = (p) => p.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.paired && d.pairedBack && d.online));
const until = async (what, fn, ms) => {
  const from = Date.now();
  while (Date.now() - from < ms) {
    if (await fn()) return Date.now() - from;
    await sleep(60);
  }
  throw new Error(`${what}: not within ${ms / 1000} s`);
};
/** Both show each other as online within ms, and still do after `keep`. */
const together = async (x, y, ms, keep) => {
  const took = await until('connected', async () => (await linked(x)) && (await linked(y)), ms);
  const end = Date.now() + keep;
  while (Date.now() < end) {
    if (!(await linked(x)) || !(await linked(y))) throw new Error('shown as offline although it is connected');
    await sleep(150);
  }
  return took;
};
const pair = async () => {
  const [cx, cy] = [await b.createBrowserContext(), await b.createBrowserContext()];
  const [x, y] = await Promise.all([page(cx), page(cy)]);
  await Promise.all([ready(x), ready(y)]);
  const [a, c] = await Promise.all([code(x), code(y)]);
  await x.evaluate((v) => window.__hopdrop.addDevice(v), c);
  await y.evaluate((v) => window.__hopdrop.addDevice(v), a);
  await together(x, y, 20000, 300);
  return { cx, cy, x, y, a, c };
};
const step = async (name, fn) => {
  try {
    log(name, await fn());
  } catch (e) {
    failed++;
    log('FAIL', name, e.message);
  }
};

// One saved device calls while the other is away, which comes back at that very moment.
const meet = async (wait) => {
  const s = await pair();
  await s.y.close();
  await until('gone', async () => !(await linked(s.x)), 30000);
  await s.x.evaluate(() => window.__hopdrop.dialAll());
  await sleep(wait);
  const y = await page(s.cy);
  await ready(y);
  return `${await together(s.x, y, 12000, 9000)} ms`;
};
// The connection server goes away for a moment: what is connected stays connected.
const server = async () => {
  const s = await pair();
  const lost = async (p) => p.evaluate(() => (window.__lost = 0, window.__hopdrop.onState((x) => { if (!x.devices.some((d) => d.online)) window.__lost++; }), window.__hopdrop.peer._socket._socket.close()));
  await Promise.all([lost(s.x), lost(s.y)]);
  await sleep(300);
  await until('server back', () => s.x.evaluate(() => window.__hopdrop.getState().me.status === 'online'), 15000);
  await sleep(3000);
  if (!(await linked(s.x)) || (await s.x.evaluate(() => window.__lost)) || (await s.y.evaluate(() => window.__lost))) throw new Error('the open connection was thrown away');
  return 'ok';
};
// A phone falls asleep: it neither answers nor says goodbye, and the server still believes it is there. A call to it goes
// nowhere. Then it wakes up and calls back; giving up on the old call must not show it as offline.
const asleep = async () => {
  const s = await pair();
  await s.y.evaluate(() => {
    const e = window.__hopdrop;
    e.peer._handleMessage = () => undefined;
    for (const l of [...e.links.values()]) l.conn.peerConnection.close();
    e.stopped = true;
  });
  await until('gone', async () => !(await linked(s.x)), 45000);
  await s.x.evaluate(() => window.__hopdrop.dialAll());
  await sleep(1500);
  await s.y.evaluate(() => {
    window.__hopdrop.stopped = false;
    window.__hopdrop.reconnect();
  });
  return `${await together(s.x, s.y, 15000, 37000)} ms`;
};
// Somebody switches to another app on the phone, which pauses the page: "in the background", not "disconnected". Back
// again it is connected; closed for real it is offline at once.
const says = (p) => p.evaluate(() => document.querySelector('[data-star="saved"], [data-star="linked"]')?.textContent ?? '');
const background = async () => {
  const s = await pair();
  await until('the Connected picture is gone', () => s.x.evaluate(() => !document.querySelector('[data-connection]')), 15000);
  await s.y.evaluate(() => {
    const e = window.__hopdrop;
    e.setAway(true);
    setTimeout(() => {
      for (const l of [...e.links.values()]) l.conn.peerConnection.close();
      e.stopped = true;
      e.peer.disconnect();
    }, 400);
  });
  await until('in the background', async () => /In the background/.test(await says(s.x)), 45000);
  const end = Date.now() + 6000;
  while (Date.now() < end) {
    if (await s.x.$('[data-connection="off"]')) throw new Error('"Disconnected" although it is only in the background');
    await sleep(200);
  }
  await s.y.evaluate(() => {
    const e = window.__hopdrop;
    e.stopped = false;
    e.setAway(false);
    e.reconnect();
  });
  const back = await together(s.x, s.y, 15000, 1000);
  await s.y.close();
  const gone = await until('offline', async () => /Offline/.test(await says(s.x)), 20000);
  return `back after ${back} ms, offline ${gone} ms after it was closed`;
};
// The browser dies without a goodbye and starts again: its own code must not be refused.
const crash = async () => {
  const dir = join(work, 'crash');
  let z = await puppeteer.launch({ headless: true, userDataDir: dir });
  const x = await page(await b.createBrowserContext());
  let y = await page(z);
  await Promise.all([ready(x), ready(y)]);
  const [a, c] = await Promise.all([code(x), code(y)]);
  await x.evaluate((v) => window.__hopdrop.addDevice(v), c);
  await y.evaluate((v) => window.__hopdrop.addDevice(v), a);
  await together(x, y, 20000, 300);
  await sleep(6500); // Chrome writes localStorage up to 5 seconds late
  kill(z);
  await sleep(700);
  z = await puppeteer.launch({ headless: true, userDataDir: dir });
  try {
    y = await page(z);
    const own = await until('its own code', () => y.evaluate(() => window.__hopdrop?.getState().me.status === 'online'), 25000);
    return `own code back after ${own} ms, connected after ${await together(x, y, 12000, 2000)} ms`;
  } finally {
    await z.close().catch(() => undefined);
  }
};
try {
  await Promise.all([...[0, 400, 1200, 2500, 4000].map((ms) => step(`comes online ${ms} ms after being called:`, () => meet(ms))), step('the server drops out:', server), step('after a crash:', crash), step('wakes up again:', asleep), step('in the background:', background)]);
} finally {
  await b.close();
  await sleep(300);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
log(failed ? `FAIL (${failed})` : 'PASS');
process.exitCode = failed ? 1 : 0;
