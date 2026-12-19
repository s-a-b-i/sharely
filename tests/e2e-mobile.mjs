// No sideways scrolling on phones: opens the app at iPhone width (375 px) with a paired device, picked files,
// a running transfer and some activity, in light and dark, and fails if anything sticks out past the screen.
//   npm run build:site && npm run preview:web (in another terminal) && node tests/e2e-mobile.mjs [screenshot dir]
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const shots = process.argv[2];
const work = mkdtempSync(join(tmpdir(), 'hopdrop-mobile-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const me = (p) => p.evaluate(() => window.__hopdrop.getState().me);

/** Elements whose right edge passes the viewport, outermost first. */
const overflowing = (p) =>
  p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= w + 1) continue;
      // Skip children of something already reported, and anything inside a scroll box.
      if (out.some((o) => o.el.contains(el))) continue;
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ov = getComputedStyle(a).overflowX;
        if (ov === 'auto' || ov === 'scroll' || ov === 'hidden' || ov === 'clip') {
          clipped = a.getBoundingClientRect().right <= w + 1;
          if (clipped) break;
        }
      }
      if (!clipped) out.push({ el, tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 90), text: (el.textContent || '').trim().slice(0, 40), right: Math.round(r.right) });
    }
    return { scroll: document.documentElement.scrollWidth, width: w, items: out.map(({ el, ...rest }) => rest).slice(0, 8) };
  });

const a = await puppeteer.launch({ headless: true, userDataDir: join(work, 'a') });
const b = await puppeteer.launch({ headless: true, userDataDir: join(work, 'b') });
let bad = false;
try {
  const pa = await a.newPage();
  const pb = await b.newPage();
  await pa.setViewport({ width: 375, height: 812, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await pa.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
  await pa.goto(`${SITE}/app?e2e`);
  await pb.goto(`${SITE}/app?e2e`);
  // Before pairing: the first-run screen, and the landing page.
  for (const [name, url] of [['first run', `${SITE}/app?e2e`], ['landing page', `${SITE}/`]]) {
    if (name === 'landing page') await pa.goto(url);
    await sleep(1500);
    const r = await overflowing(pa);
    const ok = r.scroll <= r.width + 1 && r.items.length === 0;
    log(`${name}: page ${r.scroll}px wide on a ${r.width}px screen ${ok ? 'OK' : 'OVERFLOW'}`);
    for (const it of r.items) log('   sticks out:', it.tag, `right=${it.right}`, JSON.stringify(it.text), it.cls);
    if (!ok) bad = true;
    if (shots) await pa.screenshot({ path: join(shots, `mobile-${name.replace(' ', '-')}.png`), fullPage: true });
  }
  await pa.goto(`${SITE}/app?e2e`);
  let ma, mb;
  do {
    await sleep(300);
    ma = await me(pa);
    mb = await me(pb);
  } while (ma.status !== 'online' || mb.status !== 'online');
  await pa.evaluate((c) => window.__hopdrop.addDevice(c), mb.code);
  await pb.evaluate((c) => window.__hopdrop.addDevice(c), ma.code);
  while (!(await pa.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.online && d.pairedBack)))) await sleep(300);
  // A tap on a device: the sheet rises, Files opens the picker with the page behind it usable again, Text focuses the box.
  await pa.waitForFunction(() => !document.querySelector('[data-stage]'));
  const pick = async (text) => {
    await pa.waitForSelector('[data-star="linked"]');
    await pa.$eval('[data-send]', (b) => b.click());
    await pa.waitForSelector('dialog.sheet[open]');
    await sleep(800);
    const r = await overflowing(pa);
    if (r.scroll > r.width + 1) throw new Error('the sheet makes the page scroll sideways');
    const h = await pa.evaluateHandle((t) => [...document.querySelectorAll('.sheet button')].find((x) => x.textContent.trim() === t), text);
    return h.asElement();
  };
  const note = join(work, 'sheet.txt');
  writeFileSync(note, 'from the sheet');
  const files1 = await pick('Files');
  const [chooser] = await Promise.all([pa.waitForFileChooser({ timeout: 5000 }), files1.click()]);
  await chooser.accept([note]);
  await pa.waitForFunction(() => !document.querySelector('.sheet') && window.__hopdrop.getState().transfers.some((t) => t.files[0]?.name === 'sheet.txt'), { timeout: 5000 });
  await (await pick('Text or link')).click();
  await pa.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA', { timeout: 5000 });
  await pa.keyboard.type('hello from the sheet');
  await pa.keyboard.press('Tab');
  await pa.keyboard.press('Enter');
  await pa.waitForFunction(() => !document.querySelector('.sheet') && window.__hopdrop.getState().transfers.some((t) => t.text === 'hello from the sheet'), { timeout: 5000 });
  log('send sheet: files and text OK');
  // Several devices with long names: the device buttons in Send must wrap instead of pushing the page sideways
  // (the bug from the iPhone screenshot: "Jolly Lynx" next to "Chrome on Windows").
  await pa.evaluate(() => {
    window.__hopdrop.addDevice('K7QM2XPA', 'Chrome on Windows');
    window.__hopdrop.addDevice('N3JW8BJ8', 'Edge on Windows Office Laptop');
  });
  // Long names on purpose: they are what pushes layouts sideways.
  await pb.evaluate((c) => window.__hopdrop.sendText(c, 'https://example.com/a/very/long/link/that/keeps/going/and/going/without/any/spaces/at/all?with=query&and=more'), ma.code);
  await sleep(1500);
  const files = ['WhatsApp Image 2026-12-17 at 7.10.04 PM (1).jpeg', 'IMG_4211_with_an_extremely_long_file_name_that_never_ends.mov'].map((n) => {
    const f = join(work, n);
    writeFileSync(f, Buffer.alloc(30 * 1024 * 1024, 1));
    return f;
  });
  await (await pa.$('input[type="file"][multiple]')).uploadFile(...files);
  await sleep(800);

  for (const theme of ['light', 'dark']) {
    await pa.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    for (const stage of ['picked', 'sending']) {
      if (stage === 'sending') {
        await pa.$$eval('button', (bs) => [...bs].find((x) => x.dataset.send !== undefined)?.click());
        await sleep(1500);
      }
      const r = await overflowing(pa);
      const ok = r.scroll <= r.width + 1 && r.items.length === 0;
      log(`${theme} ${stage}: page ${r.scroll}px wide on a ${r.width}px screen ${ok ? 'OK' : 'OVERFLOW'}`);
      for (const it of r.items) log('   sticks out:', it.tag, `right=${it.right}`, JSON.stringify(it.text), it.cls);
      if (!ok) bad = true;
      if (shots) await pa.screenshot({ path: join(shots, `mobile-${theme}-${stage}.png`), fullPage: true });
      if (stage === 'sending') break;
    }
    if (theme === 'light') {
      // Reload state for the dark pass: pick the files again.
      await (await pa.$('input[type="file"][multiple]')).uploadFile(...files);
      await sleep(800);
    }
  }
  log(bad ? 'FAIL' : 'PASS');
  if (bad) process.exitCode = 1;
} catch (e) {
  log('FAIL', e);
  process.exitCode = 1;
} finally {
  await a.close();
  await b.close();
  rmSync(work, { recursive: true, force: true });
}
