/**
 * Where devices are, for the map. Off until somebody turns it on, and only told to devices that are connected on both
 * sides: it goes from device to device like the files do, never to a server.
 */
export interface Place {
  lat: number;
  lon: number;
}

/** A place from outside, checked and rounded to about ten metres. */
export function placeOf(v: unknown): Place | undefined {
  const { lat, lon } = (v ?? {}) as Partial<Place>;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return undefined;
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
}

/** How far b is from a, and in which direction (degrees, 0 is north, 90 is east). */
export function way(a: Place, b: Place): { km: number; deg: number } {
  const r = Math.PI / 180;
  const [p, q, d] = [a.lat * r, b.lat * r, (b.lon - a.lon) * r];
  const h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(d / 2) ** 2;
  const deg = Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / r;
  return { km: 12742 * Math.asin(Math.min(1, Math.sqrt(h))), deg: (deg + 360) % 360 };
}

/** Closer than this, a position says nothing about the direction: phones and laptops are often off by that much. */
export const HERE = 0.15;

export const farText = (km: number) =>
  km < HERE ? 'Within 150 m' : km < 0.95 ? `${Math.round(km * 20) * 50} m away` : km < 10 ? `${km.toFixed(1)} km away` : `${Math.round(km)} km away`;
