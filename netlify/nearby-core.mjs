// Nearby discovery: devices behind the same public internet address (the same Wi-Fi, home or office network)
// see each other without typing codes. Shared by the Netlify and Vercel functions, the self-hosted server and the tests.
//
// Each device checks in every ~12 s (~36 s in the background) with { code, name, platform, id }. The room is a hash of the
// public address (IPv4 as is, IPv6 by its /64 network prefix), so the raw address is never stored. Entries expire
// after TTL. Finding a device only offers a "Connect": the other device still has to accept, as with a typed code.
import { createHash } from 'node:crypto';

export const TTL = 45_000;
export const MAX_ROOM = 40;
const CODE = /^[2-9A-HJKMNP-TV-Z]{8}$/; // same alphabet as src/core/codes.ts (no 0, 1, I, L, O, U)
const ID = /^[A-Za-z0-9_-]{16,64}$/; // the lasting device id (src/core/identity.ts); stays when the code changes

/** Network part of an address: IPv4 as is, IPv6 reduced to its /64 prefix (devices on one LAN share it). */
export function networkOf(ip) {
  const a = String(ip || '').trim().replace(/^::ffff:/i, '');
  if (!a.includes(':')) return a;
  const [head, tail = ''] = a.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return full.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

export function roomOf(ip, salt = 'hopdrop-nearby') {
  return createHash('sha256').update(`${salt}|${networkOf(ip)}`).digest('hex').slice(0, 24);
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

/** A device that only checks in again is written at most this often: writes are what a store charges for. */
export const REFRESH = 25_000;
/** At most this many devices are kept per room (a campus behind one address), the most recent ones. */
export const MAX_STORED = 200;

/**
 * One check-in against a whole room, kept as one object `{ [code]: { code, name, platform, id, at } }`: a store reads
 * one value per check-in instead of one per device, and writes only when something changed or the entry is getting
 * old. Changes `entries` in place.
 * body: { code, name, platform, id? } to check in, or { code, leave: true } to leave.
 * Returns { result: { devices: [{ code, name, platform, id? }] } (everyone else in the room) or { error }, changed }.
 * The id is only a hint for the apps (a saved device that changed its code): they never trust it without a proof
 * or a yes from the user.
 */
export function checkIn(entries, body, now = Date.now(), ttl = TTL, refresh = REFRESH) {
  const code = String(body?.code ?? '').toUpperCase();
  if (!CODE.test(code)) return { result: { error: 'bad code' }, changed: false };
  let changed = false;
  for (const [k, d] of Object.entries(entries)) {
    if (!d || typeof d.at !== 'number' || now - d.at > ttl) {
      delete entries[k];
      changed = true;
    }
  }
  if (body.leave) {
    if (code in entries) {
      delete entries[code];
      changed = true;
    }
    return { result: { devices: [] }, changed };
  }
  const me = { code, name: clean(body.name, 60) || 'Device', platform: clean(body.platform, 60), at: now };
  if (typeof body.id === 'string' && ID.test(body.id)) me.id = body.id;
  const old = entries[code];
  if (!old || now - old.at >= refresh || old.name !== me.name || old.platform !== me.platform || old.id !== me.id) {
    entries[code] = me;
    changed = true;
  }
  // The same device under its previous code (it just changed code): only the new one stays listed.
  if (me.id)
    for (const [k, d] of Object.entries(entries))
      if (k !== code && d.id === me.id) {
        delete entries[k];
        changed = true;
      }
  const others = Object.values(entries)
    .filter((d) => d.code !== code)
    .sort((a, b) => b.at - a.at);
  for (const d of others.slice(MAX_STORED - 1)) {
    delete entries[d.code];
    changed = true;
  }
  return { result: { devices: others.slice(0, MAX_ROOM).map((d) => (d.id ? { code: d.code, name: d.name, platform: d.platform, id: d.id } : { code: d.code, name: d.name, platform: d.platform })) }, changed };
}

/**
 * store: { load(room) -> entries | null, save(room, entries) } (see memoryStore).
 * Returns { devices } or { error }, as checkIn.
 */
export async function handle(store, room, body, now = Date.now(), ttl = TTL, refresh = REFRESH) {
  const entries = (await store.load(room)) ?? {};
  const { result, changed } = checkIn(entries, body, now, ttl, refresh);
  if (changed) await store.save(room, entries);
  return result;
}

/** In-memory rooms (self-hosted server and tests). `sweep(now, ttl)` forgets rooms nobody checked in to lately. */
export function memoryStore() {
  const rooms = new Map();
  return {
    load: async (room) => rooms.get(room) ?? null,
    save: async (room, entries) => void (Object.keys(entries).length ? rooms.set(room, entries) : rooms.delete(room)),
    sweep(now = Date.now(), ttl = TTL) {
      for (const [room, entries] of rooms) if (Object.values(entries).every((d) => now - d.at > ttl)) rooms.delete(room);
    },
    get size() {
      return rooms.size;
    },
  };
}

/** Netlify: the blob store of the rooms, and the day (UTC) a room is filed under, so old days can be deleted unread. */
export const ROOMS_STORE = 'nearby-rooms';
export const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};
