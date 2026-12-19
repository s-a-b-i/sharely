// Puts the packaged extension on the website as a download (the landing page links to it).
// Run `npm run package` first, or use `npm run build:site`, which does both.
import { copyFileSync, existsSync } from 'node:fs';

if (existsSync('dropkiwi.zip')) {
  copyFileSync('dropkiwi.zip', 'dist-web/dropkiwi-extension.zip');
  console.log('dist-web/dropkiwi-extension.zip added');
} else {
  console.warn('dropkiwi.zip not found: run `npm run build:site` so the site can offer the extension download.');
}
