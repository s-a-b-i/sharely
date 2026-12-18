// Makes src/web/public/images/hero-app.jpg, the Hopdrop screen shown on the laptop in the home page photo.
//   npm run build:web && npm run preview:web (in another terminal) && node scripts/hero-shot.mjs
import puppeteer from 'puppeteer';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ headless: true });
const p = await b.newPage();
await p.setViewport({ width: 1500, height: 986, deviceScaleFactor: 1 });
await p.goto('http://localhost:4173/app?e2e');
await p.evaluate(() => localStorage.setItem('hopdrop:theme', 'light'));
await p.reload();
await sleep(2500);
await p.evaluate(() => {
  const e = window.__hopdrop;
  const now = Date.now();
  const dev = (code, name, platform, online) => e.devices.set(code, { code, name, platform, paired: true, pairedBack: true, online, lastSeen: now });
  dev('K7QM-2XPA', 'Sleepy Gecko', 'iPhone · Safari', true);
  dev('B4RT-9KLE', 'Brave Otter', 'Windows · Edge', true);
  dev('Q2ZN-7HWD', 'Calm Falcon', 'Android · Chrome', false);
  const f = (name, size, mime, done) => ({ name, dir: '', size, mime, done });
  const t = (id, direction, peer, peerName, files, status, ago, speed = 0) => {
    const total = files.reduce((s, x) => s + x.size, 0), done = files.reduce((s, x) => s + x.done, 0);
    e.transfers.set(id, { id, direction, kind: 'files', peer, peerName, files, total, done, status, createdAt: now - ago, finishedAt: status === 'done' ? now - ago + 9000 : undefined, speed });
  };
  t('a', 'out', 'K7QM-2XPA', 'Sleepy Gecko', [f('Holiday in Hunza.mp4', 4.2e9, 'video/mp4', 2.7e9)], 'active', 60000, 48e6);
  t('b', 'in', 'K7QM-2XPA', 'Sleepy Gecko', [f('IMG_2041.HEIC', 3.1e6, 'image/heic', 3.1e6), f('IMG_2042.HEIC', 2.9e6, 'image/heic', 2.9e6)], 'done', 600000);
  t('c', 'out', 'B4RT-9KLE', 'Brave Otter', [f('Project proposal.pdf', 1.8e6, 'application/pdf', 1.8e6)], 'done', 3600000);
  t('d', 'in', 'B4RT-9KLE', 'Brave Otter', [f('Design files.zip', 920e6, 'application/zip', 920e6)], 'done', 7200000);
  e.emit();
});
await sleep(1500);
await p.screenshot({ path: 'src/web/public/images/hero-app.jpg', type: 'jpeg', quality: 86 });
await b.close();
