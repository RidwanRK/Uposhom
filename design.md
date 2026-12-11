---
name: "উপশম (Uposhom) — Evergreen & Ivory"
description: "A calm, refined Bangla-first family healthcare design system: deep evergreen and champagne on a warm ivory canvas, one typeface, hairline edges and restrained motion."
---

# উপশম (Uposhom) — Evergreen & Ivory Design System

## Overview

**উপশম (Uposhom)** is a Bangla-first personal and family medication companion for caregivers, elderly dependents and local pharmacies in Bangladesh. The **Evergreen & Ivory** system is deliberately quiet: a warm ivory canvas, white cards with hairline edges, a deep **Evergreen** (`#1F4A3D`) for trust and primary actions, and a sparing **Champagne bronze** (`#8A6A3E`) accent. There are no illustrated scenes, waves, contour lines or emoji faces; hierarchy comes from typography, spacing and a few well-placed dark evergreen panels. **56dp touch targets** and high-contrast text are kept for elderly users.

## Colors

The palette anchors on **Evergreen** (`primary: #1F4A3D`) for primary actions, the active tab and the Home day panel, with **Champagne bronze** (`secondary: #8A6A3E`, `secondary-container: #E9DCC4`) as a rare warm accent (Premium, "due now") and **Slate** (`tertiary: #3D5A6C`) for information. Everything rests on **Ivory** (`background: #F7F5F0`) with white cards (`surface-container-lowest`). The six tint pairs are low-chroma, so neighbouring tiles are told apart without a sticker-sheet look.

- **Primary (`#1F4A3D`)**: primary buttons, selected states, the Home day panel.
- **Secondary (`#8A6A3E` / `#E9DCC4`)**: sparing warm highlights; never large fills.
- **Tertiary (`#3D5A6C`)**: informational banners, lab insights, "later today".
- **Semantic Status**: `taken` (`#2E6B4F`), `snooze` (`#9A6416`), `skip` (`#5B5F5C`) and `emergency` (`#B3261E`) are reserved for clinical states and never used decoratively.

```yaml
colors:
  primary: "#1F4A3D"
  on-primary: "#FFFFFF"
  primary-container: "#2E5E4F"
  on-primary-container: "#DCEAE3"
  secondary: "#8A6A3E"
  on-secondary: "#FFFFFF"
  secondary-container: "#E9DCC4"
  on-secondary-container: "#4A3518"
  tertiary: "#3D5A6C"
  on-tertiary: "#FFFFFF"
  tertiary-container: "#55748A"
  on-tertiary-container: "#F6F9FB"
  error: "#B3261E"
  on-error: "#FFFFFF"
  error-container: "#F8E5E2"
  on-error-container: "#7A1712"
  background: "#F7F5F0"
  on-background: "#1A1C1B"
  surface-dim: "#D6D1C7"
  surface-bright: "#FBFAF7"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F2EFE9"
  surface-container: "#ECE8E1"
  surface-container-high: "#E5E1D9"
  surface-container-highest: "#DDD8CF"
  on-surface: "#1A1C1B"
  surface-variant: "#ECE8E1"
  on-surface-variant: "#5B5F5C"
  outline: "#8C908B"
  outline-variant: "#E3DFD7"
  taken: "#2E6B4F"
  on-taken: "#FFFFFF"
  taken-soft: "#E4EFE8"
  on-taken-soft: "#173D2B"
  snooze: "#9A6416"
  on-snooze: "#FFFFFF"
  snooze-soft: "#F6EEDD"
  on-snooze-soft: "#5C3B0B"
  skip: "#5B5F5C"
  skip-soft: "#ECE8E1"
  emergency: "#B3261E"
  on-emergency: "#FFFFFF"
  emergency-soft: "#F8E5E2"
  on-emergency-soft: "#6E130E"
  tint-sun: "#F4EEE1"
  on-tint-sun: "#6E5320"
  tint-peach: "#F4EBE5"
  on-tint-peach: "#7E4429"
  tint-sky: "#E9EEF1"
  on-tint-sky: "#2E4D60"
  tint-lilac: "#EEECF2"
  on-tint-lilac: "#4A4366"
  tint-mint: "#E7EFEA"
  on-tint-mint: "#1F4A3D"
  tint-rose: "#F4E9EB"
  on-tint-rose: "#7A3341"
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

Depth comes from **white cards on the ivory page** with a **1px hairline** (`outline-variant #E3DFD7`). Shadows are neutral and barely there (`rgba(26,28,27,0.04)` for cards); only floating chrome (the bottom tab bar, sheets and menus) lifts further (`0 8px 24px rgba(26,28,27,0.08)`). Headers are flat on the page: no coloured panels or wave edges.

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
- **Progress**: adherence rings sweep to their target on mount and loading bars use a soft shimmer during sync. Nothing decorative moves on its own.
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
