import { memo, useEffect, useRef } from 'react';
import { box, LOT, pane, seeded, shape, toScreen, type Lot, type Point } from './lots';

type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number) => `rgb(${a.map((x, i) => Math.round(x + ((b[i] as number) - x) * t)).join()})`;
/** The walls, roofs and ground far away from any device, and right beside one: the city is a heat map. */
const COOL: Record<'roof' | 'left' | 'right' | 'lot' | 'glass', Rgb> = { roof: [247, 245, 253], left: [229, 224, 245], right: [216, 209, 239], lot: [239, 236, 249], glass: [201, 192, 232] };
const WARM: typeof COOL = { roof: [222, 212, 252], left: [190, 174, 244], right: [167, 148, 236], lot: [222, 214, 249], glass: [139, 116, 228] };

/**
 * The city behind the devices: lots, streets, small houses with windows, trees and parks. Houses near a device are
 * taller and warmer. Nothing tall stands in front of a device or its street. Drawn once for each arrangement.
 */
export const City = memo(function City({ w, h, large, mid, lots, streets }: { w: number; h: number; large: boolean; mid: Point; lots: Lot[]; streets: Lot[][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const scale = Math.min(1.5, devicePixelRatio || 1);
    el.width = w * scale;
    el.height = h * scale;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const lot = LOT[large ? 'large' : 'small'];
    const unit = large ? 1 : 0.68;
    const outline = (p: Point[]) => {
      p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
      g.closePath();
    };
    const fill = (p: Point[], color: string) => {
      g.beginPath();
      outline(p);
      g.fillStyle = color;
      g.fill();
    };
    const homes = [[0, 0] as Lot, ...lots];
    // The lots beside the streets in use stay low, so that the street can be seen.
    const open = new Set<string>();
    for (const s of streets)
      for (let k = 1; k < s.length; k++) {
        const [a, b] = [s[k - 1] as Lot, s[k] as Lot];
        const n = Math.max(1, Math.round(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) * 2));
        for (let m = 0; m <= n; m++) {
          const [i, j] = [a[0] + ((b[0] - a[0]) * m) / n, a[1] + ((b[1] - a[1]) * m) / n];
          open.add(`${Math.ceil(i)},${Math.ceil(j)}`);
        }
      }
    // So do those in front of a device, where its name is.
    for (const [i, j] of homes) for (const [x, y] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]] as Lot[]) open.add(`${i + x},${j + y}`);
    const taken = new Set(homes.map((l) => l.join()));
    const reach = Math.ceil(Math.max(w / lot[0], h / lot[1]) / 2) + 2;
    const all: { l: Lot; c: Point; rim: number }[] = [];
    for (let i = -reach; i <= reach; i++)
      for (let j = -reach; j <= reach; j++) {
        const c = toScreen(mid, lot, [i, j]);
        // The city ends in a rounded, uneven edge.
        const out = Math.abs((c[0] / w - 0.5) * 2) ** 2.6 + Math.abs((c[1] / h - 0.5) * 2) ** 2.6;
        const rim = 1 - out - seeded(`rim${i},${j}`)() * 0.22;
        if (rim > 0 && c[0] > lot[0] && c[0] < w - lot[0] && c[1] > lot[1] + 14 * unit && c[1] < h - lot[1]) all.push({ l: [i, j], c, rim });
      }
    all.sort((a, b) => a.c[1] - b.c[1]);
    for (const { l, c, rim } of all) {
      const rnd = seeded(`lot${l.join()}`);
      const near = Math.min(...homes.map((o, n) => Math.hypot(o[0] - l[0], o[1] - l[1]) + (n ? 0 : 0.6)));
      const heat = Math.max(0, 1 - near / 4.6) ** 1.1;
      const tone = (k: keyof typeof COOL) => mix(COOL[k], WARM[k], heat);
      g.globalAlpha = Math.min(1, rim * 4);
      fill(box(c, lot, 0.43, 0).roof, tone('lot'));
      if (taken.has(l.join())) continue;
      const kind = rnd();
      const low = open.has(l.join());
      // Phones get a calmer city: more open lots.
      if (!large && kind > 0.62) continue;
      if (low ? kind < 0.5 : kind < 0.2) {
        // A park: a few trees.
        for (let t = 0; t < 1 + rnd() * 3; t++) {
          const [x, y] = toScreen(c, lot, [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5]);
          const r = (3.6 + rnd() * 2) * unit;
          g.fillStyle = tone('right');
          g.fillRect(x - 0.6 * unit, y - 4 * unit, 1.2 * unit, 4 * unit);
          g.beginPath();
          g.arc(x, y - 4 * unit - r * 0.8, r, 0, 7);
          g.fillStyle = tone('left');
          g.fill();
          g.beginPath();
          g.arc(x - r * 0.25, y - 4 * unit - r * 1.05, r * 0.55, 0, 7);
          g.fillStyle = tone('roof');
          g.fill();
        }
        continue;
      }
      if (low && kind < 0.8) continue;
      const size = 0.24 + rnd() * 0.13;
      const high = (low ? 5 + rnd() * 4 : 9 + rnd() * 16 + heat * rnd() * 20) * unit;
      const b = box(c, lot, size, high);
      fill(b.left, tone('left'));
      fill(b.right, tone('right'));
      fill(b.roof, tone('roof'));
      // Windows, in rows; a few walls have none.
      const rows = Math.floor(high / (6.5 * unit));
      // All windows of a house are painted in one go; that is most of the work here.
      g.beginPath();
      if (rnd() > 0.15 && rim > 0.12)
        for (let r = 0; r < rows; r++)
          for (let k = 0; k < 3; k++)
            for (const wall of [b.left, b.right]) {
              if (rnd() < 0.25) continue;
              const v = (r + 0.32) / rows;
              outline(pane(wall, 0.14 + k * 0.27, 0.32 + k * 0.27, v, v + 0.4 / rows));
            }
      g.fillStyle = tone('glass');
      g.fill();
      // Something on the roof: a box for the lift, or a smaller floor.
      if (high > 12 * unit && rnd() > 0.45) {
        const t = box(c, lot, size * 0.42, 4 * unit, high);
        fill(t.left, tone('left'));
        fill(t.right, tone('right'));
        fill(t.roof, tone('roof'));
      }
    }
  }, [w, h, large, mid, lots, streets]);
  return <canvas ref={ref} className="net-layer city" style={{ width: w, height: h }} aria-hidden="true" />;
});

/** How tall the houses of the devices are. */
export const tall = (kind: 'me' | 'linked' | 'saved' | 'nearby', large: boolean) => ({ me: 74, linked: 54, saved: 40, nearby: 44 })[kind] * (large ? 1 : 0.46);

/** Written out, because the style sheet only keeps names it can find in the code. */
const KIND = { me: 'house-me', linked: 'house-linked', saved: 'house-saved', nearby: 'house-nearby' };

/**
 * The house of a device. One that is only nearby is still a drawing, with dashed edges; an offline one is grey. While
 * files move, its windows light up floor by floor: `part` is how much has arrived.
 */
export const House = memo(function House({ at, large, kind, picked = false, part, incoming = false, wait = 0 }: { at: Point; large: boolean; kind: 'me' | 'linked' | 'saved' | 'nearby'; picked?: boolean; part?: number; incoming?: boolean; wait?: number }) {
  const lot = LOT[large ? 'large' : 'small'];
  const high = tall(kind, large);
  const f = kind === 'me' ? 0.46 : 0.4;
  const b = box(at, lot, f, high);
  const floors = kind === 'me' ? 6 : kind === 'linked' ? 5 : 4;
  const rows = large ? floors : Math.min(3, floors);
  const cols = large ? 3 : 2;
  const base = box(at, lot, f + 0.06, large ? 4 : 2);
  const ledge = box(at, lot, f * 0.8, 0, high);
  const lift = box(at, lot, f * 0.34, large ? 8 : 4, high);
  const gap = 0.12;
  const each = (1 - gap * (cols + 1)) / cols;
  return (
    <g className={`house ${KIND[kind]} ${picked ? 'house-on' : ''} ${incoming ? 'house-in' : ''}`} style={{ transformOrigin: `${at[0]}px ${at[1]}px`, animationDelay: `${wait}ms` }}>
      <path d={shape(base.left)} className="house-left" />
      <path d={shape(base.right)} className="house-right" />
      <path d={shape(base.roof)} className="house-roof" />
      <path d={shape(b.left)} className="house-left" />
      <path d={shape(b.right)} className="house-right" />
      <path d={shape(b.roof)} className="house-roof" />
      <path d={shape(ledge.roof)} className="house-ledge" />
      <path d={shape(lift.left)} className="house-left" />
      <path d={shape(lift.right)} className="house-right" />
      <path d={shape(lift.roof)} className="house-roof" />
      {Array.from({ length: rows }, (_, r) => {
        const lit = part === undefined ? r % 2 === 0 : (r + 0.5) / rows < part;
        const v = (r + 0.3) / rows;
        return (
          <g key={r} className={`house-floor ${lit ? 'house-lit' : ''}`}>
            {Array.from({ length: cols }, (_, k) => {
              const u = gap + k * (each + gap);
              // The door is in the middle of the ground floor.
              const door = r === 0 && k === 1 && large;
              return (
                <g key={k}>
                  <path d={shape(pane(b.left, u, u + each, door ? 0.015 : v, v + 0.46 / rows))} />
                  <path d={shape(pane(b.right, u, u + each, v, v + 0.46 / rows))} />
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
});
