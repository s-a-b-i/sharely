// Your own connection server for Sharely, instead of the free public PeerJS cloud.
// It only introduces devices to each other (a few kilobytes per connection); file data goes device to device.
//   cd server && npm install && PORT=9000 npm start
// Then in Sharely > Settings > Network on every device: host = your server, port, path "/", key "peerjs".
// Put it behind HTTPS (Caddy, nginx, Cloudflare) and turn "Secure" on: browsers need wss:// from https pages.
import { PeerServer } from 'peer';

const port = Number(process.env.PORT || 9000);
PeerServer({ port, path: '/', allow_discovery: false, proxied: process.env.PROXIED === '1' });
console.log(`Sharely signalling server on :${port}`);
