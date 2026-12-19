// Receiving on an iPhone: many files must not start many downloads. A computer sends 12 photos and 2 documents to a
// browser that looks like an iPhone: nothing is downloaded by itself, one bar offers everything, one tap hands all
// photos to the share sheet, the next one the documents. Where sharing is not possible, one ZIP is downloaded.
//   npm run build:web && npm run preview:web (in another terminal) && node tests/e2e-save.mjs [screenshot dir]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const shots = process.argv[2];
const work = mkdtempSync(join(tmpdir(), 'hopdrop-save-'));
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const a = await puppeteer.launch({ headless: true, userDataDir: join(work, 'a') });
const b = await puppeteer.launch({ headless: true, userDataDir: join(work, 'b') });
const online = (p) => p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
const tapSave = (p) => p.$eval('[data-save-tray] button.btn-primary', (x) => x.click());
const ready = (p) => p.waitForFunction(() => { const x = document.querySelector('[data-save-tray] button.btn-primary'); return x && !x.disabled; }, { timeout: 60000 });
const is = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`); };
try {
  const pa = await a.newPage();
  const pb = await b.newPage();
  await pb.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pb.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1');
  await pb.evaluateOnNewDocument(() => {
    window.__downloads = [];
    window.__shared = [];
    window.__share = 'yes';
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads.push({ name: this.download, url: this.href }); else click.call(this); };
    navigator.canShare = () => window.__share !== 'no';
    navigator.share = async (d) => {
      if (window.__share === 'close') throw new DOMException('closed', 'AbortError');
      window.__shared.push(await Promise.all(d.files.map(async (f) => `${f.name}|${f.type}|${new Uint8Array(await f.arrayBuffer()).reduce((x, y) => x + y, 0)}`)));
    };
  });
  await Promise.all([pa.goto(`${SITE}/app?e2e`), pb.goto(`${SITE}/app?e2e`)]);
  await Promise.all([online(pa), online(pb)]);
  const [ca, cb] = await Promise.all([pa, pb].map((p) => p.evaluate(() => window.__hopdrop.getState().me.code)));
  await pb.evaluate((c) => window.__hopdrop.addDevice(c), ca);
  await pa.evaluate((c) => window.__hopdrop.addDevice(c), cb);
  await pa.waitForFunction(() => window.__hopdrop.getState().devices.some((d) => d.paired && d.pairedBack && d.online), { timeout: 30000 });
  // One transfer with 14 files, and the document last has no type, as some phones send it.
  const send = (from, n, docs) => pa.evaluate((c, from, n, docs) => {
    const out = Array.from({ length: n }, (_, i) => new File([new Uint8Array(300000).fill(i + 1)], `photo ${from + i}.jpg`, { type: i % 2 ? '' : 'image/jpeg' }));
    for (let i = 0; i < docs; i++) out.splice(3, 0, new File([new Uint8Array(1000).fill(9)], `doc ${i}.pdf`, { type: 'application/pdf' }));
    window.__hopdrop.sendFiles(c, out.map((file) => ({ file, dir: '' })));
  }, cb, from, n, docs);
  await send(1, 12, 2);
  await ready(pb);
  is(await pb.evaluate(() => window.__downloads.length), 0, 'automatic downloads');
  await new Promise((r) => setTimeout(r, 3500));
  if (shots) await pb.screenshot({ path: join(shots, 'save-tray.png') });
  log('14 files received, nothing downloaded by itself:', await pb.$eval('[data-save-tray]', (x) => x.innerText.replace(/\n+/g, ' / ')));

  await pb.evaluate(() => (window.__share = 'close'));
  await tapSave(pb);
  await new Promise((r) => setTimeout(r, 400));
  if (!(await pb.$('[data-save-tray]'))) throw new Error('closing the share sheet lost the files');
  is(await pb.$$eval('[data-save-tray] button', (x) => x.map((b) => b.textContent.trim()).filter(Boolean)), ['Save 12 photos and videos', 'Didn’t open? Save 5 at a time'], 'a way out when the sheet fails');
  await pb.evaluate(() => (window.__share = 'yes'));
  await ready(pb);
  await tapSave(pb);
  await pb.waitForFunction(() => window.__shared.length === 1);
  const first = await pb.evaluate(() => window.__shared[0]);
  is(first, Array.from({ length: 12 }, (_, i) => `photo ${i + 1}.jpg|image/jpeg|${300000 * (i + 1)}`), 'photos in one go');
  await ready(pb);
  await tapSave(pb);
  await pb.waitForFunction(() => window.__shared.length === 2 && !document.querySelector('[data-save-tray]'));
  is(await pb.evaluate(() => window.__shared[1].length), 2, 'documents');
  log('12 photos with one tap, then 2 documents with another; the bar is gone');

  await pb.evaluate(() => (window.__share = 'no'));
  await send(20, 5, 0);
  await ready(pb);
  await tapSave(pb);
  await pb.waitForFunction(() => window.__downloads.length > 0);
  is(await pb.evaluate(() => [window.__downloads.length, window.__downloads[0].name]), [1, 'photo 20.jpg'], 'without sharing, photos come as photos');
  await pb.$eval('[data-save-tray] [aria-label="Not now"]', (x) => x.click());
  await pb.evaluate(() => (window.__downloads = []));
  await send(0, 0, 3);
  await ready(pb);
  await tapSave(pb);
  await pb.waitForFunction(() => window.__downloads.length > 0);
  const zip = await pb.evaluate(async () => ({ n: window.__downloads.length, name: window.__downloads[0].name, head: Array.from(new Uint8Array(await (await fetch(window.__downloads[0].url)).arrayBuffer()).slice(0, 4)) }));
  is(zip, { n: 1, name: 'DropKiwi 3 files.zip', head: [80, 75, 3, 4] }, 'fallback');
  log('without sharing: photos as photos, documents as one ZIP');
  // Clear all in Recent: asks once, then the list, the bar and the stored files are gone.
  const press = (text) => pb.evaluate((t) => [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === t).pop().click(), text);
  await send(40, 2, 0);
  await pb.waitForFunction(() => window.__hopdrop.getState().transfers.filter((t) => t.status === 'done').length >= 3);
  await send(50, 1, 0);
  await send(60, 1, 0);
  await ready(pb);
  await pb.waitForFunction(() => document.querySelector('[data-pile]')?.children.length === 5 && /6/.test(document.querySelector('[data-view-all]')?.textContent ?? ''));
  is(await pb.$eval('[data-view-all]', (x) => x.textContent.trim()), 'View all6', 'the button above the pile');
  log('6 transfers: a pile of 5 and "View all 6"');
  await pb.evaluate(() => document.documentElement.style.setProperty('scroll-behavior', 'auto') ?? document.querySelector('[data-pile]').scrollIntoView({ block: 'center' }));
  await new Promise((r) => setTimeout(r, 4000));
  if (shots) await pb.screenshot({ path: join(shots, 'recent-clear.png') });
  await pb.$eval('[data-view-all]', (x) => x.click());
  await pb.waitForFunction(() => document.querySelectorAll('[role="dialog"] [data-way]').length === 6);
  await press('Clear all');
  await pb.waitForFunction(() => /Clear all\?/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''));
  is(await pb.evaluate(() => window.__hopdrop.getState().transfers.length), 6, 'nothing cleared before the answer');
  await press('Clear all');
  await pb.waitForFunction(() => window.__hopdrop.getState().transfers.length === 0 && !document.querySelector('[data-save-tray]'), { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 500));
  is(await pb.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming'); let n = 0; for await (const _ of d.keys()) n++; return n; }), 0, 'stored files left');
  log('Clear all: list, bar and stored files are gone');
  log('PASS');
} catch (e) {
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await Promise.all([a.close(), b.close()]);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
