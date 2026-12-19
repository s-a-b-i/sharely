// Website <-> Flutter app test. Runs a local signalling server, opens the website (/app?e2e) and the Flutter web
// build side by side in headless Chrome, pairs them, sends the website -> Flutter and Flutter -> website, and checks
// both files arrive byte for byte identical (SHA-256). It checks that the Dart engine speaks the website's protocol.
//   cd apps/flutter && flutter build web --release
//   bun run dev:web -- --port 8080      (or set DROPKIWI_WEB to a running website)
//   bun tests/e2e-flutter.mjs           DROPKIWI_E2E_MB=40 for bigger files
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const MB = Number(process.env.DROPKIWI_E2E_MB || 12);
const WEB = process.env.DROPKIWI_WEB || 'http://localhost:8080';
const SIGNAL = 9123;
const APP_PORT = 4180;
const APP_DIR = resolve('apps/flutter/build/web');
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, fn, timeout = 120000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(400);
  }
  throw new Error(`timed out: ${what}`);
}

if (!existsSync(join(APP_DIR, 'index.html'))) throw new Error('Build the Flutter web app first: cd apps/flutter && flutter build web --release');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };
const files = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = resolve(APP_DIR, `.${path}`);
  if (!file.startsWith(APP_DIR) || !existsSync(file) || statSync(file).isDirectory()) file = join(APP_DIR, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(APP_PORT);

const signal = spawn(process.execPath, ['signal.mjs'], { cwd: resolve('server'), env: { ...process.env, PORT: String(SIGNAL) }, stdio: 'pipe' });
let a, b, pwRef, pfRef;
try {
  await until('signalling server', async () => (await fetch(`http://localhost:${SIGNAL}/peerjs/id`)).ok, 20000);

  // Website.
  a = await puppeteer.launch({ headless: true, protocolTimeout: 180000 });
  const pw = await a.newPage();
  pwRef = pw;
  pw.on('pageerror', (e) => log('website pageerror', e.message));
  await pw.goto(`${WEB}/app?e2e`);
  await pw.waitForFunction(() => window.__hopdrop?.getState().me.code, { timeout: 60000 });
  await pw.evaluate((port) => window.__hopdrop.updateSettings({ signalHost: 'localhost', signalPort: port, signalPath: '/', signalSecure: false, signalKey: 'peerjs' }), SIGNAL);
  await until('website online', () => pw.evaluate(() => window.__hopdrop.getState().me.status === 'online'));
  const webCode = await pw.evaluate(() => window.__hopdrop.getState().me.code);

  // Flutter app: local server, adds the website, and sends to it once paired both ways.
  b = await puppeteer.launch({ headless: true, protocolTimeout: 180000 });
  const pf = await b.newPage();
  pfRef = pf;
  await pf.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  pf.on('pageerror', (e) => log('flutter pageerror', e.message));
  pf.on('console', (m) => log('flutter console', m.type(), m.text().slice(0, 300)));
  await pf.goto(`http://localhost:${APP_PORT}/?signal=localhost:${SIGNAL}&name=Flutter%20test&pair=${webCode}&send=${webCode}&mb=${MB}`);
  const appCode = await until('flutter code', () => pf.evaluate(() => window.dropkiwiCode || null), 90000);
  log(`website ${webCode}, flutter ${appCode}`);

  // The website saves the Flutter device too, so both sides auto-accept.
  await pw.evaluate((c) => window.__hopdrop.addDevice(c), appCode);
  await until('paired', () => pw.evaluate((c) => window.__hopdrop.getState().devices.some((d) => d.code === c && d.paired && d.online), appCode));
  log('paired');

  // Website -> Flutter.
  const sent = await pw.evaluate(
    async (c, mb) => {
      const bytes = crypto.getRandomValues(new Uint8Array(mb * 1024 * 1024 > 65536 ? 65536 : mb * 1024 * 1024));
      const whole = new Uint8Array(mb * 1024 * 1024);
      for (let i = 0; i < whole.length; i += bytes.length) whole.set(bytes.subarray(0, Math.min(bytes.length, whole.length - i)), i);
      for (let i = 0; i < whole.length; i += 4096) whole[i] = (i * 31) & 255;
      const h = await crypto.subtle.digest('SHA-256', whole);
      window.__hopdrop.sendFiles(c, [{ file: new File([whole], 'from-website.bin'), dir: '' }, { file: new File(['hello from the website'], 'note.txt'), dir: 'folder/inner' }]);
      return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('');
    },
    appCode,
    MB,
  );
  const t0 = Date.now();
  if (process.env.DROPKIWI_SHOTS) {
    await until('flutter receiving', () => pf.evaluate(() => JSON.parse(window.dropkiwiState || '[]').some((t) => t.dir === 'incoming' && t.status === 'active' && t.done > 4e6)), 60000).catch(() => null);
    await sleep(1500);
    await pf.screenshot({ path: join(process.env.DROPKIWI_SHOTS, 'flutter-during.png') });
  }
  const got = await until('flutter received', () => pf.evaluate(() => (window.dropkiwiReceived ? JSON.parse(window.dropkiwiReceived) : null)).then((l) => (l && l.length >= 2 ? l : null)), 90000);
  const big = got.find((f) => f.path.endsWith('from-website.bin'));
  const note = got.find((f) => f.path.endsWith('note.txt'));
  if (!big || big.sha256 !== sent) throw new Error(`website -> flutter: hash mismatch ${JSON.stringify(got)}`);
  if (!note || !note.path.includes('folder/inner')) throw new Error(`website -> flutter: folder path lost ${JSON.stringify(got)}`);
  log(`website -> flutter: ${MB} MB + folder file in ${((Date.now() - t0) / 1000).toFixed(1)} s, sha256 matches, path ${note.path}`);

  // Flutter -> website.
  const flutterSha = await until('flutter sent hash', () => pf.evaluate(() => window.dropkiwiSent || null));
  const back = await until(
    'website received',
    () =>
      pw.evaluate(async () => {
        const t = window.__hopdrop.getState().transfers.find((x) => x.direction === 'in' && x.kind === 'files');
        if (t?.status === 'failed') throw new Error(t.error);
        if (t?.status !== 'done') return null;
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming');
        const f = await (await dir.getFileHandle(t.files[0].saved.key)).getFile();
        const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
        return { name: t.files[0].name, size: f.size, hash: Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('') };
      }),
    300000,
  );
  if (back.hash !== flutterSha) throw new Error(`flutter -> website: hash mismatch ${JSON.stringify(back)}`);
  log(`flutter -> website: ${back.name} ${back.size} bytes, sha256 matches`);
  if (process.env.DROPKIWI_SHOTS) await pf.screenshot({ path: join(process.env.DROPKIWI_SHOTS, 'flutter-after.png') });
  log('PASS');
} catch (e) {
  log('FAIL', e);
  log("website state", JSON.stringify(await pwRef?.evaluate(() => window.__hopdrop.getState().transfers.map((t) => ({ d: t.direction, s: t.status, done: t.done, total: t.total, e: t.error }))).catch(() => "n/a")));
  log('flutter state', await pfRef?.evaluate(() => window.dropkiwiState).catch(() => 'n/a'));
  process.exitCode = 1;
} finally {
  await a?.close().catch(() => undefined);
  await b?.close().catch(() => undefined);
  signal.kill();
  files.close();
}
