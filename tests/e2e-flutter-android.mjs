// The Flutter app on an Android emulator against two website devices, through the real connection server: small files
// shared from another app to both devices at once, the network switched while a file is on its way, and the QR scanner
// opened. Needs the website's build on port 4173 (npm run build:web, npm run preview:web) and the app installed. It
// clears the app's data, so use an emulator.   node tests/e2e-flutter-android.mjs [serial] [screenshot dir]
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WEB = process.env.HOPDROP_WEB || process.cwd();
const APP = 'app.extbeacon.dropkiwi';
const MAIN = `${APP}/app.dropkiwi.dropkiwi.MainActivity`;
const serial = process.argv[2] || 'emulator-5554';
const shots = process.argv[3];
const puppeteer = await import('file:///' + createRequire(join(WEB, 'package.json')).resolve('puppeteer').replace(/\\/g, '/')).then((m) => m.default?.default ?? m.default);
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const adb = (...a) => execFileSync('adb', ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
const sh = (c) => adb('shell', c).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => shots && writeFileSync(join(shots, `${n}.png`), execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
async function until(what, fn, ms = 25000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(200);
  }
  shot('failed');
  throw new Error(`timed out: ${what}`);
}
const nodes = () => {
  try {
    const xml = sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml');
    return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => ({ text: `${m[1]}${m[2]}`.replace(/&#10;/g, '\n'), x: Math.round((+m[3] + +m[5]) / 2), y: Math.round((+m[4] + +m[6]) / 2) }));
  } catch {
    return []; // the screen was moving
  }
};
const see = (re, ms) => until(`${re} on the phone`, () => nodes().find((n) => re.test(n.text)), ms);
const tap = async (re, ms) => {
  const n = await see(re, ms);
  sh(`input tap ${n.x} ${n.y}`);
  await sleep(500);
  return n;
};

const work = mkdtempSync(join(tmpdir(), 'kiwi-flutter-'));
const browsers = await Promise.all([0, 1].map(() => puppeteer.launch({ headless: true, args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] })));
const pushed = [];
/** Puts a file on the phone and gives its content address. */
const put = async (name, data) => {
  const f = join(work, name);
  writeFileSync(f, data);
  adb('push', f, `/sdcard/Download/${name}`);
  pushed.push(name);
  sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${name}`);
  const row = await until('file indexed', () => /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='${name}'"`)));
  return `content://media/external/file/${row[1]}`;
};
const share = (uri) => sh(`am start -a android.intent.action.SEND -d ${uri} -t application/octet-stream --eu android.intent.extra.STREAM ${uri} --grant-read-uri-permission -n ${MAIN}`);
const incoming = (p, name) => p.evaluate((n) => {
  const t = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in' && x.files.some((f) => f.name === n));
  return t && { status: t.status, done: t.done, error: t.error };
}, name);
const sum = (p, name) => p.evaluate(async (n) => {
  const f = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in' && x.files.some((g) => g.name === n)).files[0];
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming');
  const h = await crypto.subtle.digest('SHA-256', await (await (await dir.getFileHandle(f.saved.key)).getFile()).arrayBuffer());
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}, name);
const sha = (d) => createHash('sha256').update(d).digest('hex');
const arrived = async (p, name, data, ms) => {
  await until(`${name} arrived`, async () => {
    const t = await incoming(p, name);
    if (t && ['failed', 'cancelled', 'declined'].includes(t.status)) throw new Error(`${name}: ${t.status}, ${t.error}`);
    return t?.status === 'done';
  }, ms);
  if ((await sum(p, name)) !== sha(data)) throw new Error(`${name}: checksum differs`);
};

let bad = 0;
const step = async (what, fn) => {
  try {
    await fn();
    log('PASS', what);
  } catch (e) {
    bad++;
    shot(`failed-${bad}`);
    log('FAIL', what, '-', e.message);
  }
};
try {
  sh(`pm clear ${APP}; pm grant ${APP} android.permission.POST_NOTIFICATIONS; settings put global animator_duration_scale 0; svc wifi enable; svc data enable; am start -W -n ${MAIN}`);
  const pages = await Promise.all(browsers.map(async (b, i) => {
    const p = await b.newPage();
    await p.goto('http://localhost:4173/app?e2e');
    await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
    await p.evaluate((n) => window.__hopdrop.updateSettings({ deviceName: n }), `Studio ${i + 1}`);
    return p;
  }));
  // First run: the welcome screen asks for permissions.
  const first = await until('the first screen', () => nodes().find((n) => /^(Not now|Skip|Start|Continue|Done)|[2-9A-Z]{4}-[2-9A-Z]{4}/i.test(n.text)));
  if (!/[2-9A-Z]{4}-[2-9A-Z]{4}/.test(first.text)) await tap(/^(Not now|Skip|Start|Continue|Done)/i);
  shot('home');
  const code = /[2-9A-Z]{4}-[2-9A-Z]{4}/.exec((await see(/[2-9A-Z]{4}-[2-9A-Z]{4}/)).text)[0].replace('-', '');
  for (const p of pages) {
    await p.evaluate((c) => window.__hopdrop.addDevice(c), code);
    await tap(/^(Accept|Connect)$/, 30000);
    await until('connected', () => p.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.online && d.pairedBack)));
    await sleep(1500);
  }
  shot('paired');
  log('two devices connected');

  await step('3 small files, each to two devices at once', async () => {
    // Reading the screen takes seconds: find the devices once, they stay where they are.
    const all = await until('both devices', () => {
      const n = nodes();
      const two = [1, 2].map((i) => n.find((x) => x.text === `Send to Studio ${i}, connected`));
      return two.every(Boolean) && two;
    });
    let send;
    for (let i = 0; i < 3; i++) {
      const name = `both${i}.bin`;
      const data = randomBytes(200_000 + i * 900_000);
      share(await put(name, data));
      await sleep(1200);
      for (const n of all) {
        sh(`input tap ${n.x} ${n.y}`);
        await sleep(400);
      }
      if (i === 0) shot('chosen');
      send ??= await see(/^Send to 2/);
      sh(`input tap ${send.x} ${send.y}`);
      await Promise.all(pages.map((p) => arrived(p, name, data, 15000)));
      log(name, 'arrived twice, checksums match');
    }
  });

  // Emulators often lack Google's scanner: then the app has to say so. It must never go down.
  await step('the QR scanner: opens, or says in words that it cannot', async () => {
    const pid = sh(`pidof ${APP}`);
    sh(`am start -W -n ${MAIN}`);
    await tap(/^Scan a QR code$/);
    const how = await until('the scanner, or why not', () =>
      /topResumedActivity=.*gms/.test(sh('dumpsys activity activities | grep topResumedActivity')) ? 'it opened' : nodes().some((n) => /The scanner (is not ready|does not work)/.test(n.text)) && 'not on this device, and the app says so', 25000);
    log('scanner:', how);
    shot('scanner');
    if (sh(`pidof ${APP}`) !== pid) throw new Error('the scanner took the app down');
  });
  sh(`input keyevent 4; am start -W -n ${MAIN}`);

  await step('a network switch: noticed at once, connected again', async () => {
    const at = Date.now();
    sh('svc wifi disable');
    await sleep(1500);
    await until('connected again', () => pages[0].evaluate((t) => window.__hopdrop.getState().devices.some((d) => d.online && d.pairedBack && d.lastSeen > t), at), 40000);
    log(`back after ${((Date.now() - at) / 1000).toFixed(1)} s`);
  });
} catch (e) {
  bad++;
  log('FAIL', e.message);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  try {
    sh(`svc wifi enable; settings put global animator_duration_scale 1; cd /sdcard/Download && rm -f ${pushed.join(' ')}`);
  } catch { /* gone */ }
  rmSync(work, { recursive: true, force: true });
  log(bad ? `${bad} FAILED` : 'ALL PASS');
  process.exitCode = bad ? 1 : 0;
}
