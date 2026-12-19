# DropKiwi for Android

Sends files of any size, folders, links and text straight between this phone and your other devices: the DropKiwi website (iPhone, iPad, any browser), the Chrome/Edge extension, and other phones with this app. Nothing is uploaded.

Kotlin and Jetpack Compose, Android 10 or newer. Connections use Google's WebRTC and the same protocol as the website (`docs/PROTOCOL.md` in its repository).

| Where | What |
|---|---|
| `core/Engine.kt` | Connections, transfers, resume. Counterpart of the website's `src/core/engine.ts` |
| `net/` | PeerJS signalling and one WebRTC connection |
| `files/Files.kt` | Reading what is sent, writing what arrives into Download/DropKiwi |
| `App.kt` | Background service, notifications |
| `ui/` | Screens, colours and icons, what is shown when something connects or arrives (`Connect.kt`), its animation (`Thread.kt`), the home screen (`Home.kt`, `Orbit.kt`) |

## Build

Needs JDK 17 or newer (`JAVA_HOME`) and the Android SDK.

    ./gradlew assembleRelease          # app/build/outputs/apk/release
    ./gradlew testDebugUnitTest        # rules shared with the website
    node tools/e2e.mjs                 # app on an emulator against the website; see the notes in the file

`hopdrop.jks` and `keystore.properties` sign the app. They are not in git. Back them up: without them an installed app cannot be updated, only removed and installed again.

The font is Plus Jakarta Sans (`FONT-LICENSE.txt`); the icons are Lucide (ISC).
