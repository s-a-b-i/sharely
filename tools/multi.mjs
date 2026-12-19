// The app sends one shared file to two devices at once, chosen on the home screen. Like e2e.mjs it needs the website's
// build on port 4173 and clears the app's data, so use an emulator.   node tools/multi.mjs [serial] [screenshot dir]
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WEB = process.env.HOPDROP_WEB || 'C:/Extensions/sharely';
const serial = process.argv[2] || 'emulator-5554';
const shots = process.argv[3];
const load = (n) => import('file:///' + createRequire(join(WEB, 'package.json')).resolve(n).replace(/\\/g, '/')).then((m) => m.default?.default ?? m.default);
const [puppeteer, jsQR] = await Promise.all([load('puppeteer'), load('jsqr')]);
const adb = (...a) => execFileSync('adb', ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
const sh = (c) => adb('shell', c).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const grab = () => execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 });
const shot = (n) => shots && writeFileSync(join(shots, `${n}.png`), grab());
async function until(what, fn, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  shot('multi-failed');
  throw new Error(`timed out: ${what}`);
}
const node = (re) => {
  try {
    for (const m of sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml').matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) if (re.test(m[1]) || re.test(m[2])) return { x: (+m[3] + +m[5]) / 2, y: (+m[4] + +m[6]) / 2 };
  } catch {
    /* the screen was moving */
  }
};
const tap = async (re) => {
  const n = await until(`${re} on the phone`, () => node(re));
  sh(`input tap ${n.x} ${n.y}`);
};

const work = mkdtempSync(join(tmpdir(), 'kiwi-multi-'));
const browsers = await Promise.all([0, 1].map(() => puppeteer.launch({ headless: true, args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] })));
try {
  sh('pm clear app.hopdrop; pm grant app.hopdrop android.permission.POST_NOTIFICATIONS; settings put global animator_duration_scale 1; am start -W -n app.hopdrop/.MainActivity');
  const pages = await Promise.all(
    browsers.map(async (b) => {
      const p = await b.newPage();
      await p.goto('http://localhost:4173/app?e2e');
      await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
      return p;
    }),
  );
  await sleep(4000);
  for (const p of pages) {
    // Each device scans the QR code on the home screen; the key in it is new every time.
    const png = grab().toString('base64');
    const px = await p.evaluate(async (u) => {
      const i = new Image();
      i.src = u;
      await i.decode();
      const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height });
      const g = c.getContext('2d');
      g.drawImage(i, 0, 0);
      return { w: i.width, h: i.height, d: Array.from(new Uint32Array(g.getImageData(0, 0, i.width, i.height).data.buffer)) };
    }, `data:image/png;base64,${png}`);
    const [, code, key] = /c=(\w+)&k=(\w+)/.exec(jsQR(new Uint8ClampedArray(Uint32Array.from(px.d).buffer), px.w, px.h)?.data ?? '');
    await p.evaluate((c, k) => window.__hopdrop.addDevice(c, undefined, k), code, key);
    await until('connected', () => p.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.online && d.pairedBack)));
    await sleep(4600); // the connect animation
  }
  shot('multi-1-none');
  sh('settings put global animator_duration_scale 0');
  const data = randomBytes(12 * 1024 * 1024);
  const file = join(work, 'For both.bin');
  writeFileSync(file, data);
  adb('push', file, '/sdcard/Download/For both.bin');
  sh('am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/For%20both.bin"');
  const row = await until('file indexed', () => /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='For both.bin'"`)));
  const uri = `content://media/external/file/${row[1]}`;
  for (const p of pages) {
    const name = await p.evaluate(() => window.__hopdrop.getState().me.name);
    await tap(new RegExp(`^Send to ${name}, connected$`));
    await sleep(600);
  }
  shot('multi-2-chosen');
  await tap(/^Send$/);
  await sleep(1200);
  shot('multi-3-panel');
  sh('input keyevent 4');
  await sleep(500);
  sh(`am start -a android.intent.action.SEND -d ${uri} -t application/octet-stream --eu android.intent.extra.STREAM ${uri} --grant-read-uri-permission -n app.hopdrop/.MainActivity`);
  await tap(/^Send to 2 devices$/);
  await sleep(700);
  shot('multi-4-sending');
  const want = createHash('sha256').update(data).digest('hex');
  for (const p of pages) {
    const got = await until('arrived', () =>
      p.evaluate(async () => {
        const t = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in');
        if (t?.status !== 'done') return null;
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming');
        const h = await crypto.subtle.digest('SHA-256', await (await (await dir.getFileHandle(t.files[0].saved.key)).getFile()).arrayBuffer());
        return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
      }), 60000);
    if (got !== want) throw new Error('checksum differs');
  }
  console.log('one shared file to two devices at once, both checksums match\nPASS');
} catch (e) {
  console.log('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  try {
    sh('settings put global animator_duration_scale 1; rm -f "/sdcard/Download/For both.bin"');
  } catch {
    /* gone */
  }
  rmSync(work, { recursive: true, force: true });
}
