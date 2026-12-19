// Takes the screens in "How it works" on the home page (src/web/shots): the real website on four devices that ask,
// accept and send to each other. Run it again after a change to the look of the app.
//   npm run build:site && npm run preview:web (in another terminal), then: node scripts/how-shots.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer';

const OUT = new URL('../src/web/shots/', import.meta.url);
const SITE = 'http://localhost:4173';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
};
// The same shape as the laptop and the phone in src/web/devices.tsx.
const WIDE = { width: 1120, height: 714, deviceScaleFactor: 1.6 };
const TALL = { width: 390, height: 790, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
// All pages count as visible, or the browser slows down those in the background.
const browser = await puppeteer.launch({ headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const studio = await browser.newPage();

async function device(name, ua, view) {
  const p = await (await browser.createBrowserContext()).newPage();
  await p.setViewport(view);
  await p.setUserAgent(UA[ua]);
  await p.evaluateOnNewDocument((n) => {
    Object.defineProperty(navigator, 'userAgentData', { get: () => undefined }); // only the line above counts
    // The QR codes in the pictures lead to the real site, not to this computer.
    localStorage.setItem('hopdrop:settings', JSON.stringify({ deviceName: n, webUrl: 'https://share-ly.netlify.app/', sounds: false, discoverable: false }));
  }, name);
  await p.goto(`${SITE}/app?e2e`);
  await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 40000 });
  return p;
}
async function save(name, p, width) {
  const png = await p.screenshot({ type: 'png' });
  const b64 = await studio.evaluate(
    async (src, width) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = Object.assign(document.createElement('canvas'), { width, height: Math.round((i.height * width) / i.width) });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(i, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', 0.84).split(',')[1];
    },
    `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
    width,
  );
  writeFileSync(new URL(`${name}.webp`, OUT), Buffer.from(b64, 'base64'));
  console.log(name, Math.round((b64.length * 0.75) / 1024), 'KB');
}
const laptop = (name, p) => save(name, p, 1560);
const phone = (name, p) => save(name, p, 640);
const code = (p) => p.evaluate(() => window.__hopdrop.getState().me.code);
const add = (p, c) => p.evaluate((c) => window.__hopdrop.addDevice(c), c);
const calm = (p) => p.waitForFunction(() => !document.querySelector('[data-connection], [data-celebration] > *'), { timeout: 20000 });
const linked = (p, n) => p.waitForFunction((n) => window.__hopdrop.getState().devices.filter((d) => d.paired && d.pairedBack && d.online).length === n, { timeout: 30000 }, n);

try {
  const [mac, iphone, ipad, pc] = await Promise.all([device('MacBook', 'mac', WIDE), device('iPhone', 'ios', TALL), device('iPad', 'ipad', WIDE), device('Office PC', 'pc', WIDE)]);
  const [cm, ci, cp, co] = await Promise.all([mac, iphone, ipad, pc].map(code));
  await sleep(1500);
  await laptop('mac-code', mac);

  // The Mac asks the iPhone, and the iPhone says yes.
  await add(mac, ci);
  await iphone.waitForSelector('[data-asks]', { timeout: 30000 });
  await sleep(900);
  await phone('iphone-ask', iphone);
  await laptop('mac-waiting', mac);
  await iphone.$$eval('[data-asks] button', (l) => l.find((x) => x.textContent.trim() === 'Accept').click());
  await iphone.waitForSelector('[data-stage]', { timeout: 20000 });
  await sleep(2600);
  await phone('iphone-connected', iphone);

  for (const [p, c] of [[ipad, cp], [pc, co]]) {
    await add(p, cm);
    await add(mac, c);
  }
  await linked(mac, 3);
  await sleep(6000);
  await calm(mac);
  await sleep(1500);

  // The Mac chooses all three and sends them a video.
  await mac.evaluate(() => [...document.querySelectorAll('[data-star="linked"]')].forEach((x, i) => setTimeout(() => x.click(), i * 120)));
  await sleep(1700);
  await laptop('mac-chosen', mac);
  await mac.evaluate((to) => {
    const file = new File([new Uint8Array(170 * 1024 * 1024)], 'Holiday video.mp4', { type: 'video/mp4' });
    for (const c of to) void window.__hopdrop.sendFiles(c, [{ file, dir: '' }]);
  }, [cp, ci, co]);
  const at = (from) =>
    mac.waitForFunction((a) => {
      const l = window.__hopdrop.getState().transfers;
      return l.length === 3 && l.reduce((x, t) => x + t.done / t.total, 0) / 3 > a;
    }, { timeout: 60000, polling: 30 }, from);
  await at(0.16);
  await laptop('mac-sending-1', mac);
  await at(0.5);
  await Promise.all([laptop('mac-sending-2', mac)]);
  await at(0.999);
  await mac.waitForFunction(() => window.__hopdrop.getState().transfers.every((t) => t.status === 'done'), { timeout: 60000 });
  await sleep(5200);
  await Promise.all([calm(mac), calm(iphone)]);
  await laptop('mac-sent', mac);
  await phone('iphone-received', iphone);
} catch (e) {
  console.error('FAILED', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
