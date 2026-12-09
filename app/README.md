# Navbat — Android app

Expo SDK 58 · React Native 0.88 · expo-router. Same Worker + D1 as the bot (`../src/api.js`, `/api/app/*`).

- Offline-first: `src/lib/sync.js` keeps a copy in SQLite and a queue of actions (`/api/app/ops`, idempotent by op id).
- Addresses: `src/lib/api.js` → Render relay first, then `*.workers.dev`.
- Reminders an hour before a visit are local notifications; background check every ~15 min (`expo-background-task`).
- Push (FCM) only when `google-services.json` is next to `app.json` (not in git).

## Build (Windows)
Gradle cannot build from a Cyrillic path, so the working copy is `D:\n\app` (ASCII).
```
cd D:\n\app
npm install
npx expo prebuild -p android --clean --no-install
powershell -File tools\gradle.ps1          # AAB + APK → android\app\build\outputs
powershell -File tools\to-repo.ps1         # sources back into the git repo
```
Signing: `plugins/withReleaseSigning.js` reads `NAVBAT_UPLOAD_*` from `D:\Android\gradle\gradle.properties`; the key is `D:\Android\keys\navbat-upload.jks` (never in git).
Icons and Play artwork: `tools/art.py` (uv + pillow).
