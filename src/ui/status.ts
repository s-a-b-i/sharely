import { timeAgo } from '../core/format';
import { farText, way } from '../core/place';
import type { Device, Me } from '../core/types';

/** A page in the background counts as "still there" this long; after that it is simply offline. */
const AWAY_FOR = 12 * 3600_000;

/** Its page is in the background on a phone: the phone has paused it, and it comes back when somebody looks at it. */
export const isAway = (d: Device) => !d.online && !d.blocked && !!d.awayAt && Date.now() - d.awayAt < AWAY_FOR;

export type DeviceState = 'connected' | 'asked' | 'blocked' | 'away' | 'offline';

/**
 * What is going on with a saved device, in words: `short` for the map, `long` for lists. The same states and words as in
 * the Android app (core/Model.kt).
 */
export function stateOf(d: Device, me?: Me): { state: DeviceState; short: string; long: string } {
  if (d.online && d.pairedBack) {
    const far = me?.place && d.place ? farText(way(me.place, d.place).km) : '';
    return { state: 'connected', short: far || 'Connected', long: far ? `Connected, ${far.replace('Within', 'within')}` : 'Connected' };
  }
  const asked = d.askedAt ? `, asked ${timeAgo(d.askedAt)}` : '';
  if (d.online) return { state: 'asked', short: 'Waiting for approval', long: `Waiting for approval${asked}` };
  if (d.blocked) return { state: 'blocked', short: 'Network blocked', long: 'Online, but the two networks block a direct connection' };
  if (isAway(d)) return { state: 'away', short: 'In the background', long: 'In the background. It gets files when it is opened again' };
  if (!d.met) return { state: 'offline', short: 'Offline, not approved', long: `Offline, not approved yet${asked}` };
  return { state: 'offline', short: 'Offline', long: d.lastSeen ? `Offline, seen ${timeAgo(d.lastSeen)}` : 'Offline' };
}
