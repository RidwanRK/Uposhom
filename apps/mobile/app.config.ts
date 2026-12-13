import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Android only. Permissions follow Master Plan section 4.1:
 * CAMERA, RECORD_AUDIO, POST_NOTIFICATIONS, SCHEDULE_EXACT_ALARM, RECEIVE_BOOT_COMPLETED,
 * ACCESS_COARSE_LOCATION, VIBRATE, INTERNET. USE_FULL_SCREEN_INTENT lets a medicine alarm open over
 * the lock screen. ACCESS_FINE_LOCATION is for "Use my current location" on an order: approximate
 * location is off by a kilometre or more, which is no address to deliver to.
 *
 * No Applink variable ever appears here: the app only talks to our own API (EXPO_PUBLIC_API_URL).
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'উপশম',
  slug: 'uposhom',
  scheme: 'uposhom',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light', // single light, high-contrast theme (design.md section 8)
  icon: './assets/icon.png',
  backgroundColor: '#F6FAF7',
  // Android only. EXPO_WEB_PREVIEW=1 adds a web target purely so the UI can be looked at in a browser.
  platforms: process.env.EXPO_WEB_PREVIEW ? ['android', 'web'] : ['android'],
  web: { bundler: 'metro' },
  android: {
    package: 'bd.uposhom.app',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundColor: '#00614F',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: [
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.VIBRATE',
      'android.permission.INTERNET',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    ],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    // Expo Push (caregiver alerts) needs FCM credentials. Optional: SMS stays the fallback channel.
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', backgroundColor: '#00614F', imageWidth: 200 },
    ],
    [
      'expo-font',
      {
        fonts: [
          './assets/fonts/HindSiliguri-Regular.ttf',
          './assets/fonts/HindSiliguri-Medium.ttf',
          './assets/fonts/HindSiliguri-SemiBold.ttf',
          './assets/fonts/HindSiliguri-Bold.ttf',
        ],
      },
    ],
    'expo-secure-store',
    'expo-sqlite',
    [
      'expo-camera',
      {
        cameraPermission: 'প্রেসক্রিপশনের ছবি তুলতে উপশমের ক্যামেরা দরকার।',
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        // Never set cameraPermission or microphonePermission to false here: in this plugin `false`
        // adds CAMERA / RECORD_AUDIO to the blocked list (tools:node="remove"), which strips them
        // from the merged manifest. Android then refuses every request without a dialog, and the
        // scan and voice screens can never get the camera or the microphone.
        photosPermission: 'গ্যালারি থেকে প্রেসক্রিপশনের ছবি বেছে নিতে অনুমতি দরকার।',
        cameraPermission: 'প্রেসক্রিপশনের ছবি তুলতে উপশমের ক্যামেরা দরকার।',
        microphonePermission: 'বাংলায় কথা বলে জানাতে মাইক্রোফোন দরকার।',
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'ওষুধ ডেলিভারির ঠিকানা ও কাছের ফার্মেসি ঠিক করতে আপনার অবস্থান দরকার।',
      },
    ],
    ['expo-audio', { microphonePermission: 'বাংলায় কথা বলে জানাতে মাইক্রোফোন দরকার।' }],
    // The phone's own Bangla speech recogniser for the symptom and voice screens (useSpeechInput).
    // These are the recognition services the app may see: the Google app, and on-device Android
    // System Intelligence on newer phones. Without either, voice falls back to the server.
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'বাংলায় কথা বলে জানাতে মাইক্রোফোন দরকার।',
        androidSpeechServicePackages: [
          'com.google.android.googlequicksearchbox',
          'com.google.android.as',
        ],
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          // R8 shrinking stripped a class WorkManager (pulled in by Notifee) needs at start-up, so the
          // release APK crashed on launch (androidx.work.impl.WorkDatabase). Keep the release build
          // unshrunk, and also keep WorkManager and Room explicitly in case shrinking is turned back on.
          enableMinifyInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
          extraProguardRules: [
            '-keep class androidx.work.** { *; }',
            '-keep class * extends androidx.room.RoomDatabase',
            '-keep class androidx.startup.** { *; }',
          ].join('\n'),
        },
      },
    ],
    'expo-notifications',
    // Google map for choosing the delivery spot and the store pin (src/components/MapPicker). The key
    // is restricted in Google Cloud to bd.uposhom.app + the signing SHA-1. Without it the app still
    // builds; the map just shows blank tiles.
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY }],
  ],
  extra: {
    // Our own backend only. Mock mode serves seeded synthetic data until the live endpoints land.
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    useMock: process.env.EXPO_PUBLIC_USE_MOCK ?? '',
    // Required by expo-notifications getExpoPushTokenAsync() in live mode (src/notifications/push.ts).
    eas: {
      projectId: process.env.EAS_PROJECT_ID || process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '',
    },
  },
});
