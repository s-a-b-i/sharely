// Screenshots of the built website (landing page, desktop and phone). Needs `npm run preview:web` running.
//   node scripts/site-shots.mjs <out-dir>
import puppeteer from 'puppeteer';
const out = process.argv[2] ?? '.';
const b = await puppeteer.launch({ headless: true });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 800 });
await p.goto('http://localhost:4173/');
await new Promise((r) => setTimeout(r, 800));
await p.screenshot({ path: `${out}/landing-desktop.png`, fullPage: true });
await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 1 });
await p.goto('http://localhost:4173/');
await new Promise((r) => setTimeout(r, 800));
await p.screenshot({ path: `${out}/landing-mobile.png` });
await b.close();
console.log('ok');
