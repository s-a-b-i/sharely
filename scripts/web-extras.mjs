// Puts the packaged extension on the website as a download (the landing page links to it).
// Run `npm run package` first, or use `npm run build:site`, which does both.
import { copyFileSync, existsSync } from 'node:fs';

// Any address the site does not have is answered with this copy of the page and a real 404 status (Vercel serves
// 404.html by itself); the page sees the address and shows "This page wandered off" (src/web/NotFound.tsx).
copyFileSync('dist-web/index.html', 'dist-web/404.html');

if (existsSync('dropkiwi.zip')) {
  copyFileSync('dropkiwi.zip', 'dist-web/dropkiwi-extension.zip');
  console.log('dist-web/dropkiwi-extension.zip added');
} else {
  console.warn('dropkiwi.zip not found: run `npm run build:site` so the site can offer the extension download.');
}
