// Draws the Hopdrop icon with no dependencies, at every size the extension, the website and the installed app need.
//
// The idea: "hop" + "drop". A white drop (the file landing on your device) at the end of a hopping trail of dots
// that grow as they near it (the file jumping across), on a violet tile with a glossy top and a darker bottom
// edge, like the app's 3D buttons. At 16 px only the drop and the largest dot are drawn, so it stays readable.
// The in-app logo (src/ui/bits.tsx, Mark) uses the same geometry as SVG. Coordinates are in a 48 x 48 space.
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
export const DROP = { ax: 29, ay: 8.5, cx: 29, cy: 29.5, r: 11 }; // apex and round bottom
// The hop: dots on an arc that rises from the lower left and curves into the tip of the drop.
export const DOTS = [
  { x: 8.6, y: 33.5, r: 1.8 },
  { x: 10.4, y: 23.6, r: 2.3 },
  { x: 16.2, y: 14.8, r: 2.8 },
];
// The arrow cut into the drop: a file arriving.
const ARROW = { x: 29, top: 21.5, shaft: 1.55, headTop: 27.2, tip: 34.6, half: 5.4 };
function inArrow(x, y) {
  const a = ARROW;
  if (y >= a.top && y <= a.headTop + 0.6 && Math.abs(x - a.x) <= a.shaft) return true;
  if (y < a.headTop || y > a.tip) return false;
  return Math.abs(x - a.x) <= a.half * ((a.tip - y) / (a.tip - a.headTop));
}

const inRound = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

/** A drop: the circle plus the cone from the apex down to where its sides touch the circle (exact tangents). */
function inDrop(x, y, d = DROP, grow = 0) {
  const r = d.r + grow;
  if ((x - d.cx) ** 2 + (y - d.cy) ** 2 <= r * r) return true;
  const dist = d.cy - d.ay; // apex straight above the centre
  const half = Math.asin(Math.min(1, r / dist)); // half-angle of the cone
  const px = x - d.ax, py = y - (d.ay - grow);
  if (py <= 0) return false;
  const along = py; // distance along the downward axis
  const tangentDepth = dist - r * Math.sin(half); // the cone ends where the tangent points are
  if (along > tangentDepth + grow) return false;
  return Math.abs(px) <= along * Math.tan(half);
}

const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const TOP = [139, 109, 255]; // #8b6dff
const BOTTOM = [76, 47, 220]; // #4c2fdc
const EDGE = [58, 31, 174]; // #3a1fae
const WHITE = [255, 255, 255];

/** Colour (rgba 0..255) of one point; layers painted bottom to top. */
function colorAt(x, y, size) {
  const t = TILE;
  if (!inRound(x, y, t.x0, t.y0, t.x1, t.y1, t.r)) return null;
  // 3D edge along the bottom, then the face above it.
  let c = EDGE;
  if (inRound(x, y, t.x0, t.y0, t.x1, t.y1 - t.edge, t.r)) {
    c = lerp(TOP, BOTTOM, Math.min(1, Math.max(0, (x + y - 4) / 84)));
    if (y < 24) c = lerp(c, WHITE, 0.16 * (1 - y / 24)); // gloss on the upper half
  }
  // Soft shadow under the drop and dots, then the white shapes.
  const small = size <= 16;
  const dots = small ? DOTS.slice(2) : size <= 32 ? DOTS.slice(1) : DOTS;
  const shadow = inDrop(x, y - 1.4) || dots.some((d) => (x - d.x) ** 2 + (y - 1.2 - d.y) ** 2 <= d.r * d.r);
  if (shadow) c = lerp(c, EDGE, 0.45);
  const face = c;
  if (inDrop(x, y) || dots.some((d) => (x - d.x) ** 2 + (y - d.y) ** 2 <= (d.r + (small ? 0.6 : 0)) ** 2)) c = WHITE;
  if (inDrop(x, y) && inArrow(x, y)) c = lerp(face, BOTTOM, 0.35); // the arrow shows the tile colour through the drop
  return c;
}

function render(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 6; // supersampling
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = colorAt(((x + (sx + 0.5) / S) / size) * 48, ((y + (sy + 0.5) / S) / size) * 48, size);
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

mkdirSync('public/icons', { recursive: true });
for (const s of [16, 32, 48, 128]) writeFileSync(`public/icons/${s}.png`, render(s));
mkdirSync('src/web/public/icons', { recursive: true });
for (const s of [32, 180, 192, 512]) writeFileSync(`src/web/public/icons/${s}.png`, render(s));
mkdirSync('release', { recursive: true });
writeFileSync('release/icon-512.png', render(512));
mkdirSync('docs/images', { recursive: true });
writeFileSync('docs/images/icon.png', render(512));
console.log('icons written');
