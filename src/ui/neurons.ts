/**
 * The shapes of the neuron network (DeviceMap.tsx): where the cells lie and how their branches grow. Everything comes
 * from the devices' codes, so the same devices always give the same picture.
 */
export type Point = [number, number];

/** A small random generator with a seed. */
export function seeded(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Points along a nerve from a to b that bends a little one way and then the other. */
export function nerve(a: Point, b: Point, bend: number, steps = 40): Point[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const c1: Point = [a[0] + dx * 0.35 - dy * bend, a[1] + dy * 0.35 + dx * bend];
  const c2: Point = [a[0] + dx * 0.7 + dy * bend * 0.8, a[1] + dy * 0.7 - dx * bend * 0.8];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    return [k[0] * a[0] + k[1] * c1[0] + k[2] * c2[0] + k[3] * b[0], k[0] * a[1] + k[1] * c1[1] + k[2] * c2[1] + k[3] * b[1]];
  });
}

/** A nerve as a filled shape: thick where it leaves a cell, thin in between. `width` gives the half width at 0..1. */
export function thick(points: Point[], width: (t: number) => number) {
  const left: string[] = [];
  const right: string[] = [];
  points.forEach((p, i) => {
    const q = points[Math.min(i + 1, points.length - 1)] as Point;
    const o = points[Math.max(i - 1, 0)] as Point;
    const [dx, dy] = [q[0] - o[0], q[1] - o[1]];
    const l = Math.hypot(dx, dy) || 1;
    const w = width(i / (points.length - 1));
    left.push(`${(p[0] - (dy / l) * w).toFixed(1)} ${(p[1] + (dx / l) * w).toFixed(1)}`);
    right.unshift(`${(p[0] + (dy / l) * w).toFixed(1)} ${(p[1] - (dx / l) * w).toFixed(1)}`);
  });
  return `M${left.join('L')}L${right.join('L')}Z`;
}

/** Short branches all around a cell, some of them forked. */
export function branches(c: Point, inside: number, length: number, count: number, rnd: () => number, base: number) {
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = ((i + (rnd() - 0.5) * 0.7) / count) * Math.PI * 2;
    const r = inside + length * (0.55 + rnd() * 0.45);
    const start: Point = [c[0] + Math.cos(a) * inside * 0.7, c[1] + Math.sin(a) * inside * 0.7];
    const end: Point = [c[0] + Math.cos(a + (rnd() - 0.5) * 0.5) * r, c[1] + Math.sin(a + (rnd() - 0.5) * 0.5) * r];
    const line = nerve(start, end, (rnd() - 0.5) * 0.5, 12);
    d += thick(line, (t) => base * (1 - t) ** 1.4 + 0.5);
    if (rnd() > 0.35) {
      const from = line[7] as Point;
      const side = a + (rnd() > 0.5 ? 0.75 : -0.75);
      d += thick(nerve(from, [from[0] + Math.cos(side) * length * 0.42, from[1] + Math.sin(side) * length * 0.42], 0.15, 8), (t) => base * 0.38 * (1 - t) + 0.45);
    }
  }
  return d;
}

/** The fine tissue behind it all: tiny cells, each joined to its nearest neighbours. */
export function tissue(w: number, h: number, count: number, rnd: () => number) {
  // One cell somewhere in each field of a grid, so that it is irregular but nowhere empty.
  const across = Math.max(1, Math.round(Math.sqrt((count * w) / h)));
  const down = Math.max(1, Math.round(count / across));
  const cells: Point[] = Array.from({ length: across * down }, (_, i) => [(((i % across) + 0.12 + rnd() * 0.76) * w) / across, ((Math.floor(i / across) + 0.12 + rnd() * 0.76) * h) / down]);
  const links = cells.flatMap((p, i) =>
    cells
      .map((q, j) => [j, Math.hypot(p[0] - q[0], p[1] - q[1])] as const)
      .sort((x, y) => x[1] - y[1])
      .slice(1, 4)
      .filter(([j]) => j > i)
      .map(([j]) => nerve(p, cells[j] as Point, (rnd() - 0.5) * 0.5, 14)),
  );
  return { cells, links };
}
