// Self-hosted nearby discovery (the same rules as the Netlify Function), in memory.
//   node server/nearby.mjs            then set "Nearby service" in DropKiwi settings to http(s)://your-host:8788/api/nearby
// Behind a proxy, set PROXIED=1 so the X-Forwarded-For address is used.
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORS, handle, memoryStore, roomOf } from '../netlify/nearby-core.mjs';

const TTL = 60_000;
const JSON_HEADERS = { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' };

export function startNearby(port = Number(process.env.NEARBY_PORT || 8788)) {
  const store = memoryStore();
  // Rooms of devices that closed without saying so: forgotten once nobody in them checked in for a while.
  const sweep = setInterval(() => store.sweep(Date.now(), TTL), 60_000);
  sweep.unref();
  const salt = process.env.NEARBY_SALT || 'hopdrop-nearby';
  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end();
    if (req.method !== 'POST' || !req.url?.startsWith('/api/nearby')) return res.writeHead(404, CORS).end();
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4096) return res.writeHead(413, CORS).end();
      chunks.push(chunk);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return res.writeHead(400, CORS).end();
    }
    const ip = (process.env.PROXIED === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0]) || req.socket.remoteAddress;
    const result = await handle(store, roomOf(ip, salt), body, Date.now(), TTL);
    res.writeHead(result.error ? 400 : 200, JSON_HEADERS).end(JSON.stringify(result));
  });
  // Devices call every 12 s: keep their connections open between calls instead of a new one each time.
  server.keepAliveTimeout = 30_000;
  server.headersTimeout = 35_000;
  server.requestTimeout = 10_000;
  server.on('close', () => clearInterval(sweep));
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

// Started directly (node server/nearby.mjs), not imported by a test.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.NEARBY_PORT || 8788);
  void startNearby(port).then(() => console.log(`DropKiwi nearby service on :${port}/api/nearby`));
}
