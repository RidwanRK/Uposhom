# apps/mobile

Uposhom (উপশম) Android app: Expo, Expo Router, NativeWind, TypeScript, minSdk 26.
Owned by workstream **D**.

## Preview

```bash
pnpm install     # from the repo root
pnpm web:mock    # http://localhost:8081
```

`pnpm web:mock` (`scripts/web-preview.mjs`) opens the app in a browser on the in-app mock API
(`src/api/mock/`). Every screen works, no network calls are made, and data resets on reload. Notifee,
the camera and exact alarms do not run in a browser.

Mock accounts: sign up with any valid mobile number, a name and a password of 8 or more characters;
the SMS code is always `12345` (Applink codes are 5 digits). One number holds one account, family or
pharmacy. Number endings `1111` / `9999` / `0000` / `5555` show the four sign-up error states.
`01700000099` with password `demo1234` is a Premium demo account with three profiles, alerts and agent
traces (the first sign-in asks for the code, as on a new phone).

## Live build

The release APK from `.github/workflows/mobile-ci.yml` is built with `EXPO_PUBLIC_API_URL` set to the
deployed API and `EXPO_PUBLIC_USE_MOCK=0`, so it only talks to the real backend. The app adds `/api/v1`
itself. **Set `EXPO_PUBLIC_API_URL` for any APK you hand to others**, otherwise it runs on mock data.

## Checks

```bash
pnpm --filter @uposhom/mobile typecheck
pnpm --filter @uposhom/mobile lint
pnpm --filter @uposhom/mobile test
pnpm --filter @uposhom/mobile export:check   # full Android Metro bundle
```

## Push notifications

Caregiver push needs FCM credentials: set `GOOGLE_SERVICES_JSON` to the path of `google-services.json` at
build time. Without it the app still works and SMS carries the alert.

## What is not verified yet

Nothing here has run on a real phone: Notifee exact alarms with the app closed and after a reboot, the
camera, audio recording, text-to-speech and the PDF share sheet all need a device test (Master Plan
section 17 D). The support contact in `src/i18n/bn.ts` is a placeholder until the real one is decided.
