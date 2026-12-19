# DropKiwi app (Flutter)

DropKiwi for Android phones, Android TV / Google TV, Wear OS and iOS. It speaks the same protocol as the website and
the browser extension ([docs/PROTOCOL.md](../../docs/PROTOCOL.md)), so any of them can send to any other.

## What it does

- **Send**: pick apps (Android), photos, videos, music, files, or browse all storage (Android), then choose a device:
  nearby on the same Wi-Fi, a saved device, a typed code, a scanned QR code, or a shared link for a device far away.
- **Receive**: shows this device's QR code and code, and only what is coming in. Files are saved in
  `Downloads/DropKiwi` on Android and in the app's Documents folder on iOS (visible in the Files app).
- **Profile**: the name other devices see, your code, totals sent and received, saved devices, and your own
  connection server (Advanced).
- **Links**: `https://share-ly.netlify.app/#c=CODE` opens the app when it is installed (Android App Links), else the
  website.
- **TV**: receive-first, two columns, works with the remote's D-pad.
- **Watch (Wear OS)**: receive only, code and QR code on a round screen.

The device type is detected at start (`MainActivity.kt`): watch, TV (leanback), or phone.

## Build

```sh
flutter pub get
flutter analyze
flutter test                 # engine tests: pairing, files, folders, resume, cancel, hostile names
flutter build apk --debug    # Android phone, TV and watch share one APK
flutter build ios            # needs a Mac with Xcode
```

Google Play: "All files access" (the Storage tab) is only allowed for some kinds of apps. For a Play build, remove
`MANAGE_EXTERNAL_STORAGE` from `android/app/src/main/AndroidManifest.xml` and build with
`--dart-define=ALL_FILES=false`; the system file picker still covers files.

## Links that open the app

- Android: the website serves `/.well-known/assetlinks.json` (from `src/web/public`). It lists the SHA-256 of the
  debug key on the build machine. Add the release key's fingerprint before publishing:
  `keytool -list -v -keystore <release.jks> -alias <alias>`.
- iOS: universal links need an Apple Team ID, an `apple-app-site-association` file on the website and the
  Associated Domains capability. Until then, the `dropkiwi://` scheme opens the app.

## Test against the website

`tests/e2e-flutter.mjs` (repo root) runs a local signalling server, opens the website and the Flutter web build in
headless Chrome, and sends files both ways, checking SHA-256.

```sh
cd apps/flutter && flutter build web --release --no-web-resources-cdn && cd ../..
bun run dev:web -- --port 8080
bun tests/e2e-flutter.mjs    # DROPKIWI_E2E_MB=150 for bigger files
```

The web build is only a test harness: the query parameters it reads (`signal`, `pair`, `send`, `kind`) do nothing in
the Android and iOS apps.

## Layout

```
lib/core      protocol, codes, safe names, the transfer engine (no Flutter imports; unit-tested)
lib/net       PeerJS signalling and WebRTC data channels (flutter_webrtc)
lib/platform  storage, files, Android channel (apps, device type, media scan)
lib/ui        screens: home, send, sending, send-to radar, receive, profile, TV, watch
```
