# উপশম (Uposhom) — AI Agent React Native Implementation Guide

This guide instructs an AI coding agent on how to implement the redesigned **উপশম (Uposhom)** UI in the React Native codebase using the reference bundle located at `./redesign/` in the repository root.

> **Important**: The files inside `./redesign/` are interactive HTML/Tailwind prototypes and design-system specs—**not** drop-in React Native JSX. Use them as the **exact visual, layout, copy, token, and motion specification** when building native React Native components.

---

## 1. Reference Structure in `./redesign/`

- `./redesign/DESIGN.md` — Full design system rules, color roles, typography, and component anatomy.
- `./redesign/tailwind.config.js` — Exact hex tokens, font families, type scale, radii, spacing, and motion durations/easings.
- `./redesign/components/*.html` — Sticker sheets for `badge`, `button`, `card`, `loading`, and `tabs`.
- `./redesign/screens/<screen-id>/<Title>.html` — 20 high-fidelity mobile screens (`390px` reference width) with Bangla-first copy and interactive JS behaviors.

---

## 2. Recommended React Native Stack

| Concern | Recommended Package / Approach |
| :--- | :--- |
| **Styling & Tokens** | **NativeWind v4** (configured with `./redesign/tailwind.config.js` tokens) or a typed `src/theme/tokens.ts` |
| **Animations** | **`react-native-reanimated` (v3+)** — required for spring toggles, sliding pills, and delayed content transitions |
| **SVG & Charts** | **`react-native-svg`** — curved wave headers, adherence progress ring, and lab range bar |
| **Fonts** | **`@expo-google-fonts/baloo-da-2`**, **`@expo-google-fonts/hind-siliguri`**, **`@expo-google-fonts/jetbrains-mono`** |
| **Icons** | **`@expo/vector-icons`** (`MaterialIcons` / `MaterialCommunityIcons` matching Material Symbols Outlined) |
| **Navigation** | **`@react-navigation/native`** + custom floating capsule bottom tab bar |

---

## 3. Design Tokens (Map 1:1 from `redesign/tailwind.config.js`)

### Core & Semantic Colors
- **Primary**: `primary: '#00614F'`, `on-primary: '#FFFFFF'`, `primary-container: '#0D7C66'`, `on-primary-container: '#BBFFE9'`
- **Secondary / Tertiary**: `secondary: '#9E4300'`, `tertiary: '#00647D'`
- **Surfaces**: `background: '#F6FAF7'`, `surface-container-lowest: '#FFFFFF'`, `surface-container-low: '#F0F5F1'`, `surface-container: '#EBEFEB'`, `surface-container-high: '#E5E9E6'`, `surface-container-highest: '#DFE3E0'`
- **Text & Outlines**: `on-surface: '#181D1B'`, `on-surface-variant: '#3E4945'`, `outline: '#6E7A75'`, `outline-variant: '#BDC9C4'`
- **Clinical Status**:
  - Taken: `#006C4B` (`taken-soft: '#D7F9E9'`, `on-taken-soft: '#003825'`)
  - Snooze / High: `#B45309` (`snooze-soft: '#FEF3C7'`, `on-snooze-soft: '#78350F'`)
  - Emergency / Missed: `#BA1A1A` (`emergency-soft: '#FFDAD6'`, `on-emergency-soft: '#690005'`)
- **Pastel Tints** (cards & icon wells):
  - `tint-sun`: `#FFF3D1` / `#7C4A00`
  - `tint-peach`: `#FFE6D8` / `#9A3412`
  - `tint-sky`: `#DFF1FF` / `#00527A`
  - `tint-lilac`: `#EFE8FF` / `#5236A8`
  - `tint-mint`: `#DDF7EC` / `#005138`
  - `tint-rose`: `#FFE4EA` / `#9E1B3B`

### Shape, Spacing & Typography
- **Radii**: `sm: 12`, `md: 16`, `lg: 20`, `xl: 28` (squircle cards), `full: 9999` (pills/docks)
- **Spacing**: `page-margin: 20`, `touch-min: 56` (minimum `56dp` height for primary touch targets), gutters `4 / 8 / 16 / 24 / 32`
- **Fonts**:
  - `display` / `headline`: `Baloo Da 2` (600, 700)
  - `title` / `body` / `label`: `Hind Siliguri` (400, 500, 600, 700)
  - `mono`: `JetBrains Mono` (600, 700) — use `fontVariant: ['tabular-nums']` for times, counts, and lab values

---

## 4. Motion & Interaction Specification (Do Not Snap)

All toggles, segmented controls, filter chips, and content switches must use smooth, choreographed transitions with a subtle tactile delay—never instant state snaps.

### A. `AnimatedSwitch` (Toggles)
- **Track**: `56 x 32` pill (`borderRadius: 9999`), `4px` padding.
- **Thumb**: `24 x 24` white circle (`#FFFFFF`) with subtle shadow.
- **Animation**:
  - Delay: **`40ms`** (`withDelay(40, ...)`)
  - Thumb `translateX`: `0 -> 24` using spring (`withSpring(next ? 24 : 0, { damping: 14, stiffness: 180 })`)
  - Track `backgroundColor`: `interpolateColor` over `320ms` (`#DFE3E0` ↔ `#00614F`).

### B. `SlidingSegmentedControl` (Tabs, Language Toggle, Filter Pills)
- Measure each segment button's `{ x, width }` via `onLayout`.
- Render an absolutely positioned background pill (`zIndex: 0`) behind the segment buttons (`zIndex: 1`).
- On selection change:
  - Delay: **`40ms`**
  - Animate `pillX` and `pillWidth` with `withDelay(40, withTiming(target, { duration: 360, easing: Easing.bezier(0.22, 1, 0.36, 1) }))`.
  - Transition text color over `300ms` with `60ms` delay.

### C. Delayed Content Transitions (Filters & Tab Panels)
Used on **Home Dashboard** (meal filter), **Health Vault** (tabs), **Pharmacy Stock** (stock filter), and **Prescription Confirm** (OCR strip):
1. Immediately trigger the sliding pill animation (`40ms` delay).
2. Fade & slightly drop out the currently visible content (`opacity: 1 -> 0`, `translateY: 0 -> 6` over `160ms`).
3. After **`160ms`**, swap/filter the rendered list or panel.
4. Enter the new content with `FadeInDown` (`opacity: 0 -> 1`, `translateY: 10 -> 0`, `320ms`, `Easing.bezier(0.22, 1, 0.36, 1)`).

### D. Accessibility
- Check `AccessibilityInfo.isReduceMotionEnabled()` and bypass/shorten motion to instant transitions when enabled.

---

## 5. Screen-by-Screen Implementation Map (`./redesign/screens/`)

### Core Tab Shell (Floating 4-Tab Capsule Dock)
1. `home-dashboard/HomeDashboard.html` — Profile ownership (`"আম্মুর আজকের রুটিন"`), animated adherence ring (`৪ / ৬` remaining count + separate `সময়মতো ১০০%`), 4-tile quick action bar, meal filter with sliding pill + delayed list transition, 7s Undo snackbar on dose completion.
2. `family-circle/FamilyCircle.html` — Neutral white member cards with colored avatars for identity, 3-state honest adherence badges, accurate free-plan limit copy.
3. `health-vault/HealthVault.html` — 3-tab segmented control (`ওষুধ · রিপোর্ট · ইতিহাস`) with sliding pill & delayed panel transition, tappable medicines opening Edit/Stop `BottomSheet`, inhaler chart with month+year labels.
4. `medicine-explore/MedicineExplore.html` — Search bar, generic price comparison (`~৪৩% সাশ্রয়`), nearby partner pharmacy availability card.

### Clinical, Capture & Voice Flows
5. `prescription-scan/PrescriptionScan.html` — Camera viewfinder frame, animated scan beam, flash toggle.
6. `prescription-confirm/PrescriptionConfirm.html` — Collapsible OCR strip (delayed reveal), sliding profile & meal-timing pills, `AnimatedSwitch` for critical medicine.
7. `voice-assistant/VoiceAssistant.html` — `"কার জন্য: আম্মু ▾"` selector, pulsing MicOrb (`"চাপ দিয়ে বলুন"`), editable input (`"অথবা লিখে জিজ্ঞাসা করুন"`), answer card + non-diagnosis disclaimer below.
8. `symptom-checker/SymptomChecker.html` — Profile selector, 3-step progress bar, symptom chips + quick-reply duration chips (`আজ`, `১–২ দিন`, `১ সপ্তাহ+`), 999 emergency modal.

### Auth & Onboarding
9. `welcome-account-type/WelcomeAccountType.html` — Sliding language toggle (`বাংলা` / `English`), wave header, 3 account type cards.
10. `sign-in/SignIn.html` — Sliding language toggle, saved account card, password input with inline eye toggle + 8-char hint, `"আমি পরিবারের সদস্য (কোড দিয়ে ঢুকুন)"` action above footer.
11. `otp-verification/OtpVerification.html` — 6-digit Bangla OTP boxes, countdown bar, resend countdown + `"ইমেইল ঠিকানা বদলান"`.
12. `permissions-setup/PermissionsSetup.html` — Halo icon, alarm permission CTA + warning under `"এখন নয়"`.

### Pharmacy Partner Shell (Floating 3-Tab Capsule Dock)
13. `pharmacy-stock/PharmacyStock.html` — Setup checklist banner, sliding stock filter chips (`সব · স্টক শেষ · ৭ দিনের পুরনো`) with delayed list transition, compact `64dp` rows with animated status pills.
14. `pharmacy-subscription/PharmacySubscription.html` — Partner plan cards & billing toggle.
15. `pharmacy-profile/PharmacyProfile.html` — Structured open/close time steppers (`খোলা: সকাল ০৮:০০` / `বন্ধ: রাত ১১:৩০`), area display + `"বদলান"` button.

### Alerts, Reports, Summary & Settings
16. `caregiver-alerts/CaregiverAlerts.html` — Bangla-first drug names, direct `"কাছের ফার্মেসিতে খুঁজুন"` and `"ডাক্তারের সারসংক্ষেপ দেখুন"` actions.
17. `lab-report-detail/LabReportDetail.html` — Abnormal FBS metric with visual range bar (`৪.০–৬.০` vs `৮.৪` marker dot) and plain-Bangla explainer.
18. `doctor-summary/DoctorSummary.html` — Printable/shareable doctor summary layout.
19. `battery-setup/BatterySetup.html` — Battery optimization checklist, 10s test alarm button, SMS fallback note.
20. `app-settings/AppSettings.html` — Account card at top, 3 `AnimatedSwitch` toggles, sliding language selector, `"সীমাহীন"` scan usage meter, `"সাইন আউট"` at bottom.

---

## 6. Agent Execution Checklist

1. **Setup Theme & Fonts**: Port `./redesign/tailwind.config.js` into NativeWind / `theme/tokens.ts` and load `Baloo Da 2`, `Hind Siliguri`, and `JetBrains Mono`.
2. **Build Core Primitives**:
   - `AnimatedSwitch` (40ms delay + spring thumb)
   - `SlidingSegmentedControl` (40ms delay + layout-measured gliding pill)
   - `DelayedTransitionContainer` (160ms exit/enter choreography)
   - `WaveHeader` (`react-native-svg` curved header)
   - `FloatingCapsuleDock` (4-tab consumer / 3-tab pharmacy)
3. **Implement Screens**: Build in order—Core Tabs -> Auth/Onboarding -> Clinical/Capture -> Alerts/Reports/Settings -> Pharmacy Partner—matching all Bangla copy, `56dp` touch targets, and UX fixes from the `./redesign/screens/` HTML files.
4. **Verify**: Test every toggle, filter pill, and tab switch on device/simulator to confirm smooth delayed transitions (no snapping) and verify reduced-motion fallback.
