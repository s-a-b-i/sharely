// Self-hosted nearby discovery (the same rules as the Netlify Function), in memory.
//   node server/nearby.mjs            then set "Nearby service" in DropKiwi settings to http(s)://your-host:8788/api/nearby
// Behind a proxy, set PROXIED=1 so the X-Forwarded-For address is used.
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORS, handle, memoryStore, roomOf } from '../netlify/nearby-core.mjs';

export function startNearby(port = Number(process.env.NEARBY_PORT || 8788)) {
  const store = memoryStore();
  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end();
    if (req.method !== 'POST' || !req.url?.startsWith('/api/nearby')) return res.writeHead(404, CORS).end();
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) return res.writeHead(413, CORS).end();
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return res.writeHead(400, CORS).end();
    }
    const ip = (process.env.PROXIED === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0]) || req.socket.remoteAddress;
    const result = await handle(store, roomOf(ip), body);
    res.writeHead(result.error ? 400 : 200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify(result));
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

// Started directly (node server/nearby.mjs), not imported by a test.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.NEARBY_PORT || 8788);
  void startNearby(port).then(() => console.log(`DropKiwi nearby service on :${port}/api/nearby`));
}
