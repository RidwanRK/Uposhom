---
name: "উপশম (Uposhom) — Botanical Emerald Care"
description: "A vibrant, tactile, and animated Bangla-first family healthcare design system pairing emerald green and warm amber-terracotta accents with rounded Bangla typography and joyful micro-interactions."
---

# উপশম (Uposhom) — Botanical Emerald Care Design System

## Overview

**উপশম (Uposhom)** is a Bangla-first personal and family medication and healthcare companion built for mobile caregivers, elderly dependents, and local pharmacies in Bangladesh. Leaving behind sterile, flat clinical templates, this **Botanical Emerald Care** redesign pairs trustworthy **Emerald Green** (`#00614F` / `#0D7C66`) with warm **Amber-Terracotta** accents, crisp botanical mist surfaces, colorful meal-time and family-member pastel tiles, and tactile **28px squircle** cards. Every interaction feels alive and reassuring—featuring animated adherence rings, shimmer/progress loading bars, morphing dose status pills, pulsing caregiver alerts, and spring-press feedback—while preserving **56px+ elderly-friendly touch targets** and high-contrast light-mode readability.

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

A three-family pairing balances warm Bangla friendliness with crisp clinical legibility:
- **Baloo Da 2** (`headline`): Rounded, joyful Bengali display letterforms for greetings, screen titles, and section headers.
- **Hind Siliguri** (`body`): Generous x-height and clean matra rendering (`1.45x` line-height) for medication names, instructions, and UI labels.
- **JetBrains Mono** (`mono`): Tabular numerals for countdown timers, dosage strengths, adherence percentages, and lab metrics.

```yaml
typography:
  display-lg:
    fontFamily: "Baloo Da 2"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Baloo Da 2"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Baloo Da 2"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Baloo Da 2"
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
    fontFamily: "JetBrains Mono"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
  mono-sm:
    fontFamily: "JetBrains Mono"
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

Hierarchy relies on **tonal surface stepping** (`background #F6FAF7` -> `surface-container-low #F0F5F1` -> `surface-container-lowest #FFFFFF`) paired with **1.5px soft tinted borders** (`outline-variant`) and emerald-tinted ambient shadows (`rgba(0, 97, 79, 0.08)`). Interactive floating chrome (the bottom `TabBar` dock and sticky `ActionBar`) rises cleanly above scrolling cards with a deeper emerald shadow (`0 12px 28px -6px rgba(0, 97, 79, 0.18)`).

## Shapes

**Tactile Squircle** geometry eliminates harsh 90-degree corners: primary cards use `28px` (`xl`) super-elliptical radii, nested tiles and input fields use `16px` (`md`)–`20px` (`lg`), and buttons, status pills, progress bars, and the floating navigation dock use full `9999px` (`full`) capsules.

```yaml
rounded:
  sm: 12px
  DEFAULT: 16px
  md: 16px
  lg: 20px
  xl: 28px
  full: 9999px
```

## Motion & Micro-interaction

Motion makes healthcare feel attentive and alive without overwhelming the user:
- **Animated Wave & Progress**: Hero headers feature subtle organic wave motion, adherence rings smoothly sweep to their target percentage on mount, and top/inline loading bars use a smooth shimmer sweep during sync or refresh.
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

- **Tone**: Warm, encouraging, and crystal-clear—speaking like a caring family doctor in plain Bangla (`সহজ বাংলা`) with bilingual English sub-labels for drug generics and clinical terms.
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
