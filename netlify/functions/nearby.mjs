// POST /api/nearby: nearby discovery for the website, the extension and the apps (see netlify/nearby-core.mjs).
// State lives in Netlify Blobs, so every function instance sees the same rooms.
import { getStore } from '@netlify/blobs';
import { CORS, handle, roomOf } from '../nearby-core.mjs';

export default async (req, context) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: CORS });
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'bad json' }, { status: 400, headers: CORS });
  }
  const blobs = getStore({ name: 'hopdrop-nearby', consistency: 'strong' });
  const store = {
    set: (k, v) => blobs.setJSON(k, v),
    get: (k) => blobs.get(k, { type: 'json' }),
    list: async (p) => (await blobs.list({ prefix: p })).blobs.map((b) => b.key),
    delete: (k) => blobs.delete(k),
  };
  const result = await handle(store, roomOf(context.ip, process.env.NEARBY_SALT || 'hopdrop-nearby'), body);
  return Response.json(result, { status: result.error ? 400 : 200, headers: { ...CORS, 'cache-control': 'no-store' } });
};

export const config = { path: '/api/nearby' };
