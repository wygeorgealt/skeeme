# Skeeme Maestro E2E Test Suite

Automated end-to-end simulator flows for Skeeme (`com.skeeme.app`) built with [Maestro](https://maestro.mobile.dev/).

## Prerequisites

1. Install the Maestro CLI (one-time setup on macOS):
   ```bash
   curl -Ls "https://get.maestro.mobile.dev" | bash
   ```
2. Boot your iOS Simulator (or Android Emulator) with the Skeeme development build installed (`com.skeeme.app`).

## Flows

| Flow file | What it simulates & verifies |
|---|---|
| [`01-guest-onboarding-and-walkthrough.yaml`](./01-guest-onboarding-and-walkthrough.yaml) | Fresh install (`clearState: true`) → Welcome → Name → Learning Goals → Explanation Style → Study Challenges → Daily Goal → Personalized Plan reveal → Skip Reminders → Guided `+` spotlight → First Note → First Spark (`Summary`) → Summary viewer (Notes/Mind Map + scroll) → Save Study Plan screen. |
| [`02-notes-spark-and-free-limits.yaml`](./02-notes-spark-and-free-limits.yaml) | Opens Create sheet → `New notes` → types title & body → verifies word counter (`N / 200 words`) → saves via 3D capsule → opens top-right **`Spark`** menu (`Summary`, `Quiz`, `Flashcards`) → tests bottom **`Image` \| `Doc`** Liquid Glass pill & Free feature-gate paywall. |
| [`03-daily-glow-full-loop.yaml`](./03-daily-glow-full-loop.yaml) | Simulates Daily Glow activities (`Generate summary` with floating scroll-blurred bottom buttons, `Create flashcards`) and returns to Home to verify `Your Daily Glow` progress (`1 / 3` → `3 / 3`) and Skeemy mascot transitions. |
| [`04-profile-settings-and-paywall.yaml`](./04-profile-settings-and-paywall.yaml) | Navigates to `Profile` → verifies `Study history`, `Daily goals`, and `Reminders` screens → triggers the Pro upgrade banner and verifies the Superwall paywall (`50% OFF FIRST YEAR`, Yearly/Monthly selector, `Restore purchases`). |

## Running the Flows

From `/Users/gcg/skeeme/student-app`:

```bash
# Run the full E2E suite in order
npm run test:e2e

# Or run individual flows
npm run test:e2e:onboarding
npm run test:e2e:notes
npm run test:e2e:glow
npm run test:e2e:profile
```
