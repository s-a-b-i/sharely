// POST /api/nearby: nearby discovery for the website, the extension and the apps (see netlify/nearby-core.mjs).
// State lives in Netlify Blobs, so every function instance sees the same rooms. A room is one blob: a check-in is one
// read, and a write only when something changed (about every 25 s per device). Two devices writing the same room at
// once are both kept: a write only lands if nobody wrote since the read, otherwise it reads again.
// Rooms are filed under the day (UTC), so nearby-sweep.mjs can delete the old ones without reading them.
import { getStore } from '@netlify/blobs';
import { checkIn, CORS, dayOf, ROOMS_STORE, roomOf } from '../nearby-core.mjs';

/** Longer than the 45 s default: a room is written at most every 25 s, and background devices check in every 36 s. */
const TTL = 60_000;

/** One check-in against a blob store (getWithMetadata and setJSON with ETags, as Netlify Blobs). */
export async function checkInRoom(blobs, room, body, now = Date.now()) {
  const key = `${dayOf(now)}/${room}`;
  let result = { devices: [] };
  for (let tries = 0; tries < 4; tries++) {
    const got = await blobs.getWithMetadata(key, { type: 'json' });
    const entries = got?.data && typeof got.data === 'object' ? got.data : {};
    const step = checkIn(entries, body, now, TTL);
    result = step.result;
    if (result.error || !step.changed) break;
    const wrote = await blobs.setJSON(key, entries, got?.etag ? { onlyIfMatch: got.etag } : { onlyIfNew: true });
    if (wrote.modified) break;
  }
  return result;
}

export default async (req, context) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: CORS });
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'bad json' }, { status: 400, headers: CORS });
  }
  const now = Date.now();
  const room = roomOf(context.ip, process.env.NEARBY_SALT || 'hopdrop-nearby');
  const result = await checkInRoom(getStore({ name: ROOMS_STORE, consistency: 'strong' }), room, body, now);
  return Response.json(result, { status: result.error ? 400 : 200, headers: { ...CORS, 'cache-control': 'no-store' } });
};

export const config = { path: '/api/nearby' };
