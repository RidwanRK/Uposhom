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

Mock accounts: sign-in is not checked. Any email with any password goes straight in, with no code
step; a new email gets a Free family account. Sign up instead to try the pharmacy account or the code
screen: any email, a name and a password of 8 or more characters, and the emailed code is always
`123456` (also for step-up). Premium asks for a mobile number; its SMS code is always `12345`
(Applink codes are 5 digits), and number endings `1111` / `9999` / `0000` / `5555` show the four
number error states. `demo@uposhom.app` is a Premium demo account with three profiles, alerts and
agent traces.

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

## Google Maps

The delivery-spot and store-pin pickers use a Google map. Set `GOOGLE_MAPS_API_KEY` (a Maps SDK for
Android key, restricted to `bd.uposhom.app` and the signing SHA-1) before `expo prebuild`: in
`apps/mobile/.env` for local builds, and as the `GOOGLE_MAPS_API_KEY` repository secret for CI. Without
it the app builds but the map is blank. The browser preview shows a "use my current location" button
instead of a map.

The search box on the map asks our API (`POST /api/v1/places/*`), which calls Google Places with its
own server key, `GOOGLE_PLACES_API_KEY` in the API's `.env`: the app never holds that key. Without it
the box answers "search is not working" and people move the map by hand. In mock mode it finds a few
Dhaka areas (Dhanmondi, Mirpur, Gulshan, Uttara, Mohammadpur, Farmgate).

## What is not verified yet

Nothing here has run on a real phone: Notifee exact alarms with the app closed and after a reboot, the
camera, audio recording, text-to-speech and the PDF share sheet all need a device test (Master Plan
section 17 D). The support contact in `src/i18n/bn.ts` is a placeholder until the real one is decided.

## Button guide

The first time someone who has just signed up (or connected a member's phone) opens the app, it lights up one real button at a time and says what it is for; tapping that
button goes on. People who already had an account are never shown it unasked. Other screens show their own short guide the first time they are opened. "How to use
the app" in the menu (Settings for a pharmacy) runs it again.

To add a button: wrap it in `<TourTarget id="...">`, add a step in `src/data/guides.ts`, and write its
text in `src/i18n/guide.bn.ts` and `guide.en.ts`. A new screen also calls `useGuide('...')`.
`guides.test.ts` fails when a step points at a button that is not there.
