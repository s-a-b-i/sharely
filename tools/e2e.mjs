// The app on an emulator (or a phone with USB debugging) against the DropKiwi website in a browser that looks like
// an iPhone. Needs the website's repository for its build and for puppeteer:
//   (website repo) npm run build:web && npm run preview:web
//   adb install app-x86_64-debug.apk
//   node tools/e2e.mjs [serial] [screenshot dir]        HOPDROP_WEB=C:/path/to/website/repo
// It clears the app's data, so don't point it at a phone you use DropKiwi on.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WEB = process.env.HOPDROP_WEB || 'C:/Extensions/sharely';
const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const MB = Number(process.env.HOPDROP_E2E_MB || 20);
const serial = process.argv[2] || 'emulator-5554';
const shots = process.argv[3];
const puppeteer = await import('file:///' + createRequire(join(WEB, 'package.json')).resolve('puppeteer').replace(/\\/g, '/')).then((m) => m.default);

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
const sh = (cmd) => adb('shell', cmd).trim();
const shot = (name) => shots && writeFileSync(join(shots, `${name}.png`), execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));

/** What is on the phone's screen: [{ text, x, y }], from texts and descriptions. */
function screen() {
  let xml = '';
  try {
    xml = sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml');
  } catch {
    return [];
  }
  const out = [];
  for (const m of xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) {
    for (const text of [m[1], m[2]]) if (text) out.push({ text, x: (+m[3] + +m[5]) / 2, y: (+m[4] + +m[6]) / 2 });
  }
  return out;
}
async function until(what, fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(300);
  }
  throw new Error(`timed out: ${what}. On screen: ${screen().map((n) => n.text).join(' | ').slice(0, 500)}`);
}
const find = (re) => until(`${re} on the phone`, () => screen().find((n) => re.test(n.text)));
async function tap(re) {
  const n = await find(re);
  sh(`input tap ${n.x} ${n.y}`);
}

const work = mkdtempSync(join(tmpdir(), 'hopdrop-app-'));
const browser = await puppeteer.launch({ headless: true, args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
try {
  sh('pm clear app.hopdrop');
  sh('pm grant app.hopdrop android.permission.POST_NOTIFICATIONS 2>/dev/null; rm -rf /sdcard/Download/DropKiwi; true');
  sh('settings put global animator_duration_scale 1; am start -W -n app.hopdrop/.MainActivity');
  const page = await browser.newPage();
  page.on('pageerror', (e) => log('page error', e.message));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
  await page.goto(`${SITE}/app?e2e`);
  await page.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
  const web = (fn, ...a) => page.evaluate(fn, ...a);

  // ---- pairing: the website's camera scanner reads the QR code on the phone's home screen, and the phone accepts
  await sleep(5000); // the phone's own connection
  const picture = execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 });
  if (shots) writeFileSync(join(shots, 'app-first.png'), picture);
  await web(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const draw = () => c.getContext('2d').drawImage(img, 0, 0);
    draw();
    setInterval(draw, 100);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(10); // the "camera" looks at the phone
  }, `data:image/png;base64,${picture.toString('base64')}`);
  await web(() => [...document.querySelectorAll('button')].find((b) => /Scan a QR code/.test(b.textContent)).click());
  await page.waitForSelector('[aria-label="Scan a QR code"]');
  await find(/wants to connect/);
  if (await page.$('[data-stage]')) throw new Error('connected before the phone accepted');
  shot('app-asks');
  if (shots) await page.screenshot({ path: join(shots, 'web-waiting.png') });
  await tap(/^Accept$/);
  const acceptedAt = Date.now();
  await page.waitForSelector('[data-stage]', { timeout: 30000 });
  log(`scanned the phone's QR code, accepted, connected in ${((Date.now() - acceptedAt) / 1000).toFixed(1)} s`);
  const code = await web(() => window.__hopdrop.getState().devices.find((d) => d.paired && d.pairedBack && d.online).code);
  shot('app-stage-1');
  await sleep(500);
  if (shots) await page.screenshot({ path: join(shots, 'web-connected.png') });
  shot('app-stage-2');
  await sleep(3500);
  shot('app-home');
  // The orbit never stands still, and the screen reader test tool needs a still screen.
  sh('settings put global animator_duration_scale 0');
  await find(/^Send to .*, connected$/);

  // ---- text both ways
  await web((c) => window.__hopdrop.sendText(c, 'https://example.com/from-iphone'), code);
  await page.waitForFunction(() => window.__hopdrop.getState().transfers.find((t) => t.kind === 'text')?.status === 'done', { timeout: 15000 });
  log('link: iPhone -> phone');

  // ---- iPhone -> phone, with the phone's network cut in the middle
  const send = (name, mb) =>
    web(
      async (c, name, mb) => {
        const part = crypto.getRandomValues(new Uint8Array(65536));
        const buf = new Uint8Array(mb * 1048576 + 123);
        for (let i = 0; i < buf.length; i += 65536) {
          part[0] = i >> 16;
          buf.set(part.subarray(0, Math.min(65536, buf.length - i)), i);
        }
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (b) => b.toString(16).padStart(2, '0')).join('');
        return { hash, id: window.__hopdrop.sendFiles(c, [{ file: new File([buf], name, { type: 'video/mp4' }), dir: '' }]) };
      },
      code, name, mb,
    );
  const status = (id) => web((id) => { const t = window.__hopdrop.getState().transfers.find((x) => x.id === id); return t && { status: t.status, part: t.done / t.total, error: t.error }; }, id);
  const finished = (id, timeout = 60000) => until('transfer finished', async () => { const s = await status(id); if (s?.status === 'failed' || s?.status === 'cancelled') throw new Error(`transfer ${s.status}: ${s.error}`); return s?.status === 'done'; }, timeout);
  const same = (name, hash) => { const got = sh(`sha256sum "/sdcard/Download/DropKiwi/${name}"`).split(' ')[0]; if (got !== hash) throw new Error(`${name}: checksum ${got} instead of ${hash}`); };

  let from = Date.now();
  let f = await send('Holiday video.mp4', MB);
  await finished(f.id);
  same('Holiday video.mp4', f.hash);
  log(`${MB} MB iPhone -> phone in ${((Date.now() - from) / 1000).toFixed(1)} s, checksum matches`);

  f = await send('Interrupted.mp4', 45);
  await until('a third of it', async () => (await status(f.id))?.part > 0.3);
  shot('app-receiving');
  await tap(/^Files$/);
  shot('app-receiving-files');
  sh('svc wifi disable; svc data disable');
  await until('pause', async () => (await status(f.id))?.status === 'paused', 40000);
  const at = (await status(f.id)).part;
  sh('svc wifi enable; svc data enable');
  await finished(f.id, 90000);
  same('Interrupted.mp4', f.hash);
  log(`network lost at ${Math.round(at * 100)}%, continued by itself, checksum matches`);

  // ---- phone -> iPhone, through Android's share menu
  const data = randomBytes(MB * 1048576 + 77);
  const local = join(work, 'shared.bin');
  writeFileSync(local, data);
  adb('push', local, '/sdcard/Download/From phone.bin');
  sh('content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1; true');
  const row = await until('file indexed', () => /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='From phone.bin'"`)));
  const uri = `content://media/external/file/${row[1]}`;
  sh(`am start -a android.intent.action.SEND -d ${uri} -t application/octet-stream --eu android.intent.extra.STREAM ${uri} --grant-read-uri-permission -n app.hopdrop/.MainActivity`);
  await find(/From phone.bin/);
  shot('app-share');
  from = Date.now();
  await tap(/^Send files$/); // the only connected device is chosen already
  const got = await until('iPhone received it', () =>
    web(async () => {
      const t = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in' && x.kind === 'files');
      if (t?.status === 'failed') throw new Error(t.error);
      if (t?.status !== 'done') return null;
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming');
      const file = await (await dir.getFileHandle(t.files[0].saved.key)).getFile();
      const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      return { name: t.files[0].name, hash: Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('') };
    }), 60000);
  if (got.hash !== createHash('sha256').update(data).digest('hex')) throw new Error('phone -> iPhone: checksum differs');
  log(`${MB} MB phone -> iPhone in ${((Date.now() - from) / 1000).toFixed(1)} s as "${got.name}", checksum matches`);
  await sleep(600);
  await tap(/^Files$/);
  shot('app-files');

  // ---- in the background: home screen, then swiped away from recents
  sh('input keyevent KEYCODE_HOME');
  await sleep(1500);
  f = await send('While away.mp4', 8);
  await finished(f.id);
  same('While away.mp4', f.hash);
  log('received with the app in the background');
  sh('am stack list >/dev/null; for t in $(am stack list | grep app.hopdrop | grep -o "taskId=[0-9]*" | cut -d= -f2); do am stack remove $t; done');
  await sleep(2500);
  f = await send('Swiped away.mp4', 8);
  await finished(f.id);
  same('Swiped away.mp4', f.hash);
  log('received after the app was swiped away');
  log('PASS');
} catch (e) {
  shot('app-failed');
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  sh('settings put global animator_duration_scale 1; svc wifi enable; svc data enable; rm -f "/sdcard/Download/From phone.bin" /sdcard/ui.xml');
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
