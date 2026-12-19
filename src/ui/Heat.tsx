import { useEffect, useRef } from 'react';
import { seeded, type Point } from './neurons';

/** The steps of the heat map, from the edge to the warmest spots, and the line between two steps. */
const HEAT: [number, number, number][] = [
  [240, 236, 252],
  [231, 225, 250],
  [220, 211, 248],
  [207, 195, 246],
  [192, 176, 243],
  [176, 157, 240],
];
const LINE: [number, number, number] = [150, 130, 224];
const RISE = 0.8;

/**
 * The map behind the network: a heat map in clear steps, like the heights on a hiking map. It is warm around every
 * device, warmest around connected ones. Drawn once for each arrangement. `kinds`: linked, nearby or saved, per device.
 */
export function Heat({ w, h, mid, at, low, kinds }: { w: number; h: number; mid: Point; at: Point[]; low: Point[]; kinds: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const scale = Math.min(1.5, devicePixelRatio || 1);
    const [W, H] = [Math.round(w * scale), Math.round(h * scale)];
    el.width = W;
    el.height = H;
    const reach = Math.sqrt(w * h) * 0.115;
    const rnd = seeded('heat');
    const kind = kinds.split(',');
    const hills = [
      { at: mid, high: 2.3, r: reach * 0.95 },
      ...at.map((p, i) => ({ at: p, high: kind[i] === 'linked' ? 3.9 : kind[i] === 'nearby' ? 2.3 : 1.2, r: reach * (kind[i] === 'linked' ? 0.8 : 0.7) })),
      // Low ground everywhere else, so that it reads as a map right up to the edge.
      ...low.map((p) => ({ at: p, high: 0.2 + rnd() * 1.15, r: reach * (0.5 + rnd() * 0.45) })),
    ];
    // Worked out on a coarse grid and filled in between.
    const step = 7;
    const [gx, gy] = [Math.ceil(w / step) + 2, Math.ceil(h / step) + 2];
    const field = new Float32Array(gx * gy);
    for (let y = 0; y < gy; y++)
      for (let x = 0; x < gx; x++) {
        const [px, py] = [x * step, y * step];
        let v = 0;
        // Squared, so that devices close together keep their own hills and do not melt into one dark spot.
        for (const b of hills) v += (b.high * Math.exp(-((px - b.at[0]) ** 2 + (py - b.at[1]) ** 2) / (2 * b.r * b.r))) ** 2;
        v = Math.sqrt(v) * 1.12;
        // It fades out towards the edge, round rather than square.
        const out = (Math.abs(px / w - 0.5) * 2) ** 3.4 + (Math.abs(py / h - 0.5) * 2) ** 3.4;
        field[y * gx + x] = v * Math.max(0, 1 - out) ** 0.7;
      }
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let y = 0, p = 0; y < H; y++) {
      const fy = y / scale / step;
      const iy = Math.floor(fy);
      const v = fy - iy;
      for (let x = 0; x < W; x++, p += 4) {
        const fx = x / scale / step;
        const ix = Math.floor(fx);
        const u = fx - ix;
        const i = iy * gx + ix;
        const a = field[i] as number;
        const b = field[i + 1] as number;
        const c = field[i + gx] as number;
        const e = field[i + gx + 1] as number;
        const level = ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v) / RISE;
        // How far the nearest step is, in pixels.
        const up = Math.round(level);
        let line = 0;
        if (up >= 1 && up <= HEAT.length) {
          const slope = Math.hypot(b - a + e - c, c - a + e - b) / 2 / step;
          line = Math.max(0, 1 - ((Math.abs(level - up) * RISE) / Math.max(slope, 0.002)) * 1.1) * 0.55;
        }
        const fill = HEAT[Math.min(HEAT.length, Math.floor(level)) - 1];
        for (let k = 0; k < 3; k++) {
          const ink = LINE[k] as number;
          d[p + k] = fill ? (fill[k] as number) * (1 - line) + ink * line : ink;
        }
        d[p + 3] = fill ? 255 : line * 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, [w, h, mid, at, low, kinds]);
  return <canvas ref={ref} className="net-layer net-heat" style={{ width: w, height: h }} aria-hidden="true" />;
}
