# XPNS Android app

The Android app for **XPNS**, expense reimbursements for Celeris Venture Systems.

## How it works

The app is a native Android shell built with [Capacitor](https://capacitorjs.com) around the XPNS web app.
It opens the XPNS server (`website/backend`, which also serves the built `website/frontend`), so the app and
the website always show the same screens and data. A change to the web app reaches the app without a new APK.

What the native shell adds:

- **App icon and launch screen** with the XPNS logo. The logo stays up until the first page has loaded.
- **Camera:** "Take a photo" opens the phone's own camera and sends the picture to XPNS.
- **Files:** Excel, PDF, JSON, GST reports and bill files open through the Android share sheet
  (save to the phone, open, or send to Drive or Gmail). Uses `@capacitor/filesystem` and `@capacitor/share`.
- **Back button** moves back through XPNS pages instead of closing the app.
- **Offline page:** if the server can't be reached, a "Can't reach XPNS" page with a Try again button
  (`www/error.html`) shows instead of a browser error.

Bill reading (OCR and the Gemini fallback) runs on the server, so the app stays light.

## Layout

| Path | What it is |
| --- | --- |
| `capacitor.config.json` | App id, name, and the server address the app opens (`server.url`) |
| `android/` | The Android Studio project (icons, launch screen, `MainActivity.java`, manifest) |
| `www/` | The page shown while opening and when the server can't be reached |
| `package.json` | Capacitor packages; versions match the ones the web app uses |

## Server address

`server.url` in `capacitor.config.json` is the address the app opens.

- **Now:** the hosted server on Render, `https://xpns-1hov.onrender.com` (database on MongoDB Atlas).
  The app works on any network; no PC needs to be on. On Render's free plan the server sleeps
  after 15 idle minutes, so the first open after a break takes up to a minute.
- **Office testing against a local server:** a LAN address such as `http://192.168.x.x:4000`.
  Add `"cleartext": true` under `server` for plain http, and keep that PC on.

Change it, then run the build below. Also update `SERVER` in `www/error.html` and `www/index.html`.

## Build the APK (Windows)

Needs Node 24, Android Studio (its bundled JDK 21) and the Android SDK.

```powershell
cd app
npm install
npx cap sync android
cd android
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
.\gradlew.bat assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

## Install on a phone

1. Copy or download the APK to the phone.
2. Allow installs from that source when Android asks, then tap **Install**.
3. This is a debug build, so Play Protect may warn about an unknown app: choose **Install anyway**.

## Known limits

- Debug build only. A signed release build is needed for the Play Store or wide sharing.
- No push notifications yet; alerts show in the app's bell. Phone push alerts need Firebase.
- The test address is plain http. Features that need https turn on with the Render address.
