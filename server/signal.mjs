// Your own connection server for DropKiwi, instead of the free public PeerJS cloud.
// It only introduces devices to each other (a few kilobytes per connection); file data goes device to device.
//   cd server && bun install && PORT=9000 bun signal.mjs      (or node signal.mjs)
// Then in DropKiwi > Settings > Network on every device: host = your server, port, path "/", key "peerjs".
// Put it behind HTTPS (Caddy, nginx, Cloudflare) and turn "Secure" on: browsers need wss:// from https pages.
//
// Sizing: each online device holds one WebSocket (about 30-50 KB of memory). MAX_DEVICES (default 50 000) is how many
// may be online at once; past it, new devices are refused until others leave. Raise it with the machine's memory.
import { PeerServer } from 'peer';

const port = Number(process.env.PORT || 9000);
PeerServer({
  port,
  path: '/',
  allow_discovery: false,
  proxied: process.env.PROXIED === '1',
  // PeerJS allows 5 000 by default, a ceiling a busy service reaches quickly.
  concurrent_limit: Number(process.env.MAX_DEVICES || 50_000),
  // Devices send a sign of life every 15 s (5 s in older versions): 60 s without one means the device is gone.
  alive_timeout: 60_000,
});
console.log(`DropKiwi signalling server on :${port}`);
