/**
 * The shapes of the city (City.tsx, DeviceMap.tsx): a grid of lots seen from above at an angle, with streets between
 * them. Everything comes from the devices' codes, so the same devices always give the same picture.
 */
export type Point = [number, number];
/** A place on the grid. Whole numbers are the middles of lots, the halves between them are streets. */
export type Lot = [number, number];

/** Half the width and half the height of a lot on the screen. */
export const LOT = { large: [42, 21], small: [23, 11.5] } as const;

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

/** Where a place on the grid is on the screen. `mid` is the lot of this device. */
export const toScreen = (mid: Point, [a, b]: readonly [number, number], [i, j]: Lot): Point => [mid[0] + (i - j) * a, mid[1] + (i + j) * b];

/** The lot nearest to a point on the screen. */
export function toLot(mid: Point, [a, b]: readonly [number, number], p: Point): Lot {
  const [x, y] = [(p[0] - mid[0]) / a, (p[1] - mid[1]) / b];
  return [Math.round((x + y) / 2), Math.round((y - x) / 2)];
}

/** The way from this device to a lot: out of the house, along the streets, into the other house. */
export function route([i, j]: Lot): Lot[] {
  const si = Math.sign(i) || 1;
  const sj = Math.sign(j) || 1;
  return [[0, 0], [0, sj / 2], [i - si / 2, sj / 2], [i - si / 2, j], [i, j]];
}

/** Rounds the corners of a way and puts points on it at even distances, so that everything on it moves evenly. */
export function smooth(points: Point[], steps = 70): Point[] {
  let p = points.filter((q, i) => !i || Math.hypot(q[0] - (points[i - 1] as Point)[0], q[1] - (points[i - 1] as Point)[1]) > 0.5);
  for (let round = 0; round < 3; round++)
    p = p.flatMap((q, i): Point[] => {
      const n = p[i + 1];
      if (!n) return [q];
      const l = Math.hypot(n[0] - q[0], n[1] - q[1]);
      const cut = Math.min(0.25, 7 / Math.max(l, 1));
      const at = (t: number): Point => [q[0] + (n[0] - q[0]) * t, q[1] + (n[1] - q[1]) * t];
      return i === 0 ? [q, at(1 - cut)] : [at(cut), at(i === p.length - 2 ? 1 : 1 - cut)];
    });
  const far = [0];
  for (let i = 1; i < p.length; i++) far.push((far[i - 1] as number) + Math.hypot((p[i] as Point)[0] - (p[i - 1] as Point)[0], (p[i] as Point)[1] - (p[i - 1] as Point)[1]));
  const all = far[far.length - 1] as number;
  let at = 0;
  return Array.from({ length: steps + 1 }, (_, k) => {
    const want = (all * k) / steps;
    while (at < p.length - 2 && (far[at + 1] as number) < want) at++;
    const [a, b] = [p[at] as Point, p[at + 1] as Point];
    const t = Math.min(1, (want - (far[at] as number)) / Math.max(0.01, (far[at + 1] as number) - (far[at] as number)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
}

/** The faces of a house on the ground point `c`: its two walls and its roof, as corners. `f`: how much of the lot it covers. */
export function box(c: Point, [a, b]: readonly [number, number], f: number, high: number, up = 0) {
  const [x, y] = [c[0], c[1] - up];
  const [w, d] = [2 * a * f, 2 * b * f];
  const front: Point = [x, y + d];
  const back: Point = [x, y - d];
  const left: Point = [x - w, y];
  const right: Point = [x + w, y];
  const lift = (p: Point): Point => [p[0], p[1] - high];
  return {
    left: [left, front, lift(front), lift(left)] as Point[],
    right: [front, right, lift(right), lift(front)] as Point[],
    roof: [lift(left), lift(front), lift(right), lift(back)] as Point[],
  };
}

/** A part of a wall: from u0 to u1 across and from v0 to v1 up, each 0..1. */
export function pane(wall: Point[], u0: number, u1: number, v0: number, v1: number): Point[] {
  const [a, b, , d] = wall as [Point, Point, Point, Point];
  const at = (u: number, v: number): Point => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v];
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}

export const shape = (p: Point[]) => `M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}Z`;
export const way = (p: Point[]) => `M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}`;
