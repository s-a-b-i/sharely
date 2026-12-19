// Nearby discovery: devices behind the same public internet address (the same Wi-Fi, home or office network)
// see each other without typing codes. Shared by the Netlify Function, the self-hosted server and the tests.
//
// Each device checks in every ~12 s with { code, name, platform }. The room is a hash of the public address
// (IPv4 as is, IPv6 by its /64 network prefix), so the raw address is never stored. Entries expire after TTL.
// Finding a device only offers a "Connect": the other device still has to accept, as with a typed code.
import { createHash } from 'node:crypto';

export const TTL = 45_000;
export const MAX_ROOM = 40;
const CODE = /^[2-9A-HJKMNP-TV-Z]{8}$/; // same alphabet as src/core/codes.ts (no 0, 1, I, L, O, U)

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

/**
 * store: { set(key, value), get(key) -> value | null, list(prefix) -> keys[], delete(key) }
 * body: { code, name, platform } to check in, or { code, leave: true } to leave.
 * Returns { devices: [{ code, name, platform }] } (everyone else in the room) or { error }.
 */
export async function handle(store, room, body, now = Date.now(), ttl = TTL) {
  const code = String(body?.code ?? '').toUpperCase();
  if (!CODE.test(code)) return { error: 'bad code' };
  const key = `${room}/${code}`;
  if (body.leave) {
    await store.delete(key);
    return { devices: [] };
  }
  const me = { code, name: clean(body.name, 60) || 'Device', platform: clean(body.platform, 60), at: now };
  const keys = (await store.list(`${room}/`)).filter((k) => k !== key);
  const devices = [];
  for (const k of keys) {
    const d = await store.get(k);
    if (!d || now - d.at > ttl) {
      await store.delete(k);
      continue;
    }
    if (devices.length < MAX_ROOM) devices.push({ code: d.code, name: d.name, platform: d.platform });
  }
  await store.set(key, me);
  return { devices };
}

/** In-memory store (self-hosted server and tests). */
export function memoryStore() {
  const m = new Map();
  return {
    set: async (k, v) => void m.set(k, v),
    get: async (k) => m.get(k) ?? null,
    list: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
    delete: async (k) => void m.delete(k),
  };
}

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};
