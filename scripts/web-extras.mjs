// Puts the packaged extension on the website as a download (the landing page links to it).
// Run `npm run package` first, or use `npm run build:site`, which does both.
import { copyFileSync, existsSync } from 'node:fs';

if (existsSync('sharely.zip')) {
  copyFileSync('sharely.zip', 'dist-web/sharely-extension.zip');
  console.log('dist-web/sharely-extension.zip added');
} else {
  console.warn('sharely.zip not found: run `npm run build:site` so the site can offer the extension download.');
}
