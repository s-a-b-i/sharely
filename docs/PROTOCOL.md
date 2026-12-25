# DropKiwi protocol (version 1)

This is everything a new DropKiwi client (an Android or iOS app, a desktop app, a CLI) needs to find, pair with and transfer files to and from the existing clients: the website, the browser extension, and each other. The reference implementation is `src/core/engine.ts` and `src/core/protocol.ts`; where this document and the code disagree, the code wins and this document has a bug.

Three layers:

1. **Nearby discovery** (optional): an HTTPS endpoint that lists devices on the same network.
2. **Signalling**: a PeerJS server introduces two devices so they can open a WebRTC connection.
3. **DropKiwi messages** on a WebRTC data channel: pairing hello, offers, file bytes, acknowledgements, resume.

## Device identity

- Every device has an 8-character **code** from the alphabet `23456789ABCDEFGHJKMNPQRSTVWXYZ` (no 0, 1, I, L, O, U), generated with a cryptographic random source and stored permanently. It is shown as `XXXX-XXXX`.
- When reading a typed code, accept lower case, spaces and dashes, map `O` to `0` and `I`/`L` to `1`, then reject anything that is not 8 alphabet characters. An invite link carries the code as `#c=CODE` (`https://<site>/#c=K7QM2XPA`).
- The **peer id** on the signalling server is `hopdrop-v1-` followed by the code in lower case: `hopdrop-v1-k7qm2xpa`.
- Each device also has a display **name** (for example `Ali's iPhone`) and a **platform** string (for example `DropKiwi app on Android`, `Chrome on Windows`). Both are at most 60 characters.
- The code stays until it is invalid. It changes only when the user makes a new one, or when the signalling server refuses it for more than 2 minutes (another device runs with the same stored identity, for example a copied browser profile or an app backup restored on a second phone). In that case the device also makes a new device id (below) and tells its user.
- Every device has a lasting **device id**: 16 random bytes in base64url without padding (22 characters), stored permanently. It stays when the code changes. Accept ids matching `^[A-Za-z0-9_-]{16,64}$`.
- The **token** sent to the signalling server is random, stored permanently and the same on every connect. The server then gives the code back at once after a restart; with a new token each time it refuses the code (`ID-TAKEN`) until the old connection times out.

### Following a new code

An id alone proves nothing: anyone can send one. So every two saved devices swap a secret key once, and a device proves it is the same one with it.

- **Key**: 32 random bytes, base64url without padding (43 characters). A device makes one key per saved device and sends it once over the encrypted data channel: `{ "t": "key", "k": "<key>" }`. The receiver stores it with that saved device (as the key that checks it).
- **Proof**: `base64url(HMAC-SHA256(key, "dk1|<sender code>|<receiver code>"))` without padding, made with the key the sender gave the receiver. Example: key = bytes 0..31 (`AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8`), sender `K7QM2XPA`, receiver `N3JW8BJ8` gives `k3r4b1Pm2ZbjLPWLwAVUZFrncEmR0JiHfhHcmCkRTHc`.
- A hello from a code you have not saved, with a proof that one of your saved devices' keys checks, is that saved device under a new code: move its entry (your name for it, its keys, waiting transfers) to the new code and tell the user. A proof that no key checks changes nothing.
- A device with a new code calls its saved devices as usual, so they follow as soon as each is reached.
- Nearby discovery also carries the id. A saved device that is offline but appears nearby with its id under another code is offered to the user at that code ("Did Office PC change its code?"). After a yes, a device that holds a key from it still has to prove itself before anything is sent there; without a key the user's yes moves it.

## 1. Nearby discovery

`POST https://<hopdrop website>/api/nearby`, JSON body:

```json
{ "code": "K7QM2XPA", "name": "Ali's iPhone", "platform": "DropKiwi app on iOS", "id": "Q2xv-c2VkIGlkIGhlcmU" }
```

Response (`id` only for devices that sent one; a hint, never trusted on its own):

```json
{ "devices": [{ "code": "N3JW8BJ8", "name": "Office PC", "platform": "Chrome on Windows", "id": "T2ZmaWNlIFBDIGlkIDE" }] }
```

- The server groups devices by public address (IPv4 as is, IPv6 by its /64 prefix), so it returns the other devices on the same network. It stores a salted hash of the address, never the address itself.
- Check in every 12 seconds while the app is on screen and connected to the signalling server, and every 36 seconds while it is in the background. An entry expires 45 seconds after its last check-in (60 seconds on the DropKiwi website's service, which writes a device again at most every 25 seconds).
- When the app closes, or the user turns discovery off, send `{ "code": "...", "leave": true }`.
- Leave out devices that are already saved. Show the others as "nearby" with a Connect action. Connect is the same as adding the device by code (section 3): the other side still has to accept.
- A check-in with an id removes older entries with the same id under another code (the device changed its code).
- The service is optional. Without it, pairing by code or QR code works exactly the same. Self-hosted version: `server/nearby.mjs`; the rules: `netlify/nearby-core.mjs`.

## 2. Signalling (PeerJS)

Clients use a [PeerJS](https://peerjs.com) server. By default this is the public cloud server `0.peerjs.com:443`, path `/`, key `peerjs`, over TLS. Users can set another one in Settings; all of their devices must use the same server. In JavaScript, use the `peerjs` package. In a native app, either embed a WebView running the engine (see "Native apps" below), or speak the PeerJS server protocol directly:

- **WebSocket:** `wss://<host>:<port><path>peerjs?key=<key>&id=<peer id>&token=<random>&version=1.5.5`. The server answers `{"type":"OPEN"}`, or `{"type":"ID-TAKEN"}` if the id is in use (wait and retry: it is usually your own previous connection timing out).
- **Keep-alive:** send `{"type":"HEARTBEAT"}` every 15 s (the server drops a device after 60 s without one).
- **Saved devices that do not answer:** call them again less and less often (after about 30 s, 1, 2 and 4 minutes, then every 5 minutes), and at once when the app comes back to the screen or reconnects. A device that comes online calls all its saved devices itself, so nobody waits for the slower round.
- **Messages:** `{ "type": "OFFER" | "ANSWER" | "CANDIDATE" | "LEAVE", "dst": "<peer id>", "payload": { ... } }`. Messages from the server carry `src` instead of `dst`.
- **The device that connects** creates the RTCPeerConnection and one data channel, then sends `OFFER` with payload `{ "sdp": { "type": "offer", "sdp": "..." }, "type": "data", "connectionId": "dc_<random>", "label": "dc_<random>", "reliable": true, "serialization": "raw", "metadata": { "v": 1 } }`. ICE candidates go as `CANDIDATE` with `{ "candidate": RTCIceCandidateInit, "type": "data", "connectionId": "..." }`.
- **The device that answers** sends `ANSWER` with `{ "sdp": { "type": "answer", ... }, "type": "data", "connectionId": "..." }` and its own candidates.
- **ICE servers:** `stun:stun.l.google.com:19302`, `stun:stun.cloudflare.com:3478`, `stun:global.stun.twilio.com:3478`, plus any TURN servers the user configured.
- **Duplicate connections:** if both devices connect to each other at the same time, both keep the connection started by the device whose code sorts first, and close the other one. A second connection from the same side, or one that opens more than 10 seconds after the first, replaces the first: the old one is dead (a phone that slept or lost its network).

## 3. DropKiwi messages

The data channel is reliable and ordered. **Text frames** are JSON control messages. **Binary frames** are file bytes. Each JSON message has a type field `t`.

### Pairing

Right after the channel opens, both sides send:

```json
{ "t": "hello", "v": 1, "name": "Ali's iPhone", "platform": "DropKiwi app on iOS", "paired": true, "app": "1.0.0", "id": "Q2xv-c2VkIGlkIGhlcmU", "knows": true, "proof": "..." }
```

`id`, `knows` (the sender holds a key from the receiver) and `proof` are described under "Following a new code". A device that receives a hello with an `id` and `knows: false` from a device it has saved sends it a key. Older devices leave the three out and ignore `key` messages.

An optional `site` (`"https://dropkiwi.example"`) is the address of the website, sent by devices that know it. A device without an address takes it from a saved device, for its QR code and nearby discovery.

A QR code holds the invite link `https://<site>/#c=CODE` (or `hopdrop:#c=CODE` when the device does not know the website's address). Scanning it is the same as typing the code: the other device still has to accept. Versions up to 1.8 added a one-time `k=KEY` that skipped the question; ignore it.

`paired` says whether the sender has the receiver saved. A device that receives a hello from an unsaved device with `paired: true` shows "<name> wants to connect" with Accept and Decline. Adding a device saves it, connects (or reuses the open connection), and sends a new hello with `paired: true`. Declining a request and removing a device both send `{ "t": "bye" }`; the device that receives it forgets the sender, and tells its user when a request was declined.

`{ "t": "place", "lat", "lon" }` says where the sender is, rounded to four decimals, for the distances on the map. It is optional, off by default, and only sent to a device that is saved on both sides; without `lat` and `lon` it takes the place back.

Files from saved devices may start without asking (a user setting, on by default). Unsaved devices always ask first.

### Sending files

| Step | Direction | Message |
|---|---|---|
| Offer | sender → receiver | `{ "t": "offer", "id": "<transfer id>", "total": <bytes>, "files": [{ "name", "dir", "size", "mime" }] }` |
| Accept | receiver → sender | `{ "t": "accept", "id", "index": 0, "offset": 0 }` |
| Or decline | receiver → sender | `{ "t": "decline", "id" }` |
| File start | sender → receiver | `{ "t": "fs", "id", "index", "offset" }`, then binary frames with that file's bytes |
| File end | sender → receiver | `{ "t": "fe", "id", "index" }` |
| Progress | receiver → sender | `{ "t": "ack", "id", "bytes": <bytes of the whole transfer on disk> }`, at least every 2 MB and after each file |
| Finished | receiver → sender | `{ "t": "done", "id" }` once the last file is saved |

- `id` is a random string (18 hex characters in the reference client). `dir` is the folder path inside a sent folder (`"Holiday/Day 1"`), or `""` for a loose file. The receiver must clean names and paths: drop `..` and empty segments, and replace characters that are invalid on Windows. See `safeSegment` and `safePath` in `src/core/format.ts`.
- One outgoing transfer at a time per device; queue the rest. Binary frames always belong to the file of the last `fs` received on that connection.
- **Frame size:** `min(max(16 KB, sctp.maxMessageSize), 256 KB)`, or 64 KB if unknown.
- **Flow control:** never have more than 24 MB sent but not acknowledged, and keep the data channel's buffered amount under 6 MB. This keeps memory flat for files of any size. Receivers write bytes to disk as they arrive.
- The receiver checks that each file's size matches the offer at `fe`, and fails the transfer otherwise.

### Text and links

`{ "t": "text", "id", "text": "<up to 1 MB>" }`. The receiver answers `{ "t": "got", "id" }` once it has shown it (at once for saved devices, after the user accepts for unsaved ones), or `decline`.

### Cancel, failure, resume

- `{ "t": "cancel", "id", "reason"? }` and `{ "t": "fail", "id", "reason" }` end a transfer from either side. The receiver deletes partial files.
- **Resume:** if the connection drops, both sides keep the transfer as paused. The receiver keeps what it has written. When the devices reconnect, the sender offers the same transfer id again. A receiver that knows that id answers `accept` with the file index and byte offset to continue from; the sender continues from there.

## Native apps

The Android app (Kotlin, `C:\Persomal\Apps\DropKiwi`) is the second kind below.

Two ways to build an app that works with everything above:

1. **Wrap the web code (fastest).** Capacitor or a plain WebView loads the website's app. WebRTC works in Android WebView and iOS WKWebView (iOS 14.3 or later). The engine runs unchanged; only the host adapter (`Host` in `src/core/engine.ts`) needs native versions for saving files to the phone's storage, the share sheet and notifications. Because the code is the same, compatibility is guaranteed.
2. **Fully native (Kotlin, Swift, Flutter, React Native).** Use a WebRTC library (Google's libwebrtc, `flutter_webrtc`, `react-native-webrtc`), speak the PeerJS signalling described in section 2, and implement the messages in section 3. Test against the website: pair by code, send a large file both ways, interrupt Wi-Fi halfway to check resume, and compare checksums (`tests/e2e-web.mjs` does this for the website and the extension).

Apps should use the same codes, peer ids, signalling server and nearby endpoint. That way they appear next to the website and the extension, and a user can send between any two of them.

### Coming and going
- `{ "t": "away", "on": true }`: the sender's page went to the background (`false`: it is back). Phones pause such a page after a while. If the connection then breaks, show the device as "in the background", not as offline.
- `{ "t": "leave" }`: the sender closes for real. Show it as offline at once.
- A device that answers a call but cannot be reached directly is online behind a network that blocks it; say so instead of "offline".

## Local link (apps, same Wi-Fi or hotspot)

Apps on the same network, or on a phone's own hotspot, talk straight to each other over TCP: no internet, no server, and much faster than WebRTC. Browsers cannot open local sockets, so the website and the extension always use WebRTC. The DropKiwi messages (section 3) are the same on both paths. Reference: `apps/flutter/lib/net/lan.dart`.

**Discovery.** Every 2 s each app sends a UDP beacon to port 47811, to `255.255.255.255` and to the `/24` broadcast address of each of its private IPv4 networks:

```json
{"dk":2,"s":"<beacon id>","port":40123}
```

A beacon is readable by everyone on the network, so it says nothing about the device. `s` is 16 random bytes in base64url, made anew at every start and whenever the card below changes. `port` is its TCP port. An app that hears an unknown `s` connects to that port, agrees keys (Set-up, below) and swaps **cards** over the sealed connection, which is then closed: `{"who":{...}}` each way, the caller first. Later beacons with that `s` only keep the device on the list.

```json
{"p":"hopdrop-v1-K7QM2XPA","s":"<beacon id>","port":40123,"n":"Pixel 9 Pro","pl":"DropKiwi app on Android","id":"<device id>","h":true}
```

`h` means "Show me to nearby devices" is off: saved devices still use the link, but it stays off the nearby list. A card is a claim, not a proof: only the proofs of a link show who a saved device is. An app that hears a new device answers straight back to the beacon's source address and port, so one that could not take port 47811 is still found. A device not heard for 8 s is gone. Android needs a multicast lock to receive beacons.

**Which path.** A device heard on the local network is dialled over the local link; anyone else over WebRTC. When two saved devices linked over WebRTC hear each other and nothing is moving, the one with the smaller code dials the local link, which replaces the WebRTC one (the usual rule: a newer link from the same side wins). Without internet an app with a local network counts as online, "nearby only".

**Frames.** On the TCP stream: `[type: 1 byte][length: 4 bytes, big-endian][payload]`. Types: `0` a DropKiwi message (UTF-8 JSON), `1` file bytes, `2` keep-alive (sent after 4 s of quiet; a link quiet for 20 s is closed), `3` the two keys, `4` the rest of the set-up. Frames before the set-up is done are at most 64 KB; after it, 16 MB.

**Set-up**, JSON, each side with a fresh P-256 key pair (keys are uncompressed points, base64url):

1. Type 3, plain. Server: `{"v":3,"n":"<nonce, 18 random bytes, base64url>","e":"<server key>"}`
2. Type 3, plain. Client: `{"e":"<client key>"}`. From here on everything is sealed.
3. Type 4. Client: `{"from":"<client peer id>","to":"<server peer id>","proof":"..."}`, or its card (`{"who":{...}}`, answered with a card).
4. Type 4. Server: `{"ok":true,"proof":"..."}` or `{"ok":false,"why":"..."}`

`setup` = base64url(SHA-256(`<server key>|<client key>|<nonce>`)), no padding. A proof is base64url(HMAC-SHA256(key, `dklan|<from code>|<to code>|<setup>|<nonce>`)), made with the key this device gave the other one (Device identity, above). It is left out when there is no such key. A side that holds a key to check the other with refuses the link when the proof is missing or wrong. A device with no key yet (a new one) is let in, and the user is asked as for any new device.

**Sealing.** The shared ECDH secret (32 bytes, big-endian x) gives one key per direction: HMAC-SHA256(secret, `dklan key|c2s|<setup>`) for client to server, `...|s2c|...` the other way. After the two keys, every frame's payload is AES-256-GCM: nonce = 4 zero bytes and an 8-byte big-endian frame counter (starting at 0 in each direction), associated data = the type byte, payload = ciphertext then the 16-byte tag. A frame that fails its check closes the link.

**Hotspot.** A phone with no Wi-Fi can start a hotspot only DropKiwi uses and show a QR code: the usual invite link plus `&w=` and base64url JSON `{"s":"<SSID>","p":"<password>","x":<security: 1 WPA2, 2 WPA3 or WPA2, 3 WPA3>,"a":["<its IPv4 addresses>"],"u":<its UDP discovery port>}`. DropKiwi on the other phone joins that network, sends its beacons straight to those addresses, and adds the device by its code; the hotspot phone still accepts it.

## One device in the website and the extension

The DropKiwi website and the DropKiwi extension in the same browser are one device: one code, one device id, one list and one history. Only one of them is connected at a time; the other shows "Use it here". They talk over Chrome's site-to-extension messaging (the extension's `externally_connectable` lists the website's address; the website knows the extension's id from `VITE_EXTENSION_IDS` at build time). The messages are in `src/core/twin.ts`. The first time they meet, the side with more saved devices keeps its code and id, and both lists and histories are joined; saved devices of the other side follow by the proof above. With transfers running, "Use it here" asks whether to move when they finish or now (they stop). Files received in one place stay stored there.

Different browsers and different apps on one computer or phone cannot recognise each other (browsers do not reveal a hardware address), so each one is its own device.
