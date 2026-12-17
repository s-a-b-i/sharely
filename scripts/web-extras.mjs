// Puts the packaged extension on the website as a download (the landing page links to it).
// Run `npm run package` first, or use `npm run build:site`, which does both.
import { copyFileSync, existsSync } from 'node:fs';

if (existsSync('hopdrop.zip')) {
  copyFileSync('hopdrop.zip', 'dist-web/hopdrop-extension.zip');
  console.log('dist-web/hopdrop-extension.zip added');
} else {
  console.warn('hopdrop.zip not found: run `npm run build:site` so the site can offer the extension download.');
}
