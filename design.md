---
name: "উপশম (Uposhom) — Botanical Emerald Care"
description: "A calm, refined Bangla-first family healthcare design system: dark emerald green and warm amber-terracotta on a botanical mist canvas, one typeface, hairline edges and a live sky on Home."
---

# উপশম (Uposhom) — Botanical Emerald Care Design System

## Overview

**উপশম (Uposhom)** is a Bangla-first personal and family medication companion for caregivers, elderly dependents and local pharmacies in Bangladesh. The **Botanical Emerald Care** system pairs a dark **Emerald Green** (`#00614F`) for trust, the top bar and primary actions with a warm **Amber-Terracotta** (`#9E4300`) accent, on a botanical mist canvas with white, hairline-edged cards. The family tabs open under a dark green top bar with faint contour lines and a wavy edge; on Home it meets a full-width illustrated sky that follows the clock. Quick actions are plain white tiles whose only colour is the icon circle: deep blue, rose, purple and green (the `on-tint-*` roles) under a white icon. There are no emoji faces. **56dp touch targets** and high-contrast text are kept for elderly users.

## Colors

The palette anchors on **Emerald Green** (`primary: #00614F`, `primary-container: #0D7C66`) for healthcare trust, hero headers, and primary actions, paired with warm **Amber-Terracotta** (`secondary: #9E4300`) for energetic highlights and **Cerulean** (`tertiary: #00647D`) for clinical insights and lab metrics, resting on a crisp botanical canvas (`background: #F6FAF7`, `surface-container-lowest: #FFFFFF`). Six vibrant pastel tint pairs differentiate morning, noon, evening, and night meal buckets as well as family member cards at a glance.

- **Primary (`#00614F`) & Primary Container (`#0D7C66`)**: Hero headers, primary buttons, active navigation pill, and core healthcare actions.
- **Secondary (`#9E4300`) & Secondary Container (`#FF8843`)**: Warm energetic accents, highlights, and companion chart bars.
- **Tertiary (`#00647D`) & Tertiary Container (`#007F9D`)**: Lab report explainers, voice/AI assistant accents, and informational banners.
- **Semantic Status**: `taken` (`#006C4B`), `snooze` (`#B45309`), `skip` (`#3E4945`), and `emergency` (`#BA1A1A`) are strictly reserved for clinical states and never used decoratively.

```yaml
colors:
  primary: "#00614F"
  on-primary: "#FFFFFF"
  primary-container: "#0D7C66"
  on-primary-container: "#BBFFE9"
  secondary: "#9E4300"
  on-secondary: "#FFFFFF"
  secondary-container: "#FF8843"
  on-secondary-container: "#692B00"
  tertiary: "#00647D"
  on-tertiary: "#FFFFFF"
  tertiary-container: "#007F9D"
  on-tertiary-container: "#FAFDFF"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#93000A"
  background: "#F6FAF7"
  on-background: "#181D1B"
  surface: "#F6FAF7"
  surface-dim: "#D7DBD8"
  surface-bright: "#F6FAF7"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F0F5F1"
  surface-container: "#EBEFEB"
  surface-container-high: "#E5E9E6"
  surface-container-highest: "#DFE3E0"
  on-surface: "#181D1B"
  surface-variant: "#D9E5DF"
  on-surface-variant: "#3E4945"
  outline: "#6E7A75"
  outline-variant: "#BDC9C4"
  taken: "#006C4B"
  on-taken: "#FFFFFF"
  taken-soft: "#D7F9E9"
  on-taken-soft: "#003825"
  snooze: "#B45309"
  on-snooze: "#FFFFFF"
  snooze-soft: "#FEF3C7"
  on-snooze-soft: "#78350F"
  skip: "#3E4945"
  skip-soft: "#DFE3E0"
  emergency: "#BA1A1A"
  on-emergency: "#FFFFFF"
  emergency-soft: "#FFDAD6"
  on-emergency-soft: "#690005"
  tint-sun: "#FFF3D1"
  on-tint-sun: "#7C4A00"
  tint-peach: "#FFE6D8"
  on-tint-peach: "#9A3412"
  tint-sky: "#DFF1FF"
  on-tint-sky: "#00527A"
  tint-lilac: "#EFE8FF"
  on-tint-lilac: "#5236A8"
  tint-mint: "#DDF7EC"
  on-tint-mint: "#005138"
  tint-rose: "#FFE4EA"
  on-tint-rose: "#9E1B3B"
```

## Typography

One family, **Hind Siliguri**, carries every role in both scripts. Hierarchy comes from size, weight (Regular 400 to Bold 700) and slightly negative tracking on headlines, never from a second display face. Numbers (times, doses, percentages, lab values) use tabular figures of the same family, so they align without a monospace look.

```yaml
typography:
  display-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Hind Siliguri"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Hind Siliguri"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
  title-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
  title-md:
    fontFamily: "Hind Siliguri"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
  body-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
  body-md:
    fontFamily: "Hind Siliguri"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
  label-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
  label-sm:
    fontFamily: "Hind Siliguri"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
  mono-lg:
    fontFamily: "Hind Siliguri"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
  mono-sm:
    fontFamily: "Hind Siliguri"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 17px
```

## Layout & Spacing

Mobile-first **390px** fluid grid with `20px` horizontal screen gutters (`page-margin`) and `16px` vertical stack gaps (`gutter-md`). Every interactive control—buttons, chips, segmented tabs, and icon tiles—enforces a minimum **56px** hit height for effortless elderly and one-handed thumb operation. Content scrolls cleanly above a floating bottom navigation dock (`96px` bottom clearance).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 20px
  touch-min: 56px
```

## Elevation & Depth

Depth comes from **white cards on the mist page** with a **1px hairline** (`outline-variant #BDC9C4`). Shadows are neutral and barely there (`rgba(26,28,27,0.04)` for cards); only floating chrome (the bottom tab bar, sheets and menus) lifts further (`0 8px 24px rgba(26,28,27,0.08)`). The family top bar is a dark green panel with a wave edge; stack screen headers are flat on the page.

## Shapes

Restrained, consistent corners: cards use `20px` (`xl`), nested tiles and inputs `14px` (`md`) to `16px` (`lg`), buttons `14px`, small chips `10px` (`sm`). Only status pills, progress bars and avatars are full circles or capsules.

```yaml
rounded:
  sm: 10px
  DEFAULT: 14px
  md: 14px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion makes healthcare feel attentive and alive without overwhelming the user:
- **Progress**: adherence rings sweep to their target on mount and loading bars use a soft shimmer during sync. The only decoration that moves on its own is the top bar's wave and Home's sky (clouds, birds, stars, the sun or moon).
- **Morphing Status Pills & Haptic Scale**: Tapping "খেয়েছি" (I took it) triggers a tactile `scale(0.96)` spring press, morphs the status pill from amber/pending to emerald `taken` with a checkmark pop, and increments the live adherence bar.
- **Pulsing Live Signals**: Unacknowledged missed-dose indicators and active voice/sync dots pulse gently (`1.0 -> 1.45` scale with fading ring).
- **Accessibility**: All continuous or decorative animations honour `prefers-reduced-motion: reduce`, collapsing to instant state transitions.

```yaml
motion:
  press-feedback:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
  pill-morph:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.34, 1.56, 0.64, 1)
  ring-sweep:
    duration: 750ms
    delay: 100ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-enter:
    duration: 320ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone**: Calm, warm and crystal-clear—speaking like a caring family doctor in plain Bangla (`সহজ বাংলা`) with bilingual English sub-labels for drug generics and clinical terms.
- **Verb-First Actions**: Buttons name the exact outcome (`খেয়েছি`, `১৫ মিনিট পরে`, `প্রেসক্রিপশন স্ক্যান`, `কাছের ফার্মেসি খুঁজুন`), never vague "OK" or "Submit".
- **Numbers & Time**: Always pair Bangla part-of-day words (`সকাল`, `দুপুর`, `বিকাল`, `রাত`) with Bangla digits (`০৮:৩০`) and tabular numerals (`tabular-nums`) for counts and prices (`৳৫.০০`).
- **Clinical Safety**: Clearly surface allergy alerts, non-diagnosis disclaimers, and `999` emergency paths without burying them in fine print.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Loading** → `@components/loading.html` — `loading-linear`, `loading-linear-2`, `loading-circular`, `loading-circular-2`, `loading-meter`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
