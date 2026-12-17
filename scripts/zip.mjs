// Packages dist/ into sharely.zip, or the file named on the command line (files at the zip root), the format the Chrome Web Store expects.
// The Store refuses a manifest with a "key" field (it assigns the ID itself), so the zip gets a copy of dist/
// whose manifest has no key; dist/ itself keeps it, so the unpacked extension keeps its fixed ID while developing.
// Uses bsdtar, which writes real zip files: on Windows that is the system tar.exe (a "tar" earlier on PATH, such as
// the one bundled with Git Bash, would silently write a tar file instead), and on macOS the system tar.
import { execFileSync } from 'node:child_process';
import { closeSync, cpSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const OUT = resolve(process.argv[2] ?? 'sharely.zip');
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

// The Store's manifest limits, checked here so an upload is not refused.
const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
delete manifest.key;
if (manifest.name.length > 75) throw new Error(`manifest name is ${manifest.name.length} characters; the Store allows 75.`);
if (manifest.description.length > 132) throw new Error(`manifest description is ${manifest.description.length} characters; the Store allows 132.`);

const stage = mkdtempSync(join(tmpdir(), 'sharely-zip-'));
try {
  cpSync('dist', stage, { recursive: true });
  writeFileSync(join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  rmSync(OUT, { force: true });
  // Entries are listed one by one so the archive paths start at manifest.json, with no leading './'.
  execFileSync(tar, ['-a', '-cf', OUT, '-C', stage, ...readdirSync(stage)], { stdio: 'inherit' });
} finally {
  rmSync(stage, { recursive: true, force: true });
}

// A zip file starts with "PK"; refuse to report success for anything else.
const fd = openSync(OUT, 'r');
const head = Buffer.alloc(2);
readSync(fd, head, 0, 2, 0);
closeSync(fd);
if (head.toString('latin1') !== 'PK') throw new Error(`${OUT} is not a zip file: this system's tar cannot write zip archives.`);
console.log(`wrote ${OUT} (manifest without "key", description ${manifest.description.length}/132 characters)`);
