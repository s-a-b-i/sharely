// One file to two devices at once, chosen on the radar: both get it complete, each with its own transfer.
//   npm run build:site && npm run preview:web (in another terminal) && node tests/e2e-multi.mjs [screenshot dir]
import puppeteer from 'puppeteer';
import { join } from 'node:path';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const shots = process.argv[2];
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const hash = () => {
  // Received files are read back from the browser's storage and hashed there.
  return (async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('hopdrop-incoming');
    for await (const f of dir.values()) return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await f.getFile()).arrayBuffer()))).join();
  })();
};
const browsers = await Promise.all([0, 1, 2].map(() => puppeteer.launch({ headless: true })));
try {
  const [a, b, c] = await Promise.all(
    browsers.map(async (x) => {
      const p = await x.newPage();
      await p.setViewport({ width: 1366, height: 720 });
      await p.goto(`${SITE}/app?e2e`);
      await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
      return p;
    }),
  );
  for (const p of [b, c]) {
    const me = await p.evaluate(() => window.__hopdrop.getState().me);
    await a.evaluate((c) => window.__hopdrop.addDevice(c), me.code);
    await p.waitForSelector('[data-asks]', { timeout: 30000 });
    await p.$$eval('[data-asks] button', (l) => l.find((x) => x.textContent.trim() === 'Accept').click());
  }
  await a.waitForFunction(() => document.querySelectorAll('[data-star="linked"]').length === 2, { timeout: 30000 });
  await a.waitForFunction(() => !document.querySelector('[data-stage]'), { timeout: 20000 });
  if (await a.$('.star-on')) throw new Error('with two devices nobody may be chosen beforehand');
  await a.$$eval('[data-star="linked"]', (l) => l[0].click());
  await a.waitForFunction(() => document.querySelectorAll('.star-on').length === 1);
  await a.$$eval('[data-star="linked"]:not(.star-on)', (l) => l[0].click());
  await a.waitForFunction(() => document.querySelectorAll('.star-on').length === 2);
  if (!/Send to 2 devices/.test(await a.$eval('[data-send]', (x) => x.textContent))) throw new Error('the button does not say 2 devices');
  const sum = await a.evaluate(async () => {
    const data = new Uint8Array(30 * 1024 * 1024);
    for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
    const dt = new DataTransfer();
    dt.items.add(new File([data], 'For both.bin'));
    const input = document.querySelector('input[type="file"][multiple]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join();
  });
  await a.waitForSelector('[data-held]');
  await a.click('[data-send]');
  if (shots) {
    await a.waitForSelector('.net-part');
    await a.screenshot({ path: join(shots, 'multi.png') });
  }
  await Promise.all([b, c].map((p) => p.waitForFunction(() => window.__hopdrop.getState().transfers[0]?.status === 'done', { timeout: 90000 })));
  for (const p of [b, c]) if ((await p.evaluate(hash)) !== sum) throw new Error('the file arrived damaged');
  const out = await a.evaluate(() => window.__hopdrop.getState().transfers.map((t) => t.status).join());
  if (out !== 'done,done') throw new Error(`sender shows ${out}`);
  log('one file to two devices at once, both checksums match');
  log('PASS');
} catch (e) {
  log('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map((x) => x.close()));
}
