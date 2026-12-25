// Draws the DropKiwi icon with no dependencies, at every size the extension, the website and the installed app need.
//
// A white kiwi bird, facing right with its long beak down, on the violet tile with a glossy top and a darker
// bottom edge. At 16 px the toes are dropped and the beak and legs are drawn thicker, so it stays readable.
// The in-app logo (src/ui/bits.tsx, Mark and KiwiWalk) uses the same geometry as SVG. Coordinates are 48 x 48.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

// ---------- geometry (48 x 48) ----------
export const TILE = { x0: 2, y0: 2, x1: 46, y1: 46, r: 11, edge: 2.6 };
export const BODY = { cx: 20.5, cy: 25.5, rx: 13, ry: 10 };
export const HEAD = { cx: 32.5, cy: 19.5, r: 5.6 };
export const EYE = { cx: 34.3, cy: 18.3, r: 1.1 };
// Beak: a quadratic curve from the face down to the tip.
export const BEAK = { x0: 37.2, y0: 21.4, cx: 41.6, cy: 24.6, x1: 42.8, y1: 32.4, w0: 1.25, w1: 0.75 };
export const LEGS = [
  [17.5, 33, 16.8, 39.4],
  [24, 33.6, 24.4, 39.8],
];
// Two toes forward and one back, splayed flat on the ground, from each ankle.
export const TOES = LEGS.flatMap(([, , ax, ay]) => [[ax, ay, ax + 4.4, ay + 1.4], [ax, ay, ax + 2.2, ay + 1.9], [ax, ay, ax - 2.1, ay + 1.4]]);

const inRound = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
/** Distance from a point to a segment. */
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
// The beak as a polyline of 16 short segments with a tapering width.
const BEAK_PTS = Array.from({ length: 17 }, (_, i) => {
  const t = i / 16, b = BEAK, u = 1 - t;
  return [u * u * b.x0 + 2 * u * t * b.cx + t * t * b.x1, u * u * b.y0 + 2 * u * t * b.cy + t * t * b.y1, b.w0 + (b.w1 - b.w0) * t];
});
function inKiwi(x, y, grow) {
  const b = BODY, h = HEAD;
  if (((x - b.cx) / (b.rx + grow * 0.5)) ** 2 + ((y - b.cy) / (b.ry + grow * 0.5)) ** 2 <= 1) return true;
  if ((x - h.cx) ** 2 + (y - h.cy) ** 2 <= (h.r + grow * 0.5) ** 2) return true;
  for (let i = 0; i < 16; i++) {
    const [ax, ay, w] = BEAK_PTS[i], [bx, by] = BEAK_PTS[i + 1];
    if (segDist(x, y, ax, ay, bx, by) <= w + grow) return true;
  }
  for (const [ax, ay, bx, by] of LEGS) if (segDist(x, y, ax, ay, bx, by) <= 1.15 + grow) return true;
  if (grow < 0.3) for (const [ax, ay, bx, by] of TOES) if (segDist(x, y, ax, ay, bx, by) <= 0.85) return true;
  return false;
}

const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const TOP = [123, 92, 247]; // #7b5cf7
const BOTTOM = [96, 64, 238]; // #6040ee
const EDGE = [74, 43, 208]; // #4a2bd0
const WHITE = [255, 255, 255];

/** Colour (rgb 0..255) of one point; layers painted bottom to top. */
function colorAt(x, y, size) {
  const t = TILE;
  if (!inRound(x, y, t.x0, t.y0, t.x1, t.y1, t.r)) return null;
  let c = EDGE;
  if (inRound(x, y, t.x0, t.y0, t.x1, t.y1 - t.edge, t.r)) {
    c = lerp(TOP, BOTTOM, Math.min(1, Math.max(0, (x + y - 4) / 84)));
    if (y < 24) c = lerp(c, WHITE, 0.16 * (1 - y / 24)); // gloss on the upper half
  }
  const grow = size <= 16 ? 0.7 : size <= 32 ? 0.3 : 0;
  if (inKiwi(x, y - 1.4, grow)) c = lerp(c, EDGE, 0.45); // soft shadow under the bird
  if (inKiwi(x, y, grow)) c = WHITE;
  if ((x - EYE.cx) ** 2 + (y - EYE.cy) ** 2 <= (EYE.r + grow * 0.6) ** 2) c = BOTTOM;
  return c;
}

/**
 * The same for Google Play, which rounds the corners itself and shows transparent ones black: violet to every edge, no
 * bottom edge, and the bird a little smaller, in the middle.
 */
function colorFull(x, y) {
  let c = lerp(TOP, BOTTOM, (x + y) / 96);
  if (y < 24) c = lerp(c, WHITE, 0.16 * (1 - y / 24));
  const kx = 25.5 + (x - 24) / 0.88, ky = 27.7 + (y - 24) / 0.88;
  if (kx < 6 || kx > 45 || ky < 13 || ky > 44) return c; // nowhere near the bird
  if (inKiwi(kx, ky - 1.4, 0)) c = lerp(c, EDGE, 0.45);
  if (inKiwi(kx, ky, 0)) c = WHITE;
  if ((kx - EYE.cx) ** 2 + (ky - EYE.cy) ** 2 <= EYE.r ** 2) c = BOTTOM;
  return c;
}

function render(size, color = colorAt) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 6; // supersampling
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = color(((x + (sx + 0.5) / S) / size) * 48, ((y + (sy + 0.5) / S) / size) * 48, size);
        if (!c) continue;
        r += c[0]; g += c[1]; b += c[2]; a += 255;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4, cov = a / 255;
      raw[o] = cov ? r / cov : 0; raw[o + 1] = cov ? g / cov : 0; raw[o + 2] = cov ? b / cov : 0; raw[o + 3] = Math.round(a / (S * S));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Only the Google Play icon: bun scripts/make-icons.mjs --play
if (process.argv.includes('--play')) {
  mkdirSync('release', { recursive: true });
  writeFileSync('release/play-icon-512.png', render(512, colorFull));
  console.log('Google Play icon written');
  process.exit(0);
}

mkdirSync('public/icons', { recursive: true });
for (const s of [16, 32, 48, 128]) writeFileSync(`public/icons/${s}.png`, render(s));
mkdirSync('src/web/public/icons', { recursive: true });
for (const s of [32, 180, 192, 512]) writeFileSync(`src/web/public/icons/${s}.png`, render(s));
mkdirSync('release', { recursive: true });
writeFileSync('release/icon-512.png', render(512));
mkdirSync('docs/images', { recursive: true });
writeFileSync('docs/images/icon.png', render(512));
console.log('icons written');
