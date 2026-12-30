// The Devices screen and what it says about each device: add by code, waiting for approval, connected, in the
// background, offline, rename, remove. Like e2e.mjs it needs the website's build on port 4173 and clears the app's data,
// so use an emulator.   node tools/devices.mjs [serial] [screenshot dir]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const WEB = process.env.HOPDROP_WEB || 'C:/Extensions/sharely';
const serial = process.argv[2] || 'emulator-5554';
const shots = process.argv[3];
const puppeteer = await import('file:///' + createRequire(join(WEB, 'package.json')).resolve('puppeteer').replace(/\\/g, '/')).then((m) => m.default);
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => execFileSync('adb', ['-s', serial, 'shell', c], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const shot = (n) => shots && writeFileSync(join(shots, `${n}.png`), execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const nodes = () => {
  try {
    return [...sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml').matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => ({ a: m[1], b: m[2], x: (+m[3] + +m[5]) / 2, y: (+m[4] + +m[6]) / 2 }));
  } catch {
    return [];
  }
};
const see = async (re, ms = 25000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const n = nodes().find((n) => re.test(n.a) || re.test(n.b));
    if (n) return n;
    await sleep(250);
  }
  shot('devices-failed');
  throw new Error(`not on the screen: ${re}`);
};
const tap = async (re) => {
  const n = await see(re);
  sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);
  await sleep(500);
};
const b = await puppeteer.launch({ headless: true });
try {
  sh('pm clear app.hopdrop; pm grant app.hopdrop android.permission.POST_NOTIFICATIONS; settings put global animator_duration_scale 0; am start -W -n app.hopdrop/.MainActivity');
  const ctx = await b.createBrowserContext();
  const open = async () => {
    const p = await ctx.newPage();
    await p.goto('http://localhost:4173/app?e2e');
    await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
    return p;
  };
  let p = await open();
  await p.evaluate(() => window.__hopdrop.updateSettings({ deviceName: 'Studio PC' }));
  const code = await p.evaluate(() => window.__hopdrop.getState().me.code);
  await tap(/^Devices$/);
  await see(/^No devices yet$/);
  shot('devices-empty');
  await tap(/^Add a device$/);
  shot('devices-add');
  await tap(/^Or type its code here$/);
  sh(`input text ${code}`);
  await tap(/^Add$/);
  await see(/^Waiting for approval/);
  log('asked: "Waiting for approval"');
  shot('devices-waiting');
  await p.waitForSelector('[data-asks]', { timeout: 15000 });
  await p.$$eval('[data-asks] button', (l) => l.find((x) => x.textContent.trim() === 'Accept').click());
  await see(/^Connected$/);
  log('accepted: "Connected"');
  await sleep(4500);
  shot('devices-connected');
  // The page goes to the background and is paused there by its phone.
  await p.evaluate(() => {
    const e = window.__hopdrop;
    e.setAway(true);
    setTimeout(() => {
      for (const l of [...e.links.values()]) l.conn.peerConnection.close();
      e.stopped = true;
      e.peer.disconnect();
    }, 400);
  });
  await see(/^In the background/, 45000);
  log('switched to another app: "In the background"');
  shot('devices-background');
  await p.evaluate(() => {
    const e = window.__hopdrop;
    e.stopped = false;
    e.setAway(false);
    e.reconnect();
  });
  await see(/^Connected$/);
  await p.close();
  await see(/^Offline, seen/);
  log('closed: "Offline"');
  p = await open();
  await see(/^Connected$/);
  log('opened again: "Connected"');
  await tap(/^Rename Studio PC$/);
  await see(/^Name of this device$/);
  sh('input keyevent 4; input keyevent 4');
  await see(/^Remove Studio PC$/);
  await tap(/^Remove Studio PC$/);
  shot('devices-remove');
  await tap(/^Remove$/);
  await see(/^No devices yet$/);
  await p.waitForFunction(() => !window.__hopdrop.getState().devices.some((d) => d.paired), { timeout: 10000 });
  log('removed on both sides');
  // Google's scanner: it may not be there on this device, but the app has to survive it.
  const pid = sh('pidof app.hopdrop');
  await tap(/^Scan a QR code$/);
  await sleep(6000);
  shot('devices-scan');
  if (sh('pidof app.hopdrop') !== pid) throw new Error('the scanner took the app down');
  log('the scanner opens, the app is still there');
  log('PASS');
} catch (e) {
  log('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
