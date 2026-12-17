# Sharely

Chrome / Edge (MV3) extension that sends files of any size, whole folders, links and text between your own computers and phones, and to anyone else who uses Sharely. Files go **directly from one device to the other** (WebRTC, end-to-end encrypted with DTLS). Nothing is uploaded to a server, so there is no size limit and no storage bill. The same app also builds as a **website**, so phones (or any browser without the extension) can send and receive. Same neubrutalist design as Social Float and Social Download. Chrome 116+.

## Build and install
```
npm install
npm run build          # icons + popup/app/offscreen pages + service worker -> dist/
npm run build:site     # extension zip + the website -> dist-web/ (static files, host anywhere)
npm run typecheck && npm run lint && npm test
npm run e2e            # two real browsers send a 2.2 GB file to each other (see Tests)
npm run package        # build + sharely.zip for the Chrome Web Store
```
Open `chrome://extensions` (or `edge://extensions`), enable Developer mode, then "Load unpacked" and choose `dist/`.

## Using it
1. Install Sharely on both computers (or open the website on the phone). Each device shows its **code**, like `K7QM-2XPA`, and a QR code.
2. On one device, type the other's code under **My devices → Add**. The other device sees "wants to connect" and adds it back with one click (or types the code too).
3. Send: drop files or folders on a device in the popup, use **Choose files / Choose a folder** on the full page (`Alt+Shift+F`), paste a link or text, or right-click anything on a web page → **Send to device** (page link, link, image, video, audio, selected text).
4. Received files go to `Downloads/Sharely/` (folders keep their structure). Links and text show in the list with Copy/Open, and as a notification.

- From your own devices, files arrive without asking (switch this off in Settings). Unknown devices always ask first.
- A device that is offline gets the transfer when it comes back online, as long as the sender's browser stays open.
- If the connection drops in the middle, the transfer pauses and **continues from where it stopped** when the devices reconnect. It does not start again from zero.
- The receiving computer does not need a Sharely tab open: the extension keeps a small background page (an offscreen document) connected while the browser runs.

## How it works
```
 Device A (extension or website)                      Device B
 ┌──────────────┐  1. "find B"   ┌──────────────────┐  ┌──────────────┐
 │ engine       │ ─────────────▶ │ signalling server│◀─│ engine       │
 │ (offscreen)  │                │ (PeerJS, tiny)   │  │ (offscreen)  │
 └──────┬───────┘                └──────────────────┘  └──────▲───────┘
        │      2. direct encrypted WebRTC data channel        │
        └─────────────────────────────────────────────────────┘
             file bytes, never through any server
```
- `src/core/engine.ts`: the engine (one per device). Devices, pairing, a queue per device, transfers, resume. Peer id = `sharely-v1-<code>`.
- `src/core/protocol.ts`: wire format. JSON control messages (`offer`, `accept`, `fs`/`fe` file start/end, `ack`, `done`, `cancel`) and raw binary frames (up to 256 KB each, negotiated from the connection's max message size).
- **Why size does not matter.** The sender reads 4 MB blocks with `File.slice()`, so memory use stays flat. The receiver writes every block straight to disk in the browser's private file system (`src/core/sink.ts`, OPFS). The receiver acknowledges every 2 MB, and the sender never runs more than 24 MB ahead of what is on disk. The data channel buffer stays under 6 MB. A 2 GB file and a 200 GB file use the same memory.
- **Resume.** When a link drops, the receiver commits what it has. On reconnect the sender offers the same transfer again, and the receiver answers `accept {index, offset}` with the file and byte to continue from.
- **Extension (`src/extension`).** `offscreen.ts` runs the engine (offscreen documents may hold WebRTC connections). `background.ts` keeps it alive, shows notifications and the badge, saves finished files with `chrome.downloads`, and builds the right-click menu. Pages talk to the engine over a `BroadcastChannel`, which can carry `File` objects without copying them.
- **Website (`src/web`).** The same engine runs in the page. Received files are kept in the browser's storage and saved with one tap (`Save`). Opening `https://your-site/#c=CODE` adds that device, which is what the QR code does once you set the website address.
- `src/ui`: React + Tailwind screens shared by the popup, the full page and the website.

## Website
`npm run build:site` packages the extension and builds the website into `dist-web/`: plain static files, no server code.
- `index.html`: landing page (what it is, how it works, download, FAQ). It links to `sharely-extension.zip`, the packaged extension.
- `app.html`: the web app. It is the same app as the extension's full page, with the engine running in the page. It works on phones and in any current browser, and talks to the extension and to other web users.
- **Invite links / QR.** On the website, the QR code is a link to the site itself (`https://your-site/#c=CODE`). Scanning it on a phone opens the app and adds the device. Opening the root with `#c=` forwards to the app.
- **Install as an app.** `manifest.webmanifest` + `sw.js` make it installable (home screen) and let it open offline.
- **Android share menu.** Once installed, Sharely shows up in the share menu of every app (Web Share Target). The shared files or link appear in a "Shared with Sharely" card: pick a device and they go.
- **Phones stay awake** (Screen Wake Lock) while a transfer runs, because mobile browsers pause pages when the screen turns off. Keep the page open until it finishes.
- **Received files** are kept in the browser's private storage, saved automatically (desktop, Android), and can be saved again with the Save button (iOS asks first). Removing an item from the list deletes the stored copy.

**Hosting.** Any static host with HTTPS works (HTTPS is required for the service worker and private storage):
- Cloudflare Pages / Netlify: upload `dist-web/` (drag and drop works). `_headers` sets caching.
- Vercel: `npx vercel deploy dist-web --prod`. GitHub Pages: push `dist-web/` to a `gh-pages` branch.
Then enter the site address in the extension under **Settings → Your Sharely website**, so the extension's QR codes open your site too.

Try it locally: `npm run build:site && npm run preview:web`, then open http://localhost:4173. A phone on your Wi-Fi cannot use `http://<your-ip>:4173` fully: browsers only allow private storage and the service worker over HTTPS.

## Network notes (read before telling people "it works everywhere")
- **Connection server.** By default devices find each other through the free public PeerJS server (`0.peerjs.com`). It only passes connection set-up messages. For your own service, run your own: `npm run signal` (see `server/signal.mjs`), put it behind HTTPS, and enter it under Settings → Network on every device. All devices must use the same server.
- **TURN.** Most home, office and Wi-Fi networks connect directly. Some strict networks (symmetric NAT, common on mobile data and some corporate networks) cannot, and need a TURN relay. Add one under Settings → Network as `turn:host:3478|user|password`: self-host `coturn`, or use a hosted TURN service. Without TURN, those device pairs cannot connect. Through TURN, the file bytes pass the relay, still encrypted end to end.
- **Speed** depends on the two networks. On the same Wi-Fi/LAN it is limited by the network and disk. Over the internet it is limited by the sender's upload speed.
- **Disk.** On the extension, a received file is first written to the browser's private storage, then copied into Downloads. The staging copy is deleted when the copy finishes, so the receiver briefly needs room for the file twice.
- Both devices must be online at the same time: there is no server copy to pick up later (that is what keeps it free and unlimited).

## Tests
- `npm test`: unit tests for codes, safe file names (no `..`, no Windows reserved names), formatting, protocol helpers.
- `npm run e2e:web`: serves the website, opens it in a phone-sized browser and the extension in another, pairs them through the UI and sends a file each way (SHA-256 checked).
- `npm run e2e`: launches two separate Chrome for Testing instances (two profiles = two computers) with the built extension. They pair through the UI, B closes its Sharely page, A sends a 2.2 GB file, and the file in B's `Downloads/Sharely` is checked byte for byte (SHA-256). B then sends a link back. `SHARELY_E2E_MB=200` makes the file smaller, `SHARELY_E2E_HEADFUL=1` shows the windows.

## Look
Light only. Neubrutalist like Social Float: 2px ink outlines, hard offset shadows, buttons that press down, mono uppercase tags. Colours: violet `#6C4CF5` primary, sun `#FFD84D` for the device code and highlights, mint `#2ED3A0` online/received, coral `#FF5A4E` for requests and errors.
