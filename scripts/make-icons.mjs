// Generates the PNG icons with no dependencies: the same construction as Social Float / Social Download
// (hard ink shadow, thick ink outline) with a white lightning bolt: a gradient tile for the extension, a flat violet tile for the website.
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

const inRound = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

// Lightning bolt, centred on the tile (0.465, 0.465).
const BOLT = [
  [0.53, 0.17], [0.27, 0.52], [0.44, 0.52], [0.38, 0.77], [0.66, 0.4], [0.49, 0.4], [0.57, 0.17],
];
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPoly(x, y, pts) {
  let d = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x1, y1] = pts[j], [x2, y2] = pts[i];
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    d = Math.min(d, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
  }
  return d;
}

const W = [255, 255, 255];
const K = [17, 17, 17];
const VIOLET = [108, 76, 245];
const STOPS = [[255, 216, 77], [46, 211, 160], [61, 139, 255], [108, 76, 245], [108, 76, 245]];

function colorAt(u, v, size, style) {
  const outline = size <= 16 ? 0.055 : 0.04;
  let hit = null;
  if (inRound(u, v, 0.1, 0.1, 0.97, 0.97, 0.1)) hit = K; // hard shadow
  if (inRound(u, v, 0.03, 0.03, 0.9, 0.9, 0.1)) hit = K; // tile outline
  if (inRound(u, v, 0.08, 0.08, 0.85, 0.85, 0.06)) {
    if (style === 'violet') hit = VIOLET; // website: flat violet tile, like its in-page mark
    else {
      // extension: the original gradient tile
      const f = Math.min((u + (1 - v)) / 2, 0.999) * 3, i = Math.floor(f), k = f - i;
      hit = STOPS[i].map((c, n) => c + (STOPS[i + 1][n] - c) * k);
    }
  }
  const su = u - 0.03, sv = v - 0.03; // small hard shadow under the bolt
  if (inPoly(su, sv, BOLT) || distToPoly(su, sv, BOLT) < outline) hit = hit ? K : hit;
  if (inPoly(u, v, BOLT) || distToPoly(u, v, BOLT) < outline) hit = K;
  if (inPoly(u, v, BOLT)) hit = W;
  return hit;
}

function render(size, style = 'gradient') {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 5;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const hit = colorAt((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size, size, style);
        if (!hit) continue;
        r += hit[0]; g += hit[1]; b += hit[2]; a += 255;
      }
      const n = S * S, o = y * (size * 4 + 1) + 1 + x * 4, cov = a / 255;
      raw[o] = cov ? r / cov : 0; raw[o + 1] = cov ? g / cov : 0; raw[o + 2] = cov ? b / cov : 0; raw[o + 3] = Math.round(a / n);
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
for (const s of [32, 180, 192, 512]) writeFileSync(`src/web/public/icons/${s}.png`, render(s, 'violet'));
mkdirSync('release', { recursive: true });
writeFileSync('release/icon-512.png', render(512));
writeFileSync('release/icon-web-512.png', render(512, 'violet'));
console.log('icons written');
