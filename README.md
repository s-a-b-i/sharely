<div align="center">

<img src="docs/images/icon.png" width="96" alt="DropKiwi icon" />

# DropKiwi

**Send files of any size between your devices: computer to computer, computer to phone.**<br />
Peer to peer over WebRTC, end-to-end encrypted, and never stored on a server.

![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-6C4CF5?style=flat-square&labelColor=111111)
![WebRTC](https://img.shields.io/badge/WebRTC-peer%20to%20peer-2ED3A0?style=flat-square&labelColor=111111)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3D8BFF?style=flat-square&labelColor=111111)
![React 19](https://img.shields.io/badge/React-19-FFD84D?style=flat-square&labelColor=111111)
![No size limit](https://img.shields.io/badge/file%20size-no%20limit-FF5A4E?style=flat-square&labelColor=111111)

<img src="docs/images/app.png" alt="The DropKiwi page in the browser extension: device code with QR code, paired device, send area and finished transfers" width="900" />

</div>

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [The website](#the-website)
- [Network and limits](#network-and-limits)
- [Development](#development)
- [Project layout](#project-layout)
- [Testing](#testing)

## What it does

DropKiwi comes in two forms that talk to each other: a **browser extension** for Chrome and Edge, and a **web app** for phones and any other browser. Pair two devices once with an 8-character code or a QR code; after that, files, whole folders, links and text go straight from one to the other.

| | |
|---|---|
| **No size limit** | Files stream to disk in pieces as they arrive, however big they are. Tested with a 2.2 GB file. |
| **Nothing on a server** | File bytes travel over an encrypted WebRTC data channel (DTLS) between the two devices. A small connection server only introduces them. |
| **Resumes after drops** | If the connection breaks, the transfer pauses and continues from the last byte written to disk when the devices reconnect. |
| **Whole folders** | Subfolders are kept and recreated on the receiving side. |
| **Receives in the background** | The extension keeps a hidden offscreen page connected while the browser runs, so no DropKiwi tab has to be open. |
| **Right-click to send** | Send the current page, a link, an image, a video or selected text from the context menu. |
| **Links and text** | Paste a link on the laptop, open it on the phone. Received links open with one click. |
| **Finds nearby devices** | Devices on the same Wi-Fi appear by themselves, on the website and in the extension, with a one-tap Connect. No code to type. |
| **Sounds** | A short chime when a file arrives, a device asks to connect, a file finishes sending or something fails. Made in the browser (Web Audio), switchable in Settings. |
| **Asks before accepting** | Devices you have not added must ask first. Files from your own devices can arrive without a prompt (a setting). |
| **Phone friendly** | The web app installs to the home screen, appears in the Android share menu and keeps the screen awake during a transfer. |

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/images/popup.png" alt="Extension popup with device code, paired device and recent transfers" /><br /><sub><b>Extension popup</b>: drop files on a device to send</sub></td>
    <td align="center" width="33%"><img src="docs/images/web-phone.png" alt="The web app on a phone, sending files with a progress bar on each tile" /><br /><sub><b>Web app on a phone</b></sub></td>
    <td align="center" width="33%"><img src="docs/images/landing.png" alt="Website landing page" /><br /><sub><b>Website landing page</b></sub></td>
  </tr>
</table>

## Quick start

**Requirements:** Node.js 20.11 or later, Chrome or Edge 116 or later.

```bash
git clone https://github.com/s-a-b-i/hopdrop.git
cd hopdrop
npm install
npm run build        # extension -> dist/
```

**Load the extension:** open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the `dist/` folder.

**Pair two devices:**

1. Install the extension on both computers, or open the web app on the second device.
2. On one device, type the other device's code (for example `K7QM-2XPA`) under **My devices → Add**.
3. The other device shows **Wants to connect**. Click **Add** there.
4. Drop files on the device, or use **Choose files** / **Choose a folder** on the full page (`Alt+Shift+F`).

Received files land in `Downloads/DropKiwi/`. The folder name can be changed in Settings.

| Shortcut | Action |
|---|---|
| `Alt+Shift+S` | Open the popup |
| `Alt+Shift+F` | Open the full DropKiwi page |

## How it works

```mermaid
sequenceDiagram
    participant A as Device A (sender)
    participant S as Connection server (PeerJS)
    participant B as Device B (receiver)
    A->>S: find hopdrop-v1-<B's code>
    S-->>B: connection offer
    B-->>A: WebRTC set-up (ICE / DTLS)
    Note over A,B: From here on, data goes directly between A and B
    A->>B: offer (file names, sizes)
    B->>A: accept (file index, byte offset)
    loop every frame, up to 256 KB
        A->>B: file bytes
        B-->>A: ack every 2 MB written to disk
    end
    B->>A: done
```

- **Engine** (`src/core/engine.ts`). One instance per device: devices, pairing, a queue per device, transfers and resume. A device's network ID is `hopdrop-v1-<code>`.
- **Flow control.** The sender reads 4 MB blocks with `File.slice()` and cuts them into frames sized to the connection's maximum message size (up to 256 KB). It never runs more than 24 MB ahead of what the receiver has acknowledged, and keeps the data channel's buffer under 6 MB. Memory stays flat whatever the file size.
- **Writing to disk** (`src/core/sink.ts`). The receiver writes into the browser's origin private file system (OPFS) in 4 MB batches. The extension then hands the finished file to `chrome.downloads`; the web app offers it for saving.
- **Resume.** When a connection drops, the receiver commits what it has written. On reconnect the sender offers the same transfer again, and the receiver answers with the file index and byte offset to continue from.
- **Extension** (`src/extension`). `offscreen.ts` runs the engine, because offscreen documents can hold WebRTC connections. `background.ts` creates it, shows notifications and the toolbar badge, saves files and builds the right-click menu. Pages reach the engine over a `BroadcastChannel`, which passes `File` objects without copying them.

## The website

`npm run build:site` packages the extension and builds the website into `dist-web/`. It is plain static files with no server code.

<img src="docs/images/web-app.png" alt="The web app on a computer: picked files as tiles with per-file progress, devices and this device's code beside them" width="900" />

One React app with clean routes (no `.html` in the address):

| Route or file | Purpose |
|---|---|
| `/` | Home page: drop area (files picked there open in the app), how it works, features, download, questions |
| `/app` | The web app. Its code (engine, PeerJS) is a separate chunk, loaded when `/app` opens or in the background once the home page is idle |
| `_redirects` | Netlify: `/app` and every other route serve `index.html`; old `/app.html` links redirect to `/app` |
| `dropkiwi-extension.zip` | The packaged extension, offered as a download |
| `sw.js`, `manifest.webmanifest` | Home-screen install, offline shell, Android share target |
| `_headers` | Cache rules for Netlify and Cloudflare Pages |

**Light and dark.** The sun/moon button switches themes; the first visit follows the system setting. Colours are CSS variables in `src/web/web.css`.

**One tab at a time.** All tabs of the site share one device code, so one tab runs DropKiwi and any other tab offers "Use DropKiwi in this tab". Closing or reloading the page releases the code at once.

**Phones.** On the website, a device's QR code links to the site itself (`https://your-site/#c=CODE`); scanning it opens the app and adds that device. Once installed on Android, DropKiwi is listed in the share menu of every app. During a transfer the page holds a screen wake lock, because mobile browsers pause pages when the screen turns off. The page still has to stay open until the transfer finishes.

**Hosting.** Any static host with HTTPS works; HTTPS is required for the service worker and for OPFS.

- **Vercel:** import the GitHub repository as a new project and press Deploy. Everything it needs is in [vercel.json](vercel.json) (build, routes, headers) and [api/nearby.js](api/nearby.js) (nearby devices, kept in Vercel's Runtime Cache); there is nothing to fill in. The extension that is built there uses the project's own address. With your own domain, set the environment variable `SITE_URL` to it.
- **Netlify:** the same, with [netlify.toml](netlify.toml) and `netlify/functions`.
- **Anywhere else:** `npm run build:site`, then upload `dist-web/`. Nearby devices then need `server/nearby.mjs`.

A new address is a new website to the browser: every device that used the old one gets a new code there and has to be connected again.

Then enter the site address in the extension under **Settings → Your DropKiwi website**, so the extension's QR codes open it too.

**Locally:** `npm run preview:web` serves the site at http://localhost:4173. A phone on the same Wi-Fi cannot use the full feature set over `http://<computer-ip>:4173`, because browsers only allow OPFS and service workers over HTTPS or on localhost.

## Nearby devices

Browsers cannot scan the local network, so nearby discovery works the way Snapdrop and PairDrop do: every open DropKiwi checks in with a small service every 12 seconds (36 in the background), and the service returns the other devices behind the same public address (IPv4 as is, IPv6 by its /64 network). Only a salted hash of the address is stored, and entries expire after 45 seconds.

- On Vercel it runs as `api/nearby.js`. The free plan limits writes to the cache (200,000 a month), which is about three devices online around the clock; above that, codes and QR codes still work.
- On Netlify it runs as a function (`netlify/functions/nearby.mjs`, `POST /api/nearby`) with state in Netlify Blobs, so it needs no other server. Each network is one blob: a check-in is one read and, at most every 25 seconds, one write. A daily scheduled function (`netlify/functions/nearby-sweep.mjs`) deletes the networks of earlier days. The extension uses the website's endpoint (`https://share-ly.netlify.app` unless Settings name another site or service).
- Self-hosted: `npm run nearby` (`server/nearby.mjs`), then set **Settings → Network → Nearby service**.
- Connecting to a nearby device sends a request; nothing can be sent until the other device accepts. Turn it off with **Settings → Show this device to nearby devices**.
- Devices on different networks (phone on mobile data, laptop on Wi-Fi) do not see each other; use the code or QR code. Some networks give IPv4 to one device and IPv6 to another, which also hides them from each other.

## Building a phone app

[docs/PROTOCOL.md](docs/PROTOCOL.md) describes everything a new client needs to work with the website and the extension: device codes, nearby discovery, PeerJS signalling, and every message on the data channel, including flow control and resume. An app can wrap the web code in Capacitor or a WebView (the same engine, so guaranteed compatible), or implement the protocol natively in Kotlin, Swift or Flutter.

## Network and limits

- **Connection server.** Devices find each other through the free public PeerJS server (`0.peerjs.com`) unless you set your own. It only relays connection set-up messages. To run your own: `npm run signal` (see `server/signal.mjs`), put it behind HTTPS, and enter it under **Settings → Network** on every device. All devices must use the same server. It allows 50 000 devices online at once by default (`MAX_DEVICES`; each takes about 30-50 KB of memory).
- **TURN.** Most home, office and Wi-Fi networks connect directly. Some strict networks (symmetric NAT, common on mobile data and some corporate networks) need a TURN relay. Add one under **Settings → Network** as `turn:host:3478|user|password`. Without it, those device pairs cannot connect. Through TURN, the bytes pass the relay but stay end-to-end encrypted.
- **Both devices must be online at the same time.** There is no server copy to pick up later. With the extension, a transfer to an offline device waits and starts when that device comes online, as long as the sender's browser stays open.
- **Speed** depends on the two networks and the disks. Over the internet the sender's upload speed is usually the limit. The 2.2 GB end-to-end test ran at about 17 MB/s with both browsers on one Windows machine.
- **Disk space.** The extension first writes a received file to the browser's private storage, then Chrome copies it into Downloads, and the staging copy is deleted. The receiver briefly needs room for the file twice.
- **Browsers.** The extension supports Chrome and Edge (MV3, offscreen documents). The web app works in current Chrome, Edge, Firefox and Safari. A Firefox extension build is not done yet.

## Development

| Command | What it does |
|---|---|
| `npm run build` | Icons, extension pages and service worker → `dist/` |
| `npm run build:site` | `dropkiwi.zip` + website → `dist-web/` |
| `npm run preview:web` | Serve `dist-web/` on http://localhost:4173 |
| `npm run dev:web` | Website with hot reload |
| `npm run package` | Build and zip the extension for the Chrome Web Store |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm test` | Unit tests |
| `npm run e2e` / `npm run e2e:web` | End-to-end tests (see below) |
| `npm run signal` | Run your own connection server |

**Stack:** TypeScript, React 19, Tailwind CSS 3, Vite, PeerJS, `qrcode`, `lucide-react`.

**Design.** The extension and the website share one UI (`src/ui`) in the DoItAll style: Plus Jakarta Sans with heavy, tightly spaced headings, glossy tactile 3D buttons and raised text boxes, panels with icon headers, files shown as thumbnail tiles, one site-wide pop-up for confirmations, and light and dark themes (`src/ui/theme.css`). The extension popup (`src/ui/Popup.tsx`) is the same design sized for 380 px; its full page is the website's app screen, run by the extension's background engine.

## Project layout

```text
src/
  core/        engine, wire protocol, OPFS sink, device codes, formatting (no browser-extension APIs)
  extension/   service worker, offscreen engine host, UI client, message types
  ui/          React screens shared by the website and the extension (popup, full page), theme.css
  pages/       extension HTML entry points (popup, app, offscreen)
  web/         website: landing page, app entry, routes, service worker, share target
server/        optional self-hosted connection server (PeerJS)
scripts/       icon generator, zip packager, screenshot scripts
tests/         unit tests and end-to-end tests
docs/images/   README images (node scripts/readme-shots.mjs for the extension, node scripts/web-shots.mjs for the website)
```

## Testing

- **`npm test`**: unit tests for device codes, safe file names (no `..` path escapes, no Windows reserved names), size formatting and protocol helpers.
- **`npm run e2e`**: starts two separate Chrome for Testing instances with the built extension. They pair through the UI, B closes its DropKiwi page, A sends a 2.2 GB file, and the copy in B's `Downloads/DropKiwi` is compared with the original by SHA-256. B then sends a link back. `HOPDROP_E2E_MB=200` uses a smaller file; `HOPDROP_E2E_HEADFUL=1` shows the windows.
- **`npm run e2e:mobile`**: opens the app at iPhone width with long file names, a running transfer and activity, in light and dark, and fails if anything sticks out sideways. Needs `npm run preview:web` running.
- **`npm run e2e:nearby`**: starts the self-hosted nearby service and opens the website in two browsers and the extension in a third. All three must find each other without codes, and one tap on Connect must pair a phone website with the extension. Needs `npm run preview:web` running.
- **`npm run e2e:tabs`**: two tabs in one browser (the second offers to take over, takeover works, a reload reconnects in about a second) and the home page drop area opening the app with the picked file. Needs `npm run preview:web` running.
- **`npm run e2e:web`**: serves the website, opens it in a phone-sized browser next to the extension, pairs them through the UI and sends a file in each direction, each checked by SHA-256.

The end-to-end tests use the public PeerJS server, so they need an internet connection.
