// POST /api/nearby on Vercel: the same service as netlify/functions/nearby.mjs, with the same rules
// (netlify/nearby-core.mjs). A room (everyone behind one internet address) is one entry in Vercel's Runtime Cache, which
// every project has and which needs no setup. Writing is what the free plan limits, so a device that only checks in again
// is written at most every 40 seconds.
import { getCache, ipAddress } from '@vercel/functions';
import { CORS, handle, roomOf } from '../netlify/nearby-core.mjs';

const TTL = 90_000;
const REFRESH = 40_000;
/** This instance's own memory, for when the cache is not available. */
const known = new Map();

async function load(room) {
  try {
    return (await getCache({ namespace: 'nearby' }).get(room)) ?? {};
  } catch {
    return known.get(room) ?? {};
  }
}

async function save(room, entries) {
  known.set(room, entries);
  if (known.size > 500) known.delete(known.keys().next().value);
  try {
    await getCache({ namespace: 'nearby' }).set(room, entries, { ttl: TTL / 1000 });
  } catch {
    /* as above */
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'bad json' }, { status: 400, headers: CORS });
  }
  const room = roomOf(ipAddress(req) ?? '', process.env.NEARBY_SALT || 'hopdrop-nearby');
  const entries = await load(room);
  let changed = false;
  const store = {
    list: async (p) => Object.keys(entries).filter((k) => k.startsWith(p)),
    get: async (k) => entries[k] ?? null,
    set: async (k, v) => {
      const old = entries[k];
      if (old && v.at - old.at < REFRESH && old.name === v.name && old.platform === v.platform) return;
      entries[k] = v;
      changed = true;
    },
    delete: async (k) => {
      changed ||= k in entries;
      delete entries[k];
    },
  };
  const result = await handle(store, room, body, Date.now(), TTL);
  if (changed) await save(room, entries);
  return Response.json(result, { status: result.error ? 400 : 200, headers: { ...CORS, 'cache-control': 'no-store' } });
}
