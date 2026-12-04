# Skeeme Core Project Memory

Last compiled: 2026-12-03

This is the project handoff document for future agents and contributors. It records
the main architecture, durable product/engineering decisions, completed work known
from the repository and session history, and items whose current status still needs
verification. Treat source code and live provider dashboards as authoritative when
they disagree with this document.

**Keep this file current:** at the end of each repository engineering task, update
the current-state and open-items sections and add a concise entry under
[Recent engineering history](#recent-engineering-history). Record files changed
and validation actually performed. Never record credentials, tokens, private keys,
or full environment-file contents.

## Product at a glance

Skeeme is an AI-powered study companion for students. The product brings study
materials, explanations, practice, revision, and progress into one workflow. The
main mobile features include:

- Scan or upload questions and request step-by-step AI explanations.
- AI tutor chat code remains in the app, but its screen is currently hidden from
  navigation.
- Generate quizzes and flashcards from topics or study materials.
- Study flashcards with review tracking and spaced repetition.
- Summarize documents and export study materials.
- Track streaks, rewards, exams, and study progress.
- Use a Free plan for core study tools and Pro for higher daily usage limits.

Product and marketing guardrails are in [PRODUCT.md](./PRODUCT.md): the service is
for users 13+, do not claim unverified academic outcomes or testimonials, and be
clear that submitted study material is sent to AI providers. The design system in
[DESIGN.md](./DESIGN.md) describes the public website; it is not a mandate to make
the mobile UI look like the website.

## Repository map

| Path | Role | Notes |
|---|---|---|
| [`student-app/`](./student-app/) | Student mobile app | Expo / React Native; primary client. Start with [`student-app/README.md`](./student-app/README.md). |
| [`superwall/`](./superwall/) | Code-first Superwall paywalls | React mini-app surfaces (`paywalls/pro` fullscreen, `paywalls/onboarding-trial` fullscreen, `paywalls/feature-gate` drawer) pushed via `superwall` CLI to iOS app `47457`. |
| [`skeeme-go/`](./skeeme-go/) | Primary API backend | Go service, deployed at `https://skeeme.brimble.app`; start with [`skeeme-go/README.md`](./skeeme-go/README.md). |
| [`ai-service/`](./ai-service/) | Separate Node/Express AI service | Contains scan, quiz, and flashcard routes. Its current production role relative to the Go API must be verified before changing routing. |
| [`web/`](./web/) | Public website | Static Firebase Hosting site with a Firebase Functions contact endpoint. |
| [`skeeme-logger/`](./skeeme-logger/) | Log dashboard/service | Socket.IO dashboard and in-memory recent-log ingest service; inspect before relying on it for durable logs. |
| [`_dump/`](./_dump/) | Legacy Laravel application snapshot | The Go service retains Laravel Sanctum token compatibility. Do not assume the dump is the production backend. |
| [`Skeeme Admin.xcworkspace`](./Skeeme%20Admin.xcworkspace/) | Xcode workspace | Purpose and current build/release status have not been fully reviewed. |
| [`PRODUCT.md`](./PRODUCT.md) | Product/marketing constraints | Website-focused product facts and messaging limits. |
| [`STORYLINE.md`](./STORYLINE.md) | App storyline & mascot narrative | Brief narrative of Skeemy, the Capture → Spark → Daily Glow loop, and first-time user arc. |
| [`DESIGN.md`](./DESIGN.md) | Website design system | "Annotated Study Guide"; mobile may keep native platform styling. |

The root [README.md](./README.md) is a short product overview. This file is the
cross-repository handoff; component-specific setup remains in each subproject's
README.

## Mobile app

### Stack and structure

- Expo SDK 58, React Native 0.88.1, React 19.3, TypeScript.
- Expo Router file-based routes; NativeWind/Tailwind, Reanimated and Moti.
- Zustand auth/user state, TanStack Query for server state, Axios-based API client.
- KaTeX / markdown rendering for math and explanations.
- Native integrations include camera and image picker, notifications, secure
  storage, PDF export/sharing, RevenueCat, Superwall, PostHog, and Google sign-in.
- The onboarding account handoff supports Google and Apple provider sign-in,
  plus email signup and existing-account login; onboarding answers are persisted
  to the signed-in account before local onboarding data is cleared.
- The app uses the Go API by default:
  `https://skeeme.brimble.app/api/v2/student/`.

Important locations:

- `student-app/app/`: screens and Expo Router routes.
- `student-app/app/(onboarding)/`: auth selection and learning-preference onboarding.
- `student-app/app/(drawer)/(tabs)/`: Home, Library, and Profile are visible tabs;
  Create opens a separate action sheet, and Chat and retained History routes are
  hidden from app navigation.
- `student-app/components/`: reusable UI, quiz and flashcard views.
- `student-app/hooks/`: student and app hooks.
- `student-app/lib/api.ts`: API client and network behavior.
- `student-app/lib/aiStream.ts`: SSE streaming.
- `student-app/lib/monetization.tsx`: Superwall integration/provider.
- `student-app/lib/revenuecat.ts`: RevenueCat SDK initialization and purchase helpers.
- `student-app/lib/offlineSaved.ts`: local quiz/deck saves and validation.
- `student-app/store/authStore.ts`: authentication and user state.

### Navigation and visual direction

The mobile app uses Expo Router tabs and native stack headers. Home, Library,
and Profile sit in a floating, borderless pill with a BlurView confined to the
pill; its blur strengthens when the selected tab's content is scrolled. Create
is a separate blue circular action that opens the create sheet, with no
full-width rectangle behind the controls. Chat and History routes remain in
the code but are hidden from app navigation; quiz and flashcard history
persistence continues. Other screens remain stack routes.
Route-group names are not URL segments, so validate deep links and redirects
after route-file moves.

`expo-glass-effect` is a direct dependency. `components/ui/Glass.tsx` centralizes
Liquid Glass availability checks and solid fallbacks. Glass is intended for
appropriate control-layer surfaces, not content cards or forms. The design
direction is native-first, accessible, and restrained; do not simulate glass with
decorative blur/rims where the OS control is appropriate. The app has an iOS-first
SF Symbols mapping through `components/ui/Icon.tsx`, with Lucide fallback for
non-iOS and unmapped icons. Symbol coverage and device-level visual validation are
not complete.

The Learning Plan dashboard, bottom navigation, and Create sheet use Kubai
icons through `components/ui/KubaiNativeIcon.tsx`. Since `kubai-icons-react`
renders browser DOM, native screens use the static `kubai-icons` SVG data with
`react-native-svg`; onboarding, login, and welcome screens remain unchanged.
The detached Create Plus stays Lucide because no Kubai standalone match was a
good fit.

The auth selection screen holds the static blue `#0057B8` and yellow `#FFDF00`
theme shown in the user's simulator screenshot. Its bottom-aligned, narrower
"Get started" button is yellow with blue text, and the text-only "Already have
an account? Log in" link sits below it and opens `/login`. Allo Regular, Medium,
Bold, and Black replace Satoshi across app-owned text. iOS and Android use
bundled static OTF faces; web uses Allo's variable WOFF2 from `allo-font`.
Shared `Text` and `TextInput` wrappers map native weights and NativeWind
classes to static faces, and preserve variable weights on web. Explicit display
families and monospaced math remain supported. Above the CTA, “Turn pages into”
uses Allo Bold at 32/40 in yellow. “BRIGHT IDEAS” stays in Bungee Regular at
40, also in yellow; the headline and page no longer cycle colors or fonts. The
four added display fonts use the SIL Open Font License, with license files
alongside the assets. The headline group has a 36-point gap above the CTA. A
centered,
flexible hero stage above the headline hosts Lumi's looping enthusiastic
scribbling animation. It uses the Masko React Native player with HEVC on iOS
and stacked MP4 on Android, and shows its still frame when Reduce Motion is
enabled. The current auth-select JSX does not render a legal notice.
The “Get started” CTA opens a seven-step learning-preference flow: learning
goals, explanation preferences, study challenges, daily goal, a personalized
summary, and optional reminders, following the auth-selection welcome screen.
Answers persist while navigating backward, and the summary only includes
selected preferences. Registration follows onboarding through the existing
signup flow; registration and authenticated onboarding save answers under
`ai_preferences.onboarding_answers`. Reminder permission is requested only
after an explicit time selection and opt-in action. Users who skip or decline
reminders do not receive a permission prompt. The onboarding routes use shared
progress, question, and choice components with per-screen layouts. Question lists
and the personalized result reserve trailing scroll space so the final option or
content does not sit against the fixed lower action area or screen edge. The top
progress track is 75% of header content width (capped at 300 points) and is
centered independently of the Back button. The onboarding voice treats Skeemy
as a study companion, using first-person
questions where natural. Explanation preferences use the prompt “How would you
like me to explain things?” and four choices with supporting descriptions.
Previously saved step-by-step preferences remain readable in the personalized
summary. Selecting an answer on the first three question screens replaces
Skeemy's prompt with a choice-specific typed reply before advancing; daily-goal
selection advances to the summary from the explicit Continue button. Answers
remain selectable after returning with Back. Onboarding screens use native fades;
question prompts type once before their options softly reveal. Completed
entrances are remembered for the current app session, so returning to a step
does not replay the sequence. Reduced Motion skips typing and uses a brief fade.
The option list stays in layout while hidden to keep the mascot and question
stationary. Question screens use the animated mascot player and the native
platform-default stack transition rather than fading in. Platform-specific
mascot clips are bundled for the quietly writing onboarding animation, the
enthusiastic auth-selection animation, and the splash animation where Skeemy
peacefully opens his eyes. Choosing a daily study duration opens the
personalized study plan screen with the supplied lights-up animation. The
5.167-second clip is paused at 5.14 seconds, near its end. On screen entry, a
custom three-stage loader reads “Shedding light on your goals...”,
“Finding your brightest approach”, and “Setting your daily rhythm”; one
progress bar is visible at a time, without subtext. It fills in 4.2 seconds
(about 1.4 seconds per stage), reaching 100% before 4.5 seconds. The active
label uses primary text; inactive labels use readable secondary text. The
32/39 Allo Black heading and yellow progress/completion accents remain. The bar
stays full through the 860 ms final-pose hold. Skeemy then rises and shrinks as
the plan card slides into view on the same screen. The onboarding progress bar
and Continue button return after the card settles, while Back stays available
throughout; Back on the plan dismisses directly to the daily-goal picker.
Reduced Motion skips the loader and choreography and shows the
completed profile state. The latest timing and visual changes still need a
Simulator check. The startup splash uses the auth screen's blue (`#0057B8`) and stays visible for
5.2 seconds to give the animation time to
play. The revealed plan presents the user's learning goal, challenge,
explanation preference, and daily target as one concise conversational
summary selected from a local response bank. The bank is available immediately
and works offline; no live AI request is made during onboarding. The action
reads “Let’s do this!” with a right-arrow icon.
The daily-goal question asks “How long can we study for?” and uses a large,
vertically snapping carousel for 1–20 minutes, defaulting to 10 when there is no
supported saved value. The selected number and unit render inline to prevent
the unit wrapping below the number. A separate Continue action saves the
selected duration and opens the personalized plan. Summary copy handles one
minute as singular; saved legacy 30-minute and flexible answers remain
supported but are no longer offered in the picker. The carousel was reviewed
in the iPhone 17 Simulator; a final post-fix capture and gesture feel-check
remain open.

Before the first learning question, a name screen types “Hey, I'm Skeemy.
What's your name?” and waits for a non-empty first name. Continue saves it in
local onboarding data, replays the bundled name-wave animation while typing
“Nice to meet you, [name]!”, then advances to the first question. The clip is
restarted with an explicit Masko reset/play when the greeting begins, then
paused after 1.8 seconds rather than looping. The first name is sent with email
signup and social account creation.

After reminders, the completed plan is kept locally while the user creates or
signs into an account on the “Save your study plan” screen. Google uses the
existing native sign-in helper and browser Google Identity Services; Apple
identity tokens are verified by the Go API against Apple's signing keys. The
signed-in onboarding payload is saved before local answers are cleared. The
screen uses the supplied “Study Glow” Masko canvas via the official
`@masko/player-react-native` player. `EXPO_PUBLIC_MASKO_STUDY_GLOW_URL` is set
through local or build environment configuration; no account-level Masko API
key or delivery URL credential is kept in tracked source. `StudyGlowMascot`
loads the released runtime graph for control discovery and mounts the URL player
in a fixed-size viewport with a poster fallback. The graph starts at Idle and
loops Idle, Reading, Encourages, and Celebrates. Its released boolean inputs
are `behavior::focus` (Idle to Reading), `action::encourage` (Idle to Encourages
and back to Idle when false), and `behavior::celebrate` (Encourages to
Celebrates); Celebrates returns to Encourages after one loop. App features
control it through `skeemy.idle()`, `skeemy.read()`, `skeemy.encourage()`, and
`skeemy.celebrate()` from `@/lib/skeemyController`, without using the player
handle. Player and graph are attached per mascot mount, with queued mode
requests and poster fallbacks for loading, errors, and reduced motion. Masko
`autoPlay` starts the initial Idle self-loop; the controller leaves that loop
uninterrupted and uses reset/play only for requested state transitions. The Home
dashboard uses this mascot in a fixed responsive stage above Daily Brightness.
Daily Brightness tracks one Notes, Quizzes, and Flashcards completion per user
and timezone-local date in PostgreSQL. The database primary key enforces one
completion per category per day; historical rows remain available while the
today endpoint naturally switches records at local midnight. Only successful
summary generation, quiz-history persistence, and completed flashcard-session
events insert tracker rows. The Mascot maps 0–1 completions to the running Idle
loop, 2 to Encourages, and the newly inserted third category to one celebration;
the graph then returns to Encourages without changing the stored 3/3. Refreshes
and later logins settle on Encourages and do not replay celebration. The auth
choices are full-width Apple, Google, and email buttons with distinct visual
hierarchy. Apple Sign-In
requires an iOS native build with the Apple authentication module and Sign in
with Apple capability enabled. Normal startup routing is unchanged.

The user explicitly prefers:

- Native iOS controls and navigation where practical.
- Liquid Glass only for controls/floating control surfaces, with Android and
  accessibility fallbacks.
- Spacious, sufficiently large navigation targets.
- Preserving app behavior and Android behavior during iOS-specific work.

### Dashboard architecture and design philosophy

#### 1. Design philosophy
The dashboard functions as the student's personal study workspace, guided by three core principles:
- **Clarity:** Students immediately understand where to go and what to do without cognitive overload.
- **Continuity:** Students resume exactly where they left off across notes, summaries, flashcards, or quizzes.
- **Companionship:** Skeemy brings warmth and life to the workspace without competing with the actual study material.

Visual identity and palette:
- **Primary:** `#0755B5` (deep workspace blue reserved for important actions and primary focus)
- **Accent:** `#FFD500` (yellow highlight used sparingly for focal moments)
- **Surface:** `#F7F9FC` (calm, light grey/white workspace backgrounds; distinct from onboarding, which is allowed to be visually bold, whereas the dashboard is calmer and sustainable over hundreds of visits)
- **Text:** `#202B3C` (high-contrast dark slate text)
- Home labels and supporting copy use the dark text color rather than grey.

#### 2. Four-tab permanent navigation structure
The application's permanent primary navigation structure consists of four bottom tabs:
1. **Home:** Personal dashboard, recent activity, study overview, and learning rhythm.
2. **Library:** Comprehensive repository of all student notes, uploads, summaries, flashcards, and quizzes.
3. **Create:** Central action trigger that opens a native bottom sheet rather than navigating to a separate screen:
   - *New notes* (Start writing ideas)
   - *Upload material* (Bring in study documents)
   - *Generate summary* (Understand material faster)
   - *Create flashcards* (Build revision decks)
   - *Create a quiz* (Challenge understanding)
4. **Profile:** Account management, study preferences, daily goals, and application settings.

*Study Planner placement:* Not a standalone 5th tab. Upcoming scheduled study sessions are previewed directly on the Home dashboard with a direct link to the full planner, and study goals/scheduling remain accessible via Profile.

#### 3. Dashboard layout & section breakdown
The Home screen follows this hierarchy:
1. **Learning Plan header:** Screen title and an ellipsis options icon that
   currently opens Profile.
2. **Three direct destinations:** My Notes opens the notes filter, My Quizzes
   opens the quiz filter, and My Streaks opens the streak detail. Each card
   shows one Kubai icon and its title, without a subtitle or extra arrow; taps
   use a 120ms scale response, disabled when Reduce Motion is enabled.
3. **Weekly progress:** Active study days out of seven, derived only from
   available account activity data; do not invent percentages or counts.
4. **Learning activity:** A seven-day chart based on the account's activity
   points, with an explicit empty state when data is unavailable.
The screen uses the Skeeme blue, yellow, and surface palette, with dark ink for
all labels and supporting text.

### Mobile functionality and service boundaries

- Auth includes email/password, OTP verification, Google OAuth, and account
  recovery. The Go backend accepts Laravel Sanctum-compatible tokens.
- AI scan/chat and generated study content are backend/provider features; don't
  put model-provider secrets in the mobile client.
- Offline saved quizzes/decks are local copies, distinct from server history.
  Saving should fail visibly if content cannot be fetched, validated, or written;
  never report an empty copy as successfully saved.
- Flashcard session recording is also used for study-streak and daily-goal state.
  The backend is the source of truth for the persisted streak.
- Product and subscription UI must agree with the store product's actual terms.
  A client-side trial switch cannot override App Store introductory-offer
  eligibility.
- AI feature access is authorized by server-side daily plan quotas; never rely
  on client-side checks to enforce Free or Pro limits.

## Go API backend

`skeeme-go/` is the primary backend. It is a Go 1.25 module using Chi HTTP
routing, PostgreSQL (`sqlx`/`lib/pq`), Redis, and structured internal packages.
Main areas include:

- `cmd/api/`: HTTP server and maintenance CLI entry point.
- `internal/handlers/`: auth, AI, quizzes, flashcards, streaks, billing, referrals,
  file extraction, and other HTTP handlers.
- `internal/ai/`: provider clients and AI routing.
- `internal/usage/`: server-side daily AI quotas and request reservations.
- `internal/credits/`: legacy credit accounting retained for compatibility/admin
  tooling; it is no longer the student-facing AI authorization model.
- `internal/db/`, `internal/cache/`: PostgreSQL and Redis.
- `internal/auth/`, `internal/middleware/`: token checks and request middleware.
- `internal/jobs/`: cleanup, backups, streak reset, and AI health checks.
- `migrations/`: reference database schema.

The API includes daily AI usage reservations, RevenueCat and Paystack webhooks,
an AI provider switchboard, and background scheduling. Backups use S3-compatible
Cloudflare R2 configuration. Production URLs and API route overview are in the Go
README; check the current handler/router code before relying on any individual
endpoint detail.

### AI/OCR provider behavior

- Main generation supports DeepSeek and Anthropic, with runtime provider selection
  documented in the Go README.
- OCR supports RapidAPI Best OCR, Replicate DeepSeek OCR, and Google Cloud Vision.
  `OCR_PROVIDER` explicitly selects the active provider; when unset, configuration
  prefers RapidAPI, then Replicate, then Google Cloud Vision.
- RapidAPI uses the `best-ocr-api.p.rapidapi.com/parse/image` multipart endpoint
  and `RAPIDAPI_API_KEY`, which must remain a backend-only secret. Google Cloud
  Vision remains selectable with `OCR_PROVIDER=google_vision`.
- The Replicate client uses the predictions API, handles immediate and polled
  results, and uploads larger files through the Replicate file API. Current source
  recognizes both `succeeded` and `successful` statuses and uses the `content`
  multipart field.
- Replicate is usage-priced, and images/documents sent for OCR are transferred to
  that provider. Keep its token server-side only.
- A Replicate token was previously exposed in chat. Whether it was revoked and a
  replacement configured in Brimble was not verified. Treat that token as
  compromised; never reuse, request, or write it into this repository.

`ai-service/` is a separate Express/TypeScript service with scan, quiz, and
flashcard routes. Its production traffic relationship to the Go service is not
confirmed. Check deployment and client URLs before editing either service.

## Web and auxiliary services

- `web/` hosts the public website through Firebase Hosting. Its `functions/`
  directory has the `send-contact` function. `PRODUCT.md` and `DESIGN.md` are
  website-facing guides.
- `skeeme-logger/` ingests logs at `/ingest`, broadcasts through Socket.IO, and
  keeps only the last 500 entries in process memory. Do not assume it is a
  production-grade or persistent observability platform.
- `_dump/` appears to be a Laravel-era snapshot. The active Go service's
  Sanctum-compatible authentication exists to support legacy tokens; determine
  data ownership/migration before changing database or auth behavior.

## Monetization and provider configuration

### Free-to-Pro daily usage policy

The approved product model removes student-facing credits and top-ups. The app
uses daily server-enforced quotas (UTC reset) shared by the Go AI handlers and
the separate Node AI service:

| Feature | Free per day | Pro per day |
|---|---:|---:|
| Tutor chat requests | 2 | 200 |
| Scan and solve | 1 | 30 |
| Quiz generations | 1 (up to 10 questions) | 30 |
| Flashcard-set generations | 1 (up to 10 cards) | 30 |
| Study summaries | 1 | 30 |

These are request/generation counts, not counts of individual quiz questions or
flashcards. The app shows a plan-limit modal for a `429` response with code
`daily_limit_reached`. Ads are deferred; do not add an ad SDK without a separate
product decision. Current subscription prices remain unchanged.

The Go API applies numbered SQL migrations automatically at startup using the
embedded runner in `skeeme-go/migrations/migrate.go`; it tracks applied versions
in `skeeme_schema_migrations` and takes a PostgreSQL advisory lock. The
`001_schema.sql` file is reference-only and is deliberately skipped. This runner
was added after production logs confirmed `002_daily_ai_usage.sql` had not run;
the first restart after deployment applies its idempotent quota-table DDL before
the API accepts requests. Student-facing credit screens/routes and signup/reward
credit grants have been removed, while legacy database fields and admin credit
tooling remain for compatibility. Request idempotency records older than 30
days are pruned by the backend scheduler/cleanup command; daily usage totals are
retained.

### Product decisions

- iOS bundle ID / Android package: `com.skeeme.app`.
- Pro entitlement identifier used by app logic: `pro`.
- Apple monthly SKU: `com.skeeme.app.pro_monthly`, $6.99/month, 7-day introductory
  free trial (US base terms).
- Apple yearly SKU: `com.skeeme.app.pro_yearly`, $34.99/year, no introductory
  trial (US base terms).
- The intended subscription group is “Skeeme Plans.” Pricing varies by storefront.
- RevenueCat remains the purchase processor; Superwall is used for paywall
  presentation. Do not create a duplicate Pro entitlement or change the billing
  provider without the user's explicit direction.
- Android should remain unchanged during iOS campaign/product work unless asked.

### Superwall state and caution

Last verified dashboard state on 2026-11-08:

- Superwall project `24476`; iOS app `47457`; Android app `47458`.
- iOS upgrade placement `upgrade_trigger` routes to the iOS upgrade paywall
  (paywall `287634`).
- iOS onboarding placement `onboarding_trigger` routes to the iOS onboarding
  paywall (paywall `287635`).
- The upgrade paywall `287634` is published. Both `upgrade_trigger` and
  `onboarding_trigger` currently route to it.
- The iOS yearly discount paywall `290222` is published (version 5) and bound to
  `com.skeeme.app.pro_yearly`. Its Apple introductory offer is pay up front for
  one year: $17.49 in the US, then the existing $34.99 annual renewal. Apple
  equalizes the offer across the 175 territories where the product is available.
  The monthly 7-day intro offer is in the same subscription group; customers who
  used it cannot use the annual intro offer.
- Campaign `117415` uses `upgrade_discount_trigger`; its placement and no-active-Pro
  audience are enabled, with paywall `290222` as the 100% treatment. The app code
  samples 50% of genuine iOS upgrade-paywall dismissals into this placement, so
  the app build containing that code must ship before users can trigger it.
- App Store Connect currently reports both subscription products as
  `READY_TO_SUBMIT`. Verify their submission/review status before expecting the
  annual offer to be available for live purchases.

This is a historical snapshot; verify in the Superwall dashboard before changing
or diagnosing live behavior. `PlacementNotFound` had been reported from app
runtime even though dashboard routes appeared correct. A later simulator screenshot
showed the paywall itself displaying.

On 2026-11-08, the iOS simulator dev client loaded the Superwall native module,
but tapping Upgrade emitted `Trying to present paywall without the Superwall
config.` The local iOS public key was verified to match app `47457`. After the
user restarted Metro with `--dev-client --clear` and fully relaunched the
simulator app, they reported that both paywalls worked. The exact cause was not
confirmed. Metro's package `exports` fallback warning and RevenueCat's
`Purchases-LogHandlerEvent` warnings did not establish the cause.

The free-trial switch on paywall `287634` changes UI state only; it cannot change
Apple's subscription offer or a user's eligibility. Its editor changes were
published on 2026-11-08. The Android discount editor preview showed $9.74/year
(50% off $19.49), while the configured Play Store promotional yearly product is
$7.49/year; verify this price/copy mismatch before relying on the Android offer.
No Android paywall or product was changed during the iOS discount work.

## iOS build and TestFlight

Current mobile config at last inspection:

- App version `1.2.5`, iOS build number `6`.
- EAS profiles: `development`, `preview`, and `production`; production includes
  public app configuration for the backend, Superwall, and RevenueCat.
- Do not copy key values from `eas.json`, `.env`, or EAS output into docs/issues.
  Public SDK keys still should be kept out of unnecessary logs and documentation;
  server/private credentials must never be embedded in the app.
- There is no configured iOS `submit.production` profile in `eas.json`; first
  App Store Connect submission may prompt for upload configuration.

The first EAS iOS production build failed at CocoaPods installation because the
Swift pod `AppCheckCore` required module maps for `GoogleUtilities` and
`RecaptchaInterop`. `student-app/app.json` was amended via `expo-build-properties`
`ios.extraPods` to enable modular headers for both. Expo config resolution verified
the entries, but no successful EAS build or TestFlight upload was confirmed
afterward.

Usual commands:

```bash
cd student-app
npx expo start --dev-client
npx tsc --noEmit
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --latest
```

Before another App Store upload, confirm the build number exceeds the last
uploaded build. EAS build, App Store Connect upload, processing, compliance, and
tester distribution are separate steps. No completed TestFlight release is
confirmed in this project memory.

## Significant engineering work known from prior tasks

This is a durable summary, not an exhaustive Git log. Use `git log` and the
relevant source/tests for exact diffs.

### Navigation, accessibility, and icon work

- Introduced the shared Liquid Glass wrapper and moved toward native tabs and stack
  headers while preserving route behavior.
- Fixed sizing/spacing issues in shared navigation controls and removed duplicate
  back-button rendering.
- Added Android/non-supported-iOS solid fallbacks and accessibility-aware glass
  behavior.
- Introduced iOS SF Symbols through the shared icon abstraction and adjusted
  selected onboarding/home/history/quiz/flashcard surfaces.
- Adjusted global retry/network handling after a modal could remain open due to
  stale reachability state.
- Full visual validation across every migrated screen has not been confirmed.

### Flashcards, streaks, and daily goal

- Added flashcard counts to the deck-list response after History showed zero cards.
- Corrected the flashcard-session payload to send `flashcard_deck_id`.
- Added transactional streak updates when recording a study session and exposed
  streak information to the client.
- Changed milestone celebration to wait for the persisted server result instead
  of predicting a streak on the client.
- Based daily flashcard task completion on recorded sessions rather than deck
  creation/update dates; fixed visible daily-goal progress fill.

### History, quiz reports, and study text

- Refined History cards and quiz-report controls/content, including bookmark
  affordances and simplified score/review presentation.
- Added shared topic title formatting: title-case words while preserving “of,”
  “and,” “or,” and “in” in lowercase and retaining all-caps acronyms.

### Reliable offline saves

- Strengthened offline quiz/deck saves with required-content validation, surfaced
  storage errors, write-then-read verification, and failure messages instead of
  success-shaped empty saves.
- Expanded saved question metadata and made the saved quiz reader recognize
  `question_type` when `type` is absent.
- Latest offline-save changes were not yet revalidated in the last recorded
  session; rerun TypeScript checks and test representative quiz/deck saves before
  treating the guarantee as fully verified.

### OCR and chat retry

- Added the Replicate OCR integration and tests; later corrected its community
  model API path/version, upload schema, and terminal-success handling.
- Earlier Go tests, race tests, and `go vet` passed on the integration at recorded
  checkpoints. The current backend source should be the authority for later fixes.
- Changed chat retry behavior to reuse the existing user turn/image instead of
  appending duplicate prompt content.

## Current follow-ups (verify before acting)

1. **Daily quotas rollout:** apply `skeeme-go/migrations/002_daily_ai_usage.sql`
   to the target database before deploying the Go API/AI service. Confirm the
   deployed Node AI service's `GO_API_URL` points to the Go API root, `/api`, or
   `/api/v2`; its client normalizes these to the `/api/v2/internal/ai` routes.
   Update Superwall paywall copy to describe the actual daily fair-use limits,
   since editor/dashboard copy is not part of this repository.
2. **TestFlight:** rerun the production iOS EAS build after the modular-header
   change. If it succeeds, submit and complete App Store Connect processing and
   tester setup. No successful build/upload is recorded.
3. **Superwall editor:** verify the switch/CTA edits were saved and published.
   Resolve the stale missing Play Store `primary` product on the iOS paywall and
   test the actual simulator purchase flow.
4. **Paywall runtime:** recheck whether `PlacementNotFound` still occurs; prior
   dashboard state and simulator state were not enough to establish a complete
   end-to-end fix.
5. **Replicate:** verify the exposed token was revoked and a replacement is set
   privately in Brimble; do not ask for it in chat. Confirm deployment and budget.
6. **Offline saves:** rerun `cd student-app && npx tsc --noEmit` and focused tests
   for full quiz/deck fetch, validation, persistence, offline reopen, and error
   handling after the latest code changes.
7. **Visual migration:** smoke-test the pill-shaped BlurView (including its
   scroll state), Learning Plan home layout, separate Create action, native
   headers, route redirects, flashcard back behavior, streak modal presentation,
   and accessibility settings on a simulator/device.
   The auth selection's bottom CTA/account link, onboarding header spacing,
   mascot, and static blue/yellow auth theme were checked on the current iPhone
   17 simulator after a native dev-client rebuild. Metro's nested encoded font
   path caused the iOS dev-client `ENOENT`; the new asset plugin rewrites local
   TTFs to direct asset paths. The current Learning Plan and its empty-data
   states rendered in the iPhone 17 simulator with the Kubai icons visible;
   Simulator I/O errors prevented opening the Create sheet or verifying
   Notes/Quizzes navigation. The latest card-motion update initially hit an
   unsupported Reanimated timing string, now corrected to `ease-out`; a
   subsequent screenshot showed the final card layout. Simulator tap calls
   still return I/O errors, so press feedback and navigation remain unverified.
   Remaining migration checks are open.
8. **SwiftUI:** SwiftUI migration was discussed only. The current mobile app is
   Expo/React Native; no SwiftUI rewrite was started or approved.
9. **Auth mascot:** replace the current “Idle → Wakes” test clip with the final
   mascot asset/direction when the user provides it.
10. **Onboarding verification:** verify selected states, name-entry/greeting
    back-navigation and one-shot wave, choice-specific reply timing, summary,
    reminder paths, the three-stage personalized-plan loader, Save your study
    plan mascot playback, Google/Apple auth, and post-auth answer persistence on
    an iPhone 17 Simulator. The save screen groups the mascot and copy above a
    bottom-aligned provider section; the first live pose clip sets
    `behavior::focus` instantly to start the Idle-to-Reading edge. The supplied
    graph already loops Reading without another trigger. TypeScript, focused
    ESLint, and iOS export pass. The Simulator accessibility tree exposes Apple,
    but its screenshot did not show the updated button styling or mascot
    animation; refresh the native bundle and recheck when the Simulator is not
    in active use. Native provider flows remain untested. The centered,
    shortened progress track was checked on the current iPhone 17 Simulator.
    A development-only button below “Get started” on auth selection now opens
    Save Your Study Plan directly; verify it in the current Metro session. The
    Settings screen's Study Reminders switch remains local-only.
11. **Apple OAuth deployment:** verify the deployed Go API has outbound access
    to Apple's signing-key endpoint and configure `APPLE_CLIENT_IDS` if Apple
    identity tokens use client IDs beyond the app bundle identifier.

## Development and validation

Mobile:

```bash
cd student-app
npm install
npx expo start --dev-client
npx tsc --noEmit
npx expo lint
```

Backend:

```bash
cd skeeme-go
go test ./...
go test -race ./internal/ai ./internal/handlers
go vet ./...
```

Go was installed for the developer's macOS environment during prior work; an
automation shell previously needed `/usr/local/go/bin` added to `PATH`. ESLint
has produced existing violations in large screens, so report whether a lint issue
is pre-existing rather than silently broadening scope.

## Working-tree and security rules

- The repository is often dirty. Inspect `git status` before edits and preserve
  user changes; don't reset, checkout, or clean unrelated files.
- Never commit `.env` files, API keys, OAuth secrets, signing credentials, Apple
  keys, RevenueCat secret keys, or the Replicate token. Don't print them in logs or
  documentation. Use platform secret stores for server credentials.
- Public SDK keys may be required in app configuration, but still must not be
  copied into this memory or exposed unnecessarily.
- Be explicit about provider costs and third-party transfer of student study
  content, especially for OCR/model changes.
- Keep account/dashboard actions scoped to the user's request; verify live state
  rather than trusting old IDs or historical notes.
- For any release or subscription change, distinguish local configuration,
  dashboard state, build success, App Store processing, and actual tester
  availability.

## Recent engineering history

Add one short dated entry after each engineering task. Include the user goal,
important files/areas changed, exact validation performed, and any remaining
action. Do not include unrelated personal information or secrets.

### 2026-12-04 — Add MIT License Across Repository

- **MIT License (`LICENSE`, `README.md`, `package.json` manifests):** Added the OSI MIT License at the repo root (`Copyright (c) 2026 Skeeme`), added a `## License` section linking `./LICENSE` in `README.md`, and set `"license": "MIT"` in `student-app/package.json`, `ai-service/package.json`, `superwall/package.json`, `web/functions/package.json`, `skeeme-logger/package.json` (updated from `ISC`), and `skeeme-logger/frontend/package.json`.
- **Validation:** Parsed all 6 updated `package.json` files via Node (`JSON.parse`) confirming `license === "MIT"` and ran `git diff --check` cleanly.

### 2026-12-03 — SemVer + Interactive iOS Ship Version Bumper

- **Interactive SemVer version bumper (`student-app/scripts/bump-version.js`, `student-app/package.json`):** Updated `bump-version.js` to support `build` (keeps `X.Y.Z`, bumps iOS `buildNumber` +1 and Android `versionCode` +1), `patch` (`X.Y.(Z+1)` + build +1), `minor` (`X.(Y+1).0` + build +1), `major` (`(X+1).0.0` + build +1), `--dry-run`, and `--interactive` TTY prompt (canceling on `q`/`SIGINT` so chained `&& eas build` aborts safely). Added `bump:build`, `bump:patch`, `bump:minor`, `bump:major` scripts and wired `ship:ios` to `node ./scripts/bump-version.js --interactive` while keeping `ios` (`expo run:ios`) unchanged for local dev.
- **Validation:** Verified `node student-app/scripts/bump-version.js --dry-run` across `build`, `patch`, `minor`, and `major` from `2.0.7` (iOS Build `11`) and confirmed `git diff --check` passed cleanly.

### 2026-12-03 — Fix Floating Yearly SAVE 50% Badge Positioning

- **Yearly badge positioning & 50% copy (`superwall/components/PlanSelector.tsx`, `superwall/design/base.css`):** Removed `cta-shine` from `.plan-badge.plan-badge--right` so `.cta-shine`'s `position: relative` no longer overrides `.plan-badge`'s `position: absolute; top: -11px; right: 14px;` floating pill alignment; standardized `annualBadge` to `SAVE 50%` across `pro` and `feature-gate` with subtle badge elevation shadow. Confirmed `pendingPostSignupPaywall` post-onboarding walkthrough trigger in `student-app/app/_layout.tsx` remains intact.
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `git diff --check` passed cleanly; `cd superwall && npx superwall push` & `npx superwall promote --no-interactive` pushed and promoted `feature-gate` (`296450` v12), `onboarding-trial` (`300227` v7), and `pro` (`296451` v14) live.

### 2026-12-03 — Update CTA Wording on Free-Trial & Pro Upgrade Paywalls

- **Free trial CTA (`superwall/paywalls/onboarding-trial/messages/en.ts`, `superwall/paywalls/onboarding-trial/app/index.tsx`):** Updated the primary button label to localized `Try for $0.00` (`Try for {price}` formatted via `Intl.NumberFormat` when `currencyCode` is available, `Try for free` fallback) when free-trial eligible, and `Continue` when ineligible.
- **Upgrade to Pro CTA (`superwall/paywalls/pro/messages/en.ts`, `superwall/paywalls/pro/app/index.tsx`):** Updated the primary button label to `Start my free trial` when free-trial eligible, `Upgrade to Pro` when the Yearly (`annual`) plan is selected, and `Continue` on standard monthly without trial.
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `git diff --check` passed cleanly; `cd superwall && npx superwall push` & `npx superwall promote --no-interactive` pushed and promoted `onboarding-trial` (`300227` v6) and `pro` (`296451` v13) live (`feature-gate` remains live at v11).

### 2026-12-03 — Superwall Template Paywall Rebuilds (286310 & 35716) & Apple Notes Scrolling Fix

- **Shared `286310` backdrop & plan cards (`superwall/components/SkeemeBackdrop.tsx`, `superwall/components/PlanSelector.tsx`, `superwall/design/base.css`):** Built `SkeemeBackdrop` (tilted Skeeme Stickies SVG + Skeemy squircle mosaic behind light/dark vignette) and updated `PlanSelector` to match Template `286310` stacked cards with right-aligned floating badges (`SAVE {percent}%`, `{trial} FREE`), `$0 today` + `Then {price}/month` on Monthly when trial eligible, `{price}/month` breakdown on Yearly, and clean Cobalt selection rings.
- **Paywalls rebuilt (`superwall/paywalls/pro/`, `superwall/paywalls/onboarding-trial/`, `superwall/paywalls/feature-gate/`):**
  - Rebuilt `pro` (`296451`) from Template `286310` (`chrome-circle--left` top-left `×`, central `.glass-card` with 2-line headline, 4-row check list, `PlanSelector`, Skeeme Gold `.cta-shine` button, and footer legal/auto-renew copy).
  - Rebuilt `onboarding-trial` (`300227`) from Template `35716` (light/dark canvas, centered `Skeeme Pro` wordmark + top-right `×`, bold 2-line headline, 3-step continuous Cobalt pill-track timeline with Unlock / Bell / Star icons and live `trialPeriodEndDate`, elevated bottom sheet with price summary + Skeeme Gold CTA + legal links).
  - Aligned `feature-gate` (`296450`, `app/index.tsx`, `app/plans.tsx`, `app/theme.css`, `messages/en.ts`) with Template `286310` using `<SkeemeBackdrop compact />`, `.glass-card--sheet`, `286310` checkmarks on `plans.tsx`, and Skeeme Gold CTA.
- **Apple Notes scrolling & cursor-under-keyboard fix (`student-app/app/(drawer)/notes/[id].tsx`):** Added `scrollEnabled={false}` on the main multiline `TextInput` and `titleInput` so `UITextView` expands inside the outer `ScrollView` without nested scroll trapping; switched `ScrollView` from `keyboardDismissMode="on-drag"` + forced `Keyboard.dismiss()` on drag to `keyboardDismissMode="interactive"` on iOS so users can scroll while typing; tracked `isTypingNearEndRef`, `scrollViewportHeightRef`, and `prevContentHeightRef` to auto-scroll cleanly above the keyboard + floating dock pill (`paddingBottom: 140` while keyboard open) on `onContentSizeChange` and `keyboardWillShow` / `keyboardDidShow`.
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `student-app/node_modules/.bin/tsc -p student-app/tsconfig.json --noEmit` reported 0 new errors in `notes/[id].tsx` (only pre-existing `titleInputRef` React 19 `TextInputType` ref error); `git diff --check` passed cleanly; `cd superwall && npx superwall push` & `npx superwall promote --no-interactive` pushed and promoted `pro` (`296451` v12), `onboarding-trial` (`300227` v5), and `feature-gate` (`296450` v11) live.

### 2026-12-03 — Update expo-superwall to 1.9.1 & Route Settings/Profile Upgrade Paywalls

- **SDK update (`student-app/package.json`, `student-app/package-lock.json`):** Updated `expo-superwall` from `^1.9.0` to `^1.9.1` (and updated `allowScripts` for `expo-superwall@1.9.1`), verified installed via `npm --prefix student-app ls expo-superwall`.
- **Removed app-open paywall (`student-app/app/_layout.tsx`):** Removed both the cold-launch and `AppState` background-to-foreground automatic `onboarding_trigger` paywall triggers while keeping the one-time `pendingPostSignupPaywall` onboarding trigger intact.
- **Paywall routing (`student-app/app/(drawer)/settings.tsx`, `student-app/app/(drawer)/(tabs)/profile.tsx`):** Routed Settings' "Upgrade to Pro" button to `{ placement: 'onboarding_trigger', feature: 'settings' }` (free-trial paywall) and Profile's upgrade banner explicitly to `{ placement: 'upgrade_trigger', feature: 'profile_banner' }` (main `pro` upgrade paywall).
- **Validation:** `npm --prefix student-app ls expo-superwall` confirmed `expo-superwall@1.9.1`; `student-app/node_modules/.bin/tsc -p student-app/tsconfig.json --noEmit` reported 0 errors in `_layout.tsx`, `settings.tsx`, `profile.tsx`, and `lib/monetization.tsx`; `git diff --check` passed cleanly.
- **Remaining:** Run `npx pod-install` / rebuild native iOS/EAS dev client so native `SuperwallKit` pods match `expo-superwall@1.9.1`.

### 2026-12-03 — Skeeme Kinetic Glow UI Upgrade Across Upgrade & Free-Trial Paywalls

- **Shared tokens, motion & hero component (`superwall/design/tokens.css`, `superwall/design/base.css`, `superwall/components/KineticHero.tsx`):** Added light/dark tokens (`--color-on-cobalt`, `--color-emerald`, `--color-emerald-soft`, `--color-orbit-stroke`, `--color-orbit-gold`, `--color-hero-wash`, `--color-sheen`, `--ease-arrival`), upgraded `.sw-reveal` + `.sw-reveal--hero`, added GPU-only specular CTA/badge sheen (`.cta-shine`), orbital rotation, floating icon medallions/chips, pulse bars, and emerald beacon animations (all paused until `[data-open="true"]` and neutralized under `prefers-reduced-motion: reduce`), and built `KineticHero` with `"crest"` and `"pulse"` variants using Skeeme Stickies SVG assets + `SkeemyMascot`.
- **Upgraded paywalls (`superwall/paywalls/pro/`, `superwall/paywalls/onboarding-trial/`):** Wired `<KineticHero variant="crest" />` and specular `.cta-shine` onto `pro`'s `SAVE {percent}%` badge + Gold primary CTA while keeping `$0 today` / `Then {price}/month` and discounted `{price}/year` pricing intact; wired `<KineticHero variant="pulse" />`, emerald `.beacon-ring` behind `Free Trial Enabled`, glowing `Due Today` dot, and tactile `.cta-cobalt.cta-shine` button onto `onboarding-trial`; replaced hardcoded colors/spaces in both `theme.css` files with design tokens.
- **Validation & publish:** `impeccable detect --json` returned `[]` (0 findings) across all changed UI files; `npm --prefix superwall run typecheck` passed with 0 errors; `git diff --check` passed cleanly; `cd superwall && npx superwall push` & `npx superwall promote --no-interactive` pushed and promoted all 3 paywalls live (`pro` `296451` v11, `onboarding-trial` `300227` v4, `feature-gate` `296450` v10).

### 2026-12-03 — Pro Paywall Pricing Display: Remove Per-Week, Show $0 Today (Monthly) & Discounted Yearly

- **Plan card copy & pricing (`superwall/paywalls/pro/app/index.tsx`, `superwall/paywalls/pro/messages/en.ts`):** Removed all `weeklyPrice` / `/week` formatting from both plan cards. Updated the Monthly card to display localized `$0 today` (`Intl.NumberFormat` whole currency) + `Then {price}/month` when free-trial eligible (and `{price}/month` otherwise), and updated the Yearly card to show the discounted annual price (`{price}/year`) paired with the crossed-out 12-month price (`$83.88` at `$6.99/mo`) and `{price}/mo` equivalent.
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `git diff --check` passed cleanly; `cd superwall && npx superwall push` pushed `pro` (`296451` v10) and `npx superwall promote --no-interactive` promoted v10 live.

### 2026-12-03 — Free Trial Paywall Redesign & App-Open Trigger for Free Users

- **Free trial paywall redesign (`superwall/paywalls/onboarding-trial/`):** Rebuilt `Skeeme Onboarding Trial` (`300227`) in `app/layout.tsx`, `app/index.tsx`, `app/theme.css`, and `messages/en.ts` with top-left `×` close + top-right `Restore` controls, soft cobalt hero wash with subtle bars, Skeemy mascot, and floating `Notes` / `Quizzes` pills, 2-line centered headline (`Study Smarter, Ace Every Exam`), `Skeeme Pro` perks + dynamic terms card, cobalt-bordered `Free Trial Enabled` status pill with verified badge, 2-row `Due Today` (`{trial} free` / `$0.00`) → `Due {trialEndDate}` billing timeline, full-width cobalt `Try For Free` CTA, and bottom `Privacy | Terms` · `No payment now` · `Cancel anytime` bar across light and dark modes.
- **App-open paywall trigger (`student-app/app/_layout.tsx`):** Added cold-launch (post-splash, deduplicated alongside `pendingPostSignupPaywall`) and `AppState` `background -> active` triggers so authenticated free (`!isGuest && onboardingComplete && !isProUser`) users automatically see the `onboarding_trigger` paywall whenever opening or returning to the app on `(drawer)` (ignores transient `'inactive'` states from iOS system sheets and debounces within 3 seconds).
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `student-app/node_modules/.bin/tsc -p student-app/tsconfig.json --noEmit` reported 0 errors in `student-app/app/_layout.tsx`; `git diff --check` passed cleanly; `cd superwall && npx superwall push` pushed `onboarding-trial` (`300227` v3) and `npx superwall promote --no-interactive` promoted v3 live.

### 2026-12-03 — Pro Paywall Redesign, Trial & Yearly Discount Fix, and Superwall Live Publish

- **Trial & savings detection fixes (`superwall/components/PlanSelector.tsx`, `superwall/paywalls/pro/config.ts`, `superwall/paywalls/feature-gate/config.ts`):**
  - Reordered `products` in `pro/config.ts` and `feature-gate/config.ts` to declare `monthly` (`com.skeeme.app.pro_monthly`) before `annual` (`com.skeeme.app.pro_yearly`) while keeping `"annual"` selected by default in React state, because Superwall evaluates the paywall-level `template_substitutions_prefix` (`freeTrial`) on the primary product and `pro_monthly` is the product carrying the 7-day free trial.
  - Added `parseNumericPrice` (supporting comma decimals and formatted currency fallback) and exported `computeYearlySavingsPercent`, updated `classifyIntroOffer` to fall back to `trialPeriodWeeks * 7` and formatted day strings (`"7 days"`) when `trialPeriodText` is absent, and updated dashboard iOS product records (`687602` at `$6.99/mo` + 7-day trial, `687603` at `$24.99/yr`) via `superwall products update`.
- **Main Upgrade Paywall redesign (`superwall/paywalls/pro/app/index.tsx`, `superwall/paywalls/pro/app/theme.css`, `superwall/paywalls/pro/messages/en.ts`):** Rebuilt `Skeeme Upgrade` with a celebratory laurel + Skeemy crest and `PRO` ribbon, `Upgrade to Skeeme Pro` headline with zero subtexts, side-by-side 2-column Monthly and Yearly plan cards (dynamic `{trial} FREE` gold badge on Monthly, dynamic `SAVE {percent}%` / intro offer pill on Yearly, per-week/month breakdown + `Billed .../year` or `/month`), a continuous highlighted `FREE` vs `PRO` comparison table (`AI Study Notes`, `Unlimited Quizzes`, `Unlimited Flashcards`, `Unlimited Summaries`, `Photos, PDFs & 30 Qs`), full-width primary CTA, and `Privacy · Restore · Terms` footer links across light and dark themes.
- **Validation & publish:** `npm --prefix superwall run typecheck` passed with 0 errors; `git diff --check` passed cleanly; `cd superwall && npx superwall push` pushed `feature-gate` (`296450` v9), `onboarding-trial` (`300227` v2), and `pro` (`296451` v9); `cd superwall && npx superwall promote --no-interactive` promoted all 3 paywalls live (`feature-gate` v9, `onboarding-trial` v2, `pro` v9).
- **Remaining:** Submit `Skeeme Pro Monthly` (`6829431632`) in App Store Connect (**Add for Review**) with the app release, and if testing introductory trials on a Sandbox/TestFlight Apple ID that previously subscribed in `Skeeme Plans`, clear Sandbox Purchase History in iOS Settings → Developer.

### 2026-12-03 — Upgrade Notes checklists to interactive tappable circles

- **Interactive checklists (`student-app/app/(drawer)/notes/[id].tsx`):** Added `parseChecklistBlocks` and `renderTextWithChecklists` to parse `☐ ` / `☑ ` lines into interactive rows with a tappable `22×22` circle (filled `T.primary` with white checkmark and strikethrough text when checked), automatic Return continuation to a new checklist circle, clean exit on empty Return/Backspace, and trailing paragraph continuation while preserving plain `☐ `/`☑ ` line persistence.
- Validation: `cd student-app && ./node_modules/.bin/tsc --noEmit` reported 0 new errors in `notes/[id].tsx` (only the pre-existing `titleInputRef` React 19 `TextInputType` ref error); `git diff --check` passed cleanly.

### 2026-12-02 — Fix Notes Apple-Notes-style keyboard-only accessory (+ right, tools pill above keyboard)

- **Keyboard-only accessory & onboarding walkthrough dock (`student-app/app/(drawer)/notes/[id].tsx`):** Tracked live `keyboardHeight` from `Keyboard.addListener` (`e.endCoordinates.height`) so `position: 'absolute'` keyboard accessories (`bottom: keyboardHeight + 12`) sit directly above the top edge of the keyboard rather than behind it inside `KeyboardAvoidingView`. Updated `hideSub` (`keyboardWillHide` / `keyboardDidHide`) to reset `keyboardHeight`, `dockOpen`, and `formatMenuOpen` when the keyboard closes; kept the compact default `Image | Doc` `<Glass>` pill at the bottom left alongside `Save` during `isGuestWalkthroughActive && !isKeyboardOpen` so the guest onboarding flow keeps its upload affordance without clipping `Save`, while normal note editing leaves only `Save` at the bottom and renders the right-aligned `52×52` `+` (`Plus 24`) → `54pt` `Image | Doc | List | Draw | ×` tools pill (`22–23px` icons, `15pt` labels) exclusively while the keyboard is open.
- Validation: `cd student-app && ./node_modules/.bin/tsc --noEmit` reported 0 new errors in `notes/[id].tsx` (only the pre-existing `titleInputRef` React 19 `TextInputType` ref error); `git diff --check` passed cleanly.

### 2026-12-02 — Engineering Review Hardening: Offline Summary Tombstones, Daily Glow Guards & Upgrade Count Preservation

- **Summary offline availability & deletion sync (`student-app/lib/summaryService.ts`, `skeeme-go/internal/handlers/summary_test.go`):** Added pending-deletion tombstones (`skeeme_ai_summaries_deleted_v1`), offline checks, automatic retry of queued deletions and local-only summary uploads on reconnect so deleted summaries never resurrect and offline summaries always remain readable and sync cleanly. Added Go unit tests (`TestSummaryHandlerSaveListDelete`) verifying `Save`, `List`, and user-scoped `Delete`.
- **Daily Glow stability, Pro filtering & tap-inflation protection (`student-app/lib/dailyGlowTasks.ts`, `student-app/components/dashboard/DailyBrightnessSection.tsx`, `skeeme-go/internal/handlers/daily_brightness_test.go`):** Updated `getOrSelectDailyGlowTasks` to preserve valid slots in place rather than reshuffling all 3 tasks; enforced `!isPro && task.proOnly` filtering during event matching; serialized `recordDailyGlowEvent` through a promise queue so rapid double-taps cannot race or inflate counts; removed category-wide completion fallback in `DailyBrightnessSection` so specific tasks only tick off on exact matches; added Go idempotency assertions verifying duplicate `POST /daily-brightness/task` requests never inflate `CompletedCount`.
- **Spark count preservation across upgrade return (`student-app/app/(drawer)/notes/[id].tsx`):** Stored `useFocusEffect` upgrade-return handlers in refs with an unmount-only timer ref and checked live `useAuthStore.getState()` entitlement inside `handleTransformNote` so returning from `/paywall` preserves the user's chosen `15` / `20` / `30` count without timer self-cancellation or clamping.
- Validation: `cd skeeme-go && go test ./...` passed across all packages; `cd skeeme-go && go build ./cmd/api` succeeded; `cd student-app && ./node_modules/.bin/tsc --noEmit` reported 0 errors in `summaryService.ts`, `dailyGlowTasks.ts`, `DailyBrightnessSection.tsx`, and only the pre-existing `titleInputRef` React 19 error in `notes/[id].tsx`; Node check verified 50 unique tasks (2 `proOnly`); `git diff --check` passed cleanly.

### 2026-12-02 — TestFlight Day 6 Batch 3: Summaries Persistence, Saved History & 50-Task Smart Daily Glow

- **Backend summaries & daily task endpoints (`skeeme-go/migrations/006_summaries_and_daily_tasks.sql`, `skeeme-go/internal/handlers/summary.go`, `skeeme-go/internal/handlers/daily_brightness.go`, `skeeme-go/internal/handlers/ai_summary.go`, `skeeme-go/cmd/api/main.go`):** Added `user_summaries` and `daily_task_completions` tables plus `'summaries'` in `daily_brightness_completions`; implemented `GET`/`POST /api/v2/student/summaries`, `DELETE /api/v2/student/summaries/{id}`, and `POST /api/v2/student/daily-brightness/task`; switched `ai_summary.go` from `"notes"` to `"summaries"` so summaries no longer tick Note tasks.
- **Summaries persistence, Recent Activity & Saved History (`student-app/lib/summaryService.ts`, `student-app/app/(drawer)/summary.tsx`, `student-app/app/(drawer)/(tabs)/library.tsx`, `student-app/app/(drawer)/(tabs)/history/index.tsx`, `student-app/app/(drawer)/(tabs)/history/saved/index.tsx`):** Synced summaries to the Go backend alongside local cache, added `summaryId` param loading and direct Back handling in `summary.tsx`, removed the `isPro` gate on Recent Summaries, fixed summary routes in Home/Library/History, removed written Notes from Saved History, and added a `Summaries` tab to Saved (Offline) alongside `Quizzes` and `Flashcards`.
- **Smart 50-task Daily Glow system (`student-app/lib/dailyGlowTasks.ts`, `student-app/lib/dailyBrightnessModel.ts`, `student-app/components/dashboard/DailyBrightnessSection.tsx`):** Implemented the 50-task catalog with context-aware Option B daily selection (`getOrSelectDailyGlowTasks`), local + backend completion tracking (`recordDailyGlowEvent`), Pro-only task filtering for Free users, and event wiring across `notes/[id].tsx`, `summary.tsx`, `generate.tsx`, and `flashcards/[id].tsx`.
- Validation: `cd skeeme-go && go test ./...` passed across all packages; `cd skeeme-go && go build ./cmd/api` succeeded; `cd student-app && ./node_modules/.bin/tsc --noEmit` reported 0 errors in `dailyGlowTasks.ts`, `dailyBrightnessModel.ts`, `summaryService.ts`, `DailyBrightnessSection.tsx`, `library.tsx`, `history/index.tsx`, `history/saved/index.tsx`, `generate.tsx`, and `flashcards/[id].tsx` (only pre-existing React 19 ref/focus errors in `notes/[id].tsx` and `summary.tsx`); `git diff --check` passed cleanly.

### 2026-12-02 — Main Pro Paywall Redesign & Batch 2 Spark Count Picker

- **Main Upgrade Paywall redesign (`superwall/paywalls/pro/app/index.tsx`, `superwall/paywalls/pro/app/theme.css`, `superwall/paywalls/pro/messages/en.ts`):** Redesigned the fullscreen `Skeeme Upgrade` paywall around a "Full Glow Studio" layout: atmospheric breathing radial glow halo behind Skeemy, compact `SKEEME PRO` pill, `Study at Full Glow` headline, and a crisp 2×2 bento benefit grid with zero subtext clutter above the updated `PlanSelector` (`SAVE {percent}%` + `{trial} FREE`).
- **Spark Quiz & Flashcards count picker (`student-app/app/(drawer)/notes/[id].tsx`, `student-app/app/(drawer)/generate.tsx`, `student-app/store/guestWalkthroughStore.ts`):** Replaced the hardcoded `5` count when launching Quiz or Flashcards from Spark with an inline count picker (`5`, `10`, `15`, `20`, `30`) inside the Spark Glass popover; Free/Guest users are capped at 10 and tapping `15` / `20` / `30` routes to `feature_gate_trigger` (`quiz_length` / `flashcard_length`) and resumes generation automatically upon upgrading. Normalized `notes/[id].tsx` to use `isProUser(user, isGuest)` and added `count?: number` to `PendingNoteTransform` and `generate.tsx`.
- Validation: `cd superwall && npm run typecheck` passed with 0 errors; `cd student-app && ./node_modules/.bin/tsc --noEmit` reported 0 errors in `guestWalkthroughStore.ts` and `generate.tsx`, and only the pre-existing `titleInputRef` React 19 `TextInputType` ref error in `notes/[id].tsx`; `git diff --check` passed cleanly.
- Remaining: push updated `superwall` paywalls (`pro`, `feature-gate`, `onboarding-trial`) with `superwall push`, then discuss/draft the 50 Daily Glow tasks for Batch 3 (#6–#8).

### 2026-12-02 — TestFlight Day 6 Batch 1: Onboarding Trial Paywall, Plan Badges/Savings & Notes Keyboard Dock

- **Post-onboarding paywall handoff (`student-app/app/_layout.tsx`, `student-app/app/paywall.tsx`, `student-app/app/login.tsx`):** Fixed the self-cancelling `useEffect` in `_layout.tsx` (using a `postSignupPaywallInFlightRef` instead of cancelling mid-async when `consumePostSignupPaywall()` clears `pendingPostSignupPaywall`), added `upgrade_trigger` fallback when `onboarding_trigger` returns `PlacementNotFound`, and wired `saveStudyPlan === 'true'` in `login.tsx` to request the post-signup paywall on email/Apple/Google login.
- **Dismissable Monthly Free Trial onboarding paywall (`superwall/paywalls/onboarding-trial/`):** Created the new `Skeeme Onboarding Trial` fullscreen dismissable paywall (`config.ts`, `app/layout.tsx`, `app/index.tsx`, `app/theme.css`, `messages/en.ts`) featuring Skeemy, a 3-step trial timeline (`Today` → `Study freely` → `Cancel anytime`), `Try Skeeme Pro free for {trial}` dynamic copy via `classifyIntroOffer`, and monthly purchase/restore actions.
- **Monthly trial & yearly discount visibility (`superwall/components/PlanSelector.tsx`, `superwall/design/base.css`, `superwall/paywalls/pro/messages/en.ts`, `superwall/paywalls/feature-gate/messages/en.ts`):** Added `monthlyOffer = classifyIntroOffer(monthly?.variables, introEligible)` with a gold `{trial} FREE` badge on the Monthly card when eligible, and added yearly-vs-monthly savings calculation (`SAVE {percent}%` + `{price}/month` equivalent) on the Yearly card so the annual discount always renders even when an Apple ID's intro offer eligibility is already consumed.
- **Notes Apple-Notes-style accessory dock & PDF extraction loader (`student-app/app/(drawer)/notes/[id].tsx`):** Preserved `bottomFade` (`LinearGradient`), moved the formatting/attachment dock (`Image | Doc | List | Draw | ×`) into a floating `<Glass>` pill with an `×` close button above the keyboard/Save row, added a circular `+` `<Glass>` launcher on the bottom bar (which lifts above the keyboard when open) while keeping the 3D `Save` capsule unclipped, pinned active document extraction above the note body with an `ActivityIndicator`, and replaced the static Reanimated percentage-`width` bar with a transform-based (`translateX`) looping shimmer.
- Validation: `cd superwall && npm run typecheck` passed with 0 errors; `cd student-app && ./node_modules/.bin/tsc --noEmit` produced 0 errors in `_layout.tsx`, `paywall.tsx`, `login.tsx`, and 0 new errors in `notes/[id].tsx` (only the pre-existing `titleInputRef` React 19 `TextInputType` ref error); `git diff --check` passed cleanly.
- Remaining: run `cd superwall && npx superwall push` (from an environment with `~/.superwall` access) and bind `Skeeme Onboarding Trial` to placement `onboarding_trigger` in the Superwall dashboard; confirm `com.skeeme.app.pro_monthly` has its 7-day Free Trial Introductory Offer active in App Store Connect; then proceed to Batch 2 (Spark count picker) and draft the 50 Daily Glow tasks for Batch 3.

### 2026-12-02 — Redesign transactional emails with Skeeme's study-sheet system and Skeemy mascot

- **Embedded email assets (`skeeme-go/internal/emailassets/assets.go`, `skeeme-go/cmd/api/main.go`):** Added resized 2x PNG assets (`skeeme-mark.png`, `skeemy-otp.png`, `skeemy-welcome.png`) embedded via `//go:embed` and served publicly on `GET`/`HEAD /assets/email/{name}` with immutable cache headers so Gmail and other email clients load images reliably without CID attachment clutter.
- **Annotated Study Guide email templates (`skeeme-go/internal/services/email.go`):** Rebuilt `SendOTP` (verification and password reset) and `SendWelcome` around `DESIGN.md` tokens (`#f6f2e8` paper ground, `#fffdf7` clean sheet with `#d6d0c4` border and `3px` `#1688f5` left margin mark, `#e4f1ff` blue-wash OTP box with `#075eaa` monospace digits, Literata/Georgia headings paired with DM Sans/Arial body). Added Skeemy mascot placement in the sheet header, HTML escaping for dynamic values, inbox preheader text, and plain-text (`text`) payloads for Resend. Configurable via `EMAIL_ASSET_BASE_URL` (defaults to `https://skeeme.brimble.app`).
- **Tests (`skeeme-go/internal/emailassets/assets_test.go`, `skeeme-go/internal/services/email_test.go`):** Added unit tests covering embedded asset HTTP serving, OTP/reset rendering, HTML escaping, and welcome copy.
- Validation: `cd skeeme-go && go test -v ./internal/emailassets/... ./internal/services/...` passed; `cd skeeme-go && go build ./cmd/api` succeeded.
- Remaining: deploy `skeeme-go` so `/assets/email/{name}` and the updated templates go live on `https://skeeme.brimble.app`.

### 2026-11-30 — Notes editor upgrades: scroll-dismiss keyboard, bullet/numbered list tools, & Apple Pencil / lightpen drawing

- **Keyboard behavior (`student-app/app/(drawer)/notes/[id].tsx`):** Removed automatic keyboard pop-up on new notes and switched the main `ScrollView` to `keyboardDismissMode="on-drag"` + `onScrollBeginDrag={() => Keyboard.dismiss()}` so scrolling immediately dismisses the keyboard.
- **Bullets, numbered points & checklists (`student-app/app/(drawer)/notes/[id].tsx`):** Added a compact `List` button to the bottom floating `<Glass>` dock that opens a floating format pill (`Bullet` `• `, `1. 2. 3.`, `Check` `☐ `) with cursor-line toggling and smart Return auto-continuation (and clean exit on an empty list line).
- **Notes grid uniformity & Sort By (`student-app/app/(drawer)/notes/index.tsx`):** Locked every 2-column note card to uniform size (`width: '48.2%'`, fixed `height: 196`, no full-width stretching on odd rows) and added a top-right **Sort By** `<Glass>` dropdown (`Date edited` default, `Date created`, `Title`).
- **Draggable inline images (`student-app/app/(drawer)/notes/[id].tsx`):** Removed the `↑` / `↓` arrow buttons from inline note images and replaced them with `DraggableInlineImage` (long-press 200ms + drag vertically via `Gesture.Pan().activateAfterLongPress(200)` and Reanimated to smoothly reposition between paragraphs, leaving only a single `×` remove circle).
- **Apple Pencil / stylus / lightpen drawing (`student-app/components/notes/NoteDrawingModal.tsx`, `student-app/lib/notesService.ts`, `student-app/app/(drawer)/notes/[id].tsx`):** Built a vector SVG drawing canvas (`Pen`, translucent yellow `Highlighter` lightpen, object `Eraser`, `Undo`, `Clear`, 5 ink color swatches, quadratic Bézier curve smoothing) that works with Apple Pencil, third-party styluses, and finger input with zero extra native pods. Saved sketches persist as `StudyNote.sketches`, render crisply inline in the note, and reopen on tap for continued editing.
- Validation: `git diff --check` and `cd student-app && npx tsc --noEmit` (zero errors in `NoteDrawingModal.tsx`, `notesService.ts`, and zero new errors in `notes/[id].tsx`).

### 2026-11-29 — Fix false-offline network gating (Apple TN3151 / NetInfo `isInternetReachable` bug)

- **Root cause:** `student-app/lib/api.ts`, `student-app/components/QueryProvider.tsx`, and `student-app/app/_layout.tsx` treated `NetInfo.isInternetReachable === false` as hard offline and used `checkIsOffline()` as a pre-flight gate before AI generations and retries. On iOS (and fluctuating Wi-Fi/cellular), `isInternetReachable` frequently reports false negatives even while HTTPS requests return `200 OK`, causing `"Skeemy lost the spark — You're offline right now"` while the device was online.
- **Fix (Apple TN3151 compliant):**
  - `student-app/lib/api.ts`: Stopped treating `isInternetReachable === false` as offline in `isCurrentlyOffline()`, `checkIsOffline()`, `handleNetInfoChange()`, and the error interceptor; only hard `isConnected === false` (radio off) marks offline. Added `lastSuccessfulResponseAt` (10s grace window) updated on any real HTTP response so live traffic is the source of truth, and allowed 1 automatic retry on transient `ERR_NETWORK` connection drops for non-GET requests.
  - `student-app/components/QueryProvider.tsx`: Switched React Query `onlineManager` to `state.isConnected !== false`.
  - `student-app/app/_layout.tsx`: Removed the `isInternetReachable === false` pre-flight block from `GlobalErrorModalWrapper.retry()` and `NetworkRecoveryProbe` so Retry always attempts a real request first.
- Validation: `git diff --check` and `cd student-app && npx tsc --noEmit` (zero errors in `api.ts`, `QueryProvider.tsx`, `_layout.tsx`).

### 2026-11-29 — Fix System dark mode on iOS, yellow dark-mode icon, Settings/Profile billing links, & social Sign-In

- **Welcome screen headline (`student-app/app/(onboarding)/auth-select.tsx`, `student-app/components/onboarding/TornPaperHeadline.tsx`, `student-app/assets/images/rumpled-paper.jpg`):** Built a stacked solid rumpled-paper tear reveal using a studio-lit crumpled paper texture (`rumpled-paper.jpg`): `QUIZZES` physically tears apart down the middle to expose `FLASHCARDS` underneath, which tears apart to expose `SUMMARIES`, which tears apart to land cleanly and permanently on `BRIGHT IDEAS` (zero stars, zero overlap, Reduce Motion shows static `BRIGHT IDEAS`).
- **System dark mode fix (`student-app/app/_layout.tsx`, `student-app/store/authStore.ts`, `student-app/hooks/use-color-scheme.ts`):** Root cause was React Native 0.88's `Appearance.setColorScheme(null)` (called by `authStore` and NativeWind's `setColorScheme('system')`) setting `state.appearance.colorScheme = null` instead of re-reading `NativeAppearance.getColorScheme()` (which only runs for `'auto'` or `'unspecified'`), causing `useColorScheme()` / `useDashboardTheme()` to fall back to `'light'` across Notes, Summary, History, and other screens whenever Theme was set to `System` on a dark-mode iPhone. Extended the `Appearance.setColorScheme` shim in `_layout.tsx` to both iOS and Android (mapping `null` / `'system'` → `'unspecified'`), updated `authStore.ts` to pass `'unspecified'`, and added an `AppState` `'active'` sync in `use-color-scheme.ts`.
- **Dark-mode app icon (`student-app/assets/images/Skeemy.icon/icon.json`, `student-app/ios/Skeeme/Skeemy.icon/icon.json`):** Added `"fill-specializations"` locking both default and `"appearance": "dark"` to Skeeme's solid yellow (`display-p3:0.98560,0.92784,0.30960,1.00000`) and set `"glass": false` so the iOS Home Screen icon stays the same yellow version in Dark Mode.
- **Settings & Profile (`student-app/app/(drawer)/settings.tsx`, `student-app/app/(drawer)/(tabs)/profile.tsx`):** Removed the `"Manage subscription"` (`/billing`) row from Settings for Pro users (keeping `"Upgrade to Pro"` for Free users and `"Restore purchases"` for signed-in users), and converted the Profile `"Pro Member"` pill from a clickable `/billing` button into a static badge.
- **Sign-In screen (`student-app/app/login.tsx`, `student-app/components/GoogleSignInButton.{tsx,web.tsx}`):** Added **Continue with Apple** (iOS) and **Continue with Google** buttons above an `or` divider before the email/password form using existing `AppleSignInButton`, `GoogleSignInButton`, and `lib/socialAuth.ts`, and replaced the single-color blue FontAwesome `google` icon with the official 4-color Google "G" SVG logo.
- Validation: `python3 -m json.tool` passed on both `Skeemy.icon/icon.json` files; `git diff --check` passed; `cd student-app && npx tsc --noEmit` reported zero errors in all modified files.

### 2026-11-28 — Remove Free notes word-count cap & strip paywall subtexts

- Removed the 200-word Free cap from the notes editor (`student-app/app/(drawer)/notes/[id].tsx`, `student-app/lib/notesService.ts`): Free users can now write and extract unlimited note text while Pro gates remain on AI generations, image attachments, and multi-PDF uploads. Metadata row now shows a clean `X words · saved` indicator with no limit warning or trim banner.
- Removed the `"Extract into this note?"` confirmation prompt in `student-app/app/(drawer)/notes/[id].tsx` (`handleAddDocument`) so picking a PDF/DOCX/TXT/MD file immediately extracts its text into the note in both normal Notes and the onboarding walkthrough, and replaced the extraction spinner with a smooth Reanimated progress bar (`ExtractionProgressBar`) inside the document card.
- Removed hero subtitles and benefit subtexts across both Superwall paywalls (`superwall/paywalls/pro/app/{index.tsx,theme.css}`, `superwall/paywalls/pro/messages/en.ts`, `superwall/paywalls/feature-gate/app/{plans.tsx,theme.css}`, `superwall/paywalls/feature-gate/messages/en.ts`) and updated the first benefit title to `"Images & multi-PDF note uploads"`.
- Validation: `cd student-app && npx tsc --noEmit` showed zero new errors in `notes/[id].tsx` or `notesService.ts`; `cd superwall && npx tsc --noEmit && npx superwall publish` succeeded (`pro` `296451` promoted `v6 → v7`, `2 paywalls live`). Note: paywall changes are live immediately; the notes word-cap removal requires the next iOS build (`npm run ship:ios`) to ship to TestFlight/App Store.

### 2026-11-28 — Publish Light/Dark adaptive Superwall paywalls (`prefers-color-scheme: dark`)

- Updated `superwall/design/tokens.css` with `color-scheme: light dark` and `@media (prefers-color-scheme: dark) { :root:not(.light) { ... } }` matching `:root.dark` tokens so both Superwall paywalls (`pro` and `feature-gate`) automatically adapt to iOS system and in-app Light/Dark mode with zero iOS rebuild.
- Validation: `cd superwall && npx superwall publish` succeeded (`pro` `296451` promoted `v5 → v6`, `2 paywalls live`).

### 2026-11-28 — Silent backend adaptive learner profile with guardrails (`skeeme-go/internal/learnerprofile`)

- Added a backend-only, invisible adaptive learner profile that infers a student's dominant academic discipline (Medicine, Life Sciences, Engineering, Computer Science, Physical Sciences, Business, Law, Humanities) from extracted documents and Summary/Quiz/Flashcard activity without any UI surface:
  - Migration `skeeme-go/migrations/005_user_learner_profiles.sql` (`user_learner_profiles` table, auto-applied on boot; updated `skeeme-go/migrations/migrate_test.go`).
  - Engine `skeeme-go/internal/learnerprofile/profile.go` & tests `profile_test.go` with all 3 guardrails: (1) **30-day exponential time decay** so changing semesters/courses adapts naturally, (2) **confidence threshold** (`>= 3` signals, `>= 2.5` decayed score, `>= 48%` share) so 1–2 uploads never lock in a domain, and (3) **source-material-always-wins suppression** — if the current document clearly belongs to a different domain (e.g., a med student uploading a Business PDF), the profile hint is completely suppressed.
  - Zero-latency async background recording (`RecordAsync`) + tight 300ms-timeout prompt hint lookup (`GetPromptHint`) wired into `skeeme-go/internal/handlers/file_extract.go`, `ai.go` (`GenerateQuiz`, `GenerateFlashcards`), `ai_summary.go` (`GenerateSummary`), `skeeme-go/internal/ai/{types.go,service.go}`, and `skeeme-go/cmd/api/main.go`.
- Validation: `cd skeeme-go && go test ./...` passed across all packages (`internal/learnerprofile`, `internal/handlers`, `internal/docparse`, `migrations`, `internal/usage`, `internal/credits`, `internal/ai`); `git diff --check` passed. Remaining: push to git so Brimble deploys and auto-runs migration `005_user_learner_profiles.sql`.

### 2026-11-28 — Add automated version/build bump script (`npm run bump` / `npm run ship:ios`) & bump to `2.0.1 (5)`

- Added `student-app/scripts/bump-version.js` and registered `bump` and `ship:ios` scripts in `student-app/package.json` to automatically increment app patch version (`X.Y.Z -> X.Y.(Z+1)`, e.g. `2.0.1`, `2.0.2`), `ios.buildNumber` by `+1`, and `android.versionCode` by `+1` across `student-app/app.json` and `student-app/package.json`.
- Set current release to `2.0.1` (`ios.buildNumber: "5"`, `android.versionCode: 22`). Also verified live LandingAI ADE (`4.80s`, HTTP 200) and DeepRead (`3.46s`, HTTP 200) round-robin extraction against `https://skeeme.brimble.app/api/v2/student/files/extract`.
- Updated `student-app/components/dashboard/HomeWeatherBackground.tsx`: moved evening (`sunset`) start time from 5 PM to **4 PM (`16:00`)**, scheduled exact boundary timers (5:00, 16:00, 18:00 + foreground refresh), and added a smooth 900ms Reanimated cross-fade when the sky period changes while the app is open (keeps the outgoing Rive scene mounted until the incoming `.riv` file finishes loading and fades in, then unmounts the old scene).

### 2026-11-28 — Inline moveable note images, LandingAI ADE + DeepRead document parser, and redesigned Billing screen

- **Inline moveable images in Note Editor** (`student-app/lib/notesService.ts`, `student-app/app/(drawer)/notes/[id].tsx`): added `afterParagraph?: number` to `NoteImage` and replaced the fixed side/bottom thumbnail strip with full-width inline image blocks interleaved between editable paragraph segments. Inserting an image places it at the active paragraph; tapping `↑` / `↓` shifts the image across paragraph boundaries while reflowing text above/below automatically; tapping the image opens full-screen preview.
- **Fast structured document parsing with dual-provider round-robin + failover** (`skeeme-go/internal/docparse/parser.go`, `skeeme-go/internal/docparse/parser_test.go`, `skeeme-go/internal/handlers/file_extract.go`, `skeeme-go/cmd/api/main.go`):
  - Implemented `DocumentParser` interface (extensible for Google Cloud Document AI later) with **LandingAI ADE v2** (`POST https://api.ade.landing.ai/v2/parse`, default `dpt-3-verity-latest`, markdown tables, no bulky atomic grounding) and **DeepRead** (`POST https://api.deepread.tech/v1/process` + polling `GET /v1/jobs/{id}` with `text_url` external fetch support).
  - `MultiParser` alternates requests round-robin across configured providers (`LANDING_AI_API_KEY`, `DEEPREAD_API_KEY`) and automatically fails over on errors/rate limits/quota exhaustion, stripping HTML anchor comments and normalizing Markdown spacing.
  - Added clean `word/document.xml` DOCX fallback parser (`extractDocxText`) in `file_extract.go` and raised `files/extract` timeout in `student-app/lib/notesService.ts` to `60000ms`.
- **Redesigned Billing screen** (`student-app/app/billing.tsx`): replaced the legacy native `< (drawer)` header and old layout with Skeeme's `useDashboardTheme()` system, custom circular back button, crisp Plan card (`Skeeme Pro` / `Skeeme Free` via `isProUser` + `Upgrade` / store `Manage` pill), clean `RECEIPTS` list and empty state, zero subtext clutter, and full Light/Dark mode support.
- Validation: `cd skeeme-go && go test ./...` passed (including new `internal/docparse` unit tests for LandingAI, DeepRead async polling + `text_url`, round-robin alternation, and automatic failover); `git diff --check` passed; `tsc --noEmit` confirmed 0 errors in `billing.tsx`, `notesService.ts`, and all new code in `notes/[id].tsx`. Remaining: set `LANDING_AI_API_KEY` and `DEEPREAD_API_KEY` on Brimble, push/deploy `skeeme-go`, and ship `2.0.0 (4)` to TestFlight.

### 2026-11-28 — Restore designed Study History page, fix Superwall/RevenueCat `anon` identification & post-purchase Pro sync, harden RevenueCat webhook, bump iOS build to `4`

- Restored the designed Study History screen (`student-app/app/(drawer)/(tabs)/history/index.tsx` from `HEAD`) and re-wired Profile's "Study history" card in `student-app/app/(drawer)/(tabs)/profile.tsx` back to `/(drawer)/(tabs)/history` (instead of the legacy `library` screen).
- Fixed monetization user identification so Superwall and RevenueCat never receive a shared `'anon'` literal user ID:
  - `student-app/app/_layout.tsx`: waits for `isLoading === false` and passes `undefined` instead of `'anon'` when logged out/guest.
  - `student-app/lib/revenuecat.ts`: calls `Purchases.configure({ apiKey })` without `appUserID` when unauthenticated so RevenueCat uses a per-device anonymous ID until `Purchases.logIn(userId)`.
  - `student-app/lib/monetization.tsx`: ignores `'anon'`, identifies authenticated user IDs before setting Superwall subscription status, awaits Superwall configuration in `identifyUser`, and identifies `userId` in `SuperwallTrigger` before `registerPlacement`.
- Updated `student-app/app/paywall.tsx` to pass `userId` to `<Paywall />`, immediately check `isUnlimitedMember()` on purchase/restore completion to optimistically unlock Pro (`updateUser({ plan_name: 'pro', is_premium: true })`), and poll `checkAuth()` (immediately, +2.5s, +6s) so async RevenueCat webhooks sync into `authStore`.
- Hardened `skeeme-go/internal/handlers/webhook.go` (`RevenueCat`): added `UNCANCELLATION`, `PRODUCT_CHANGE`, and `TRIAL_CONVERTED` as Pro-granting events, stopped `CANCELLATION` / `BILLING_ISSUE` from revoking Pro before `EXPIRATION`, and added error/success logging. Also registered `/api/v2/webhooks/revenuecat` and `/api/v2/webhooks/paystack` aliases alongside `/api/webhooks/*` in `skeeme-go/cmd/api/main.go`.
- Bumped `expo.ios.buildNumber` from `"3"` to `"4"` in `student-app/app.json` (`2.0.0 (4)`).
- Validation: verified live `POST https://skeeme.brimble.app/api/webhooks/revenuecat` returns `HTTP 200`; `cd skeeme-go && go test ./...` passed; `git diff --check` and TypeScript checks passed on all edited files. Remaining: verify RevenueCat webhook destination URL points to `https://skeeme.brimble.app/api/webhooks/revenuecat`, disable Superwall Test Mode for real Sandbox testing, deploy `skeeme-go`, and ship `2.0.0 (4)` to TestFlight.

### 2026-11-28 — Fix TestFlight `Failed to install Nitro` startup crash (`react-native-nitro-modules` 0.37.2 + `@rive-app/react-native` 0.5.20), bump iOS build to `3`

- Streamed live crash console output directly from the connected physical iPhone XS Max via `xcrun devicectl device process launch --console`, which revealed the exact fatal JS exception: `Error: Failed to install Nitro: installJSIBindingsWithRuntime: was not called - JSI Bindings could not be installed!`.
- Root cause: React Native `0.88.1` (`RCTTurboModuleManager.mm:351`) strictly calls the two-argument selector `installJSIBindingsWithRuntime:callInvoker:`. Locally, `node_modules/react-native-nitro-modules@0.35.10` had been hand-patched on Nov 22 (so the Simulator worked), whereas EAS's fresh `npm ci` installed unpatched `0.35.10` from npm without that selector, crashing immediately when Expo Router loaded `HomeWeatherBackground` → `@rive-app/react-native`.
- Upgraded `react-native-nitro-modules` (`^0.35.10` → `^0.37.2`, which ships the official RN 0.87/0.88 `installJSIBindingsWithRuntime:callInvoker:` hook in `apple/turbomodule/NativeNitroModules+NewArch.mm:37`) and `@rive-app/react-native` (`^0.5.16` → `^0.5.20`, peer-compatible with Nitro `<0.38`) in `student-app/package.json` and `student-app/package-lock.json`.
- Bumped `expo.ios.buildNumber` from `"2"` to `"3"` in `student-app/app.json` for TestFlight `2.0.0 (3)`.
- Validation: verified `installJSIBindingsWithRuntime:callInvoker:` exists in fresh npm `react-native-nitro-modules@0.37.2`, verified 0 TypeScript errors across `HomeWeatherBackground` / Rive / Nitro (`tsc --noEmit`), and verified `git diff --check`. Remaining: build and submit `2.0.0 (3)` via `EAS_NO_VCS=1 eas build --platform ios --profile production --auto-submit`.

### 2026-11-27 — Fix TestFlight production JS async-chunk crash, harden PostHog init, fix RNGH 3 Swipeable & Profile history route, bump iOS build to `2`

- Diagnosed the TestFlight `2.0.0 (1)` `ErrorRecovery.crash()` (`ErrorRecovery.swift:277`) by running the app against Metro in production JS mode (`--no-dev --minify`) on the `iPhone 17` simulator, which surfaced `Error: Unable to determine the production URL where additional JavaScript chunks are hosted because the global "location" variable is not defined.` whenever dynamic `await import(...)` executed in Expo SDK 58 production bundles.
- Replaced all 17 dynamic `import(...)` calls with synchronous `require(...)` or static imports across `student-app/lib/monetization.tsx`, `student-app/lib/socialAuth.ts`, `student-app/store/authStore.ts`, `student-app/lib/storeReview.ts`, `student-app/lib/api.ts`, and `student-app/lib/aiStream.ts`.
- Hardened `student-app/lib/posthog.tsx` by wrapping `new PostHog(...)` in `try/catch` with fallback to `createNoopPostHog()` and guarding `OptionalPostHogProvider` on `_posthogInitSucceeded` so analytics/session-replay cannot crash app startup.
- Fixed two additional regressions surfaced by `tsc`: switched removed RNGH 3 `Swipeable` import in `student-app/app/(drawer)/(tabs)/history/saved/index.tsx` to `react-native-gesture-handler/ReanimatedSwipeable`, and updated the Profile "Study history" card route in `student-app/app/(drawer)/(tabs)/profile.tsx` from deleted `/(drawer)/(tabs)/history` to `/(drawer)/(tabs)/library`.
- Bumped `expo.ios.buildNumber` from `"1"` to `"2"` in `student-app/app.json` for the next TestFlight upload (`2.0.0 (2)`).
- Validation: verified zero remaining dynamic `import(` calls; confirmed `app.json` JSON validity, `git diff --check`, and 0 TypeScript errors across all 9 edited files; reloaded production JS (`--no-dev --minify`) on `iPhone 17` simulator and verified clean `Running "main"` + `[Superwall] Initialized listeners` with zero `"location"` / chunk errors in simulator JS logs. Remaining: build and submit `2.0.0 (2)` via `EAS_NO_VCS=1 eas build --platform ios --profile production --auto-submit`.

### 2026-11-27 — Add `withRNRiveModuleMapFix` Expo config plugin for EAS prebuild and remove unused `expo-widgets`

- Created `student-app/plugins/withRNRiveModuleMapFix.js` and registered it first in `student-app/app.json` `plugins` so EAS Build's fresh `expo prebuild` injects the `RNRive.modulemap` `post_install` rewrite (`${PODS_CONFIGURATION_BUILD_DIR}/RNRive.modulemap` → `${PODS_ROOT}/Headers/Public/RNRive/RNRive.modulemap`) that previously lived only in the gitignored local `student-app/ios/Podfile` (fixing `Umbrella for module 'RNRive' already covers this directory` on EAS).
- Removed unused `expo-widgets` (which `expo install --fix` had auto-added, creating an empty `ExpoWidgetsTarget` extension) from `student-app/app.json` and `student-app/package.json`.
- Validation: verified `applyRNRiveModuleMapFix` against a fresh `Podfile` template (`ruby -c` → `Syntax OK`); ran local `Release` `xcodebuild` check confirming 0 `RNRive`, `RevenueCat`, or `ExpoAppleAuthentication` errors; `npx expo config --json` resolved cleanly; `git diff --check` passed.

### 2026-11-27 — Upgrade RevenueCat RN SDK to `11.1.0` for Xcode 27.1 / Swift 6.3 compatibility

- Upgraded `react-native-purchases` and `react-native-purchases-ui` from `^9.15.2` to `^11.1.0` (`PurchasesHybridCommon` / `PurchasesHybridCommonUI` `20.15.0`, verified live on CocoaPods CDN; `12.0.0`'s `21.0.0` pod was not yet published to CocoaPods trunk) in `student-app/package.json` to fix the EAS iOS Release archive failure in `RevenueCat`'s `PaywallColor.swift` on Xcode 27.1 (`iPhoneOS27.1.sdk`).
- Validation: verified `PurchasesHybridCommonUI 20.15.0` on `cdn.cocoapods.org`; `tsc --noEmit` confirmed 0 errors in `revenuecat.ts`, `monetization.tsx`, and `billing.tsx`; `git diff --check` passed cleanly.

### 2026-11-27 — Fix EAS build missing JSON assets, add `.easignore`, wire Support categories, and remove unused screens

- **EAS build fix & smaller archive:** Un-ignored `student-app/components/studyGlowDelivery.json` and `student-app/assets/images/Skeemy.icon/icon.json` in `student-app/.gitignore` (previously blocked by `*.json`, which caused `Unable to resolve "@/components/studyGlowDelivery.json"` during `expo export:embed`). Added root `.easignore` excluding non-mobile directories (`_dump/`, `skeeme-go/`, `ai-service/`, `web/`, `superwall/`, etc.) to shrink EAS uploads from 155 MB.
- **Support categories end-to-end:** Updated `skeeme-go/internal/handlers/support.go` to normalize the `category` form field (`bug`, `error`, `billing`, `feedback`), tag ticket `subject` and `message` cleanly, and emit shared `apierror` responses. Updated `student-app/app/(drawer)/support.tsx` to send `category` explicitly and throw validation errors when `< 10` characters so `FloatingSaveCapsule` does not falsely show success.
- **Removed 8 unused screens:** Deleted unreachable legacy screens (`referral.tsx`, `exams.tsx`, `account.tsx`, `scan.tsx`, `(tabs)/chat/*`, `welcome.tsx`, `(tabs)/history/index.tsx`) and removed `<Tabs.Screen name="chat" />` and `<Stack.Screen name="welcome" />` from layouts.
- **Validation:** `cd skeeme-go && go test ./...` passed; `tsc --noEmit` confirmed 0 errors in `support.tsx`, layouts, and removed-route references; `git check-ignore` confirmed both JSON assets are un-ignored; `git diff --check` passed cleanly.

### 2026-11-27 — Align Superwall paywalls and mobile copy with unlimited Pro daily usage

- Updated `superwall/paywalls/pro/messages/en.ts` and `superwall/paywalls/feature-gate/messages/en.ts` to replace `"30 ... daily"` Pro daily-limit copy with `"Unlimited quizzes & flashcard decks"`, `"Unlimited AI summaries + study history"`, and `"unlimited"` gate copy (retaining `"up to 30 questions or cards per session"` for per-session depth).
- Updated `student-app/components/PlanLimitModal.tsx` to match unlimited Pro copy and removed dead Pro-cap UI branches.
- Validation: `tsc --noEmit` passed in both `student-app/` (0 errors in `PlanLimitModal.tsx`) and `superwall/`; `npx superwall publish` built, pushed, and promoted both `feature-gate` and `pro` (`296451`, `v4 → v5`) live (`2 paywalls live`); `git diff --check` passed cleanly.

### 2026-11-27 — Unlimited Pro usage, shared error classification, duplicate-request guards, and session-expiry safety

- **Unlimited Pro server-side:** Updated `skeeme-go/internal/usage/daily.go` (`UnlimitedDailyLimit = -1`, `IsUnlimitedTier`) and `daily_test.go` so paid/Pro tiers are uncapped on all AI features while usage is still logged for analytics and idempotency; Free (`1/day`, `2/day` chat) and Guest (`1` total trial) caps remain enforced server-side.
- **Shared error classification:** Added `skeeme-go/internal/apierror/apierror.go` (`usage_limit`, `cooldown`, `validation`, `generation`, `network`, `service_unavailable`, `authentication`, `storage`, `unexpected`) wired into `ai.go`, `internal_ai.go`, and `middleware/auth.go`, mirrored on the mobile client in `student-app/lib/errors.ts` and wired into `student-app/lib/api.ts` and `student-app/lib/aiStream.ts`.
- **Pro upgrade-prompt safety:** Added centralized `isProUser(user, isGuest)` in `student-app/lib/plan.ts`; updated `app/paywall.tsx`, `components/PlanLimitModal.tsx`, `lib/api.ts`, `lib/aiStream.ts`, `app/(drawer)/generate.tsx`, `app/(drawer)/flashcards/create.tsx`, and `app/(drawer)/(tabs)/history/saved/index.tsx` so Pro users never see usage-limit modals or upgrade paywalls.
- **Input preservation & duplicate-request guards:** Added `inFlightRef` lock in `components/dashboard/FloatingSaveCapsule.tsx` (covering Summary & Flashcard creation) and `isGeneratingRef` lock in `app/(drawer)/generate.tsx` (covering Quiz generation); verified inputs (`topic`, `selectedFile`, settings) are preserved across failed generations.
- **Non-destructive auth expiry:** Added `expireSession()` in `student-app/store/authStore.ts` (called on 401 instead of destructive `logout()`, preserving `storedEmail`, `onboardingComplete`, and all local notes/summaries/offline saved items) and added an unmount draft flush in `student-app/app/(drawer)/notes/[id].tsx` so unsaved edits survive sudden redirects.
- **Validation:** `cd skeeme-go && go build ./... && go vet ./internal/... && go test ./...` passed; `tsc --noEmit` confirmed 0 new errors across all touched mobile files; `git diff --check` passed cleanly.
- **Remaining:** Deploy `skeeme-go` to production so unlimited Pro usage and backend `category` fields are live; optionally update Superwall paywall copy from `"30 ... daily"` to `"Unlimited"` once deployed.

### 2026-11-27 — Audit and sanitize raw error surfaces, usage-limit paywall placement, and Pro daily-limit messaging

- Added `getFriendlyErrorMessage(err, fallback)` in `student-app/lib/api.ts` to filter out raw Axios/network/SQL/JSON/internal error codes (`Request failed with status code …`, `Network Error`, `non_educational`, `incomplete_response`, etc.) and return clean user-facing copy.
- Fixed `student-app/app/(drawer)/(tabs)/library.tsx` to use Superwall's `feature_gate_trigger` placement (matching `notes/[id].tsx` and `PlanLimitModal.tsx`).
- Polished Pro daily-limit messaging in `student-app/components/PlanLimitModal.tsx` (`"Daily Pro limit reached"` with reset countdown; Free users continue routing straight to Superwall `feature_gate_trigger`, Guests to `save-study-plan`).
- Mapped `non_educational` / `incomplete_response` and sanitized stream/upload/grading/auth/save errors in `generate.tsx`, `flashcards/[id].tsx`, `flashcards/create.tsx`, `notes/[id].tsx`, `TheoryCard.tsx`, `FloatingSaveCapsule.tsx`, `socialAuth.ts` (removed Expo Go / `npx expo run:android` developer jargon), and `_layout.tsx` (`ErrorBoundary` hides raw JS `error.message` in production builds).
- Validation: `tsc --noEmit` confirmed 0 new errors across all touched files; `git diff --check` passed cleanly.

### 2026-11-27 — Gate Library study history to 5 recent AI items on Free vs. full history on Pro

- Updated `student-app/app/(drawer)/(tabs)/library.tsx` so Free and Guest users can always open all their notes plus their 5 most recent AI study items (`FREE_RECENT_HISTORY_LIMIT = 5` across summaries, quizzes, and flashcards), while older AI history cards render subtly dimmed with a `Pro` lock indicator and open the Superwall `feature_gate` paywall (`feature: 'history'`) — or `save-study-plan` for guests — on tap.
- Validation: `tsc --noEmit` confirmed 0 errors in `library.tsx`; `git diff --check` passed cleanly.

### 2026-11-27 — Update Superwall Pro paywall copy, remove mascot backdrop glow, and publish

- Updated the Pro paywall subtitle and all 4 benefit items in `superwall/paywalls/pro/messages/en.ts`.
- Removed `<div className="mascot-glow" />` from `superwall/components/SkeemyMascot.tsx` and the `.mascot-glow` rule from `superwall/design/base.css`.
- Validation: `npx tsc --noEmit` in `superwall/` passed; `npx superwall publish` built, pushed, and promoted `pro` (`296451`, version `3 → 4`) and `feature-gate` live (`2 paywalls live`); `git diff --check` passed cleanly.

### 2026-11-27 — Trigger `onboarding_trigger` paywall once right after `save-study-plan` signup

- Added `pendingPostSignupPaywall` (`requestPostSignupPaywall` / `consumePostSignupPaywall`) to `student-app/store/upgradeFlowStore.ts`.
- Requested the post-signup paywall for newly signed-up free users in `student-app/app/(onboarding)/save-study-plan.tsx` (Apple / Google Sign-In) and `student-app/app/otp.tsx` (Email verification).
- Added a one-time presentation effect in `student-app/app/_layout.tsx` gated by `appStorage` (`post_signup_paywall_shown_${user.id}`) that pushes `/paywall?fromOnboarding=true` (firing Superwall's `onboarding_trigger` placement) once the user lands on `(drawer)`, and simplified `handleNavigation` in `student-app/app/paywall.tsx` so dismissing pops cleanly back to Home.
- Validation: `tsc --noEmit` confirmed 0 errors across `upgradeFlowStore.ts`, `save-study-plan.tsx`, `otp.tsx`, `_layout.tsx`, and `paywall.tsx`; `git diff --check` passed cleanly.

### 2026-11-26 — Enable PostHog Session Replay, screen/touch tracking, and core product funnel events

- Installed `posthog-react-native-session-replay@1.6.0` in `student-app/package.json` and linked the native iOS pods (`PostHog 3.58.3`, `posthog-react-native-session-replay 1.6.0`) via `pod install`.
- Configured privacy-safe `sessionReplayConfig` (`maskAllTextInputs: true`, `maskAllImages: false`, `captureLog: true`, `captureNetworkTelemetry: true`, `throttleDelayMs: 1000`) and touch autocapture (`autocapture={{ captureScreens: false, captureTouches: true }}`) in `student-app/lib/posthog.tsx`.
- Wrapped the root app tree in `<OptionalPostHogProvider>` and enabled automatic `posthog.screen(currentRoute)` tracking on `segments` changes in `student-app/app/_layout.tsx`.
- Added 7 core product funnel events: `onboarding_started` (`app/(onboarding)/auth-select.tsx`), `onboarding_completed` (`app/(onboarding)/reminders.tsx`), `note_saved` (`lib/notesService.ts`), `summary_generated` (`app/(drawer)/summary.tsx`), `flashcards_generated` (`app/(drawer)/flashcards/create.tsx`), `quiz_completed` (`app/(drawer)/generate.tsx`), and `daily_glow_completed` (`lib/dailyBrightness.ts`).
- Validation: `pod install` in `student-app/ios` exited 0 (178 pods); `tsc --noEmit` confirmed 0 new errors across all touched files; `git diff --check` passed cleanly.
- Remaining: ensure `EXPO_PUBLIC_POSTHOG_API_KEY` is configured in EAS Environment Variables / Secrets before building for TestFlight, and verify Session Replay is toggled ON in PostHog Project Settings.

### 2026-11-26 — Align iOS/Expo version to `2.0.0` (build `1`) across `app.json`, `Info.plist`, `project.pbxproj`, and `package.json`

- Fixed the version/build-number mismatch (`1.2.5` / `6` vs `1.0` / `1`) by aligning all targets to `2.0.0` (build `1`): `student-app/app.json`, `student-app/ios/Skeeme/Info.plist`, `student-app/ios/Skeeme.xcodeproj/project.pbxproj` (`MARKETING_VERSION = 2.0.0`, `CURRENT_PROJECT_VERSION = 1`), and `student-app/package.json`.
- Validation: `plutil -lint student-app/ios/Skeeme/Info.plist student-app/ios/Skeeme.xcodeproj/project.pbxproj` passed (`OK`); JSON validation passed on `app.json` and `package.json`; `git diff --check` passed cleanly.

### 2026-11-26 — Present Settings and Support as Superwall-style rounded bottom drawer sheets & disable secondary exit-discount paywall

- Configured `settings` and `support` in `student-app/app/(drawer)/_layout.tsx` with `presentation: 'transparentModal'` and `animation: 'fade'`.
- Restyled `student-app/app/(drawer)/settings.tsx` and `student-app/app/(drawer)/support.tsx` as floating rounded bottom-drawer cards (`borderRadius: 34`, `marginHorizontal: 8`, `maxHeight: '84%'`, top grabber pill, top-right circular `X` close button, smooth non-bouncy `SlideInDown.duration(260).easing(Easing.out(Easing.cubic))` entrance, and `BlurView` + dimmed tap-to-dismiss backdrop matching Superwall's feature-gate drawer sheet); removed the `"Settings"` header title, duplicate `"Help & support"` row, and `Skeeme v{appVersion}` version label from `settings.tsx` (and codified no user-facing version strings in `AGENTS.md`).
- Removed the secondary `upgrade_discount_trigger` exit-offer trigger from `student-app/app/paywall.tsx` so dismissing a paywall returns directly to the app, added the `com.apple.developer.applesignin` (`Default`) entitlement to `student-app/ios/Skeeme/Skeeme.entitlements`, and updated `student-app/app/(onboarding)/save-study-plan.tsx` so iOS displays **Continue with Apple** only while Android displays **Continue with Google** only.
- Validation: `tsc --noEmit` confirmed 0 errors in `app/(drawer)/_layout.tsx`, `app/(drawer)/settings.tsx`, `app/(drawer)/support.tsx`, `app/paywall.tsx`, and `app/(onboarding)/save-study-plan.tsx`; `plutil -lint student-app/ios/Skeeme/Skeeme.entitlements` passed (`OK`); `git diff --check` passed cleanly.

### 2026-11-26 — Fix AnimatedSplash Reanimated 4 zero-height collapse behind Dynamic Island and storyboard yellow fallback

- Fixed `student-app/components/AnimatedSplash.tsx` collapsing to `height: 0` at `y = 0` (leaving Skeemy's eyes peeking behind the Dynamic Island and no yellow backdrop): separated `backdropAnimatedStyle` and `faceAnimatedStyle` (`useAnimatedStyle`) onto dedicated `<Animated.View>` wrappers with explicit `stageWidth × stageHeight` plain `<View>` layout containers, and replaced the outer `<Animated.View exiting={FadeOut}>` wrapper in `student-app/app/_layout.tsx` with a plain full-screen `<View pointerEvents="none">`.
- Updated `SplashScreenBackground` fallback color in `student-app/ios/Skeeme/SplashScreen.storyboard` and `student-app/ios/Skeeme/Images.xcassets/SplashScreenBackground.colorset/Contents.json` (`srgb`) to `#FBE930`.
- Validation: `tsc --noEmit` confirmed 0 errors in `AnimatedSplash.tsx` and `app/_layout.tsx`; `git diff --check` passed cleanly.

### 2026-11-25 — Full-bleed Skeemy Yellow app-icon splash & Spark Zoom Reveal transition

- Replaced both the native pre-splash and `AnimatedSplash` (`student-app/components/AnimatedSplash.tsx`) with a seamless full-bleed Skeemy Yellow (`#FBE930` / Display P3 `0.98560, 0.92784, 0.30960`) launch experience:
  - Regenerated `student-app/assets/images/splash-icon.png` (512×512) and all 6 `student-app/ios/Skeeme/Images.xcassets/SplashScreenLogo.imageset/` PNGs (`150`, `300`, `450` light & dark) with the transparent Skeemy face crest only so the whole screen acts as the app icon.
  - Updated `student-app/ios/Skeeme/Images.xcassets/SplashScreenBackground.colorset/Contents.json` and `student-app/app.json` (`expo-splash-screen` light & dark) to `#FBE930`.
  - Rebuilt `AnimatedSplash.tsx` to hand off pixel-for-pixel from the native launch screen (`150×150` centered face on `#FBE930`), run a quick spring pop (`0.92 → 1.08`), then execute a Spark Zoom Reveal (`scale 1 → 6.5` + fade out over ~`1.1s` total, respecting `useReducedMotion()`) directly into the Welcome / Home screen.
- Validation: `tsc --noEmit` confirmed 0 errors in `AnimatedSplash.tsx`; Swift asset generator succeeded (`YELLOW_SPLASH_FACE_OK`); `git diff --check` passed cleanly. Requires a native iOS rebuild (`npx expo run:ios`) for the native launch storyboard to pick up the new yellow background and face PNGs.

### 2026-11-24 — Style Quiz Report Retake Quiz CTA as Reminders' floating 3D gold/cobalt capsule

- Updated `student-app/app/(drawer)/(tabs)/history/[id].tsx` so the bottom **Retake Quiz** button matches `FloatingSaveCapsule` on Reminders (`reminders.tsx`): centered 3D `#FFD500` face with `T.primarySolid` border & 4px bottom lip (`capsuleBase`/`capsuleFace`, `height: 50`, `paddingHorizontal: 26`, press translateY `3px`) floating cleanly over a soft `LinearGradient` bottom fade.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `history/[id].tsx`; `git diff --check` passed cleanly.

### 2026-11-24 — Match Note Editor floating Liquid Glass pill on Quiz Report (Retake-only) and Summary

- Fixed the squished/transparent bottom floating pill in `student-app/app/(drawer)/(tabs)/history/[id].tsx` and `student-app/app/(drawer)/summary.tsx` to match `notes/[id].tsx`'s exact floating Liquid Glass pill (`LinearGradient` soft bottom fade + `<Glass glassEffectStyle="regular" fallbackColor={T.glassFallback}>` with `borderRadius: T.radii.pill` and `TouchableOpacity` inside `floatingPillRow` so iOS 26 `GlassView` preserves crisp horizontal icon+label alignment).
- Removed the `Flashcards` button from Quiz Report (`history/[id].tsx`) so the floating pill shows only **Retake Quiz**.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `history/[id].tsx` and 0 new errors in `summary.tsx`; `git diff --check` passed cleanly.

### 2026-11-24 — Standardize mobile network retry, reconnect refetching, and automatic recovery probe

- Fixed offline recovery deadlock where a transient request timeout while Wi-Fi stayed connected set `connectionState = 'offline'`, causing `ServiceHealthMonitor` (`if (connectionState === 'offline') return`) to stop probing permanently:
  - `student-app/lib/api.ts`: Increased GET retries to `MAX_RETRIES = 2` with exponential backoff + jitter (`~1.2s`, `~2.6s`) and `noRetry` opt-out for lightweight probes; only marks `connectionState = 'offline'` when `NetInfo` reports radio/reachability disconnected (`serverDown` otherwise).
  - `student-app/components/QueryProvider.tsx`: Enabled `refetchOnReconnect: 'always'`, `refetchOnWindowFocus: true` wired to React Native `AppState` (`focusManager`), and 2-attempt exponential query retry on transient network drops.
  - `student-app/app/_layout.tsx` (`ServiceHealthMonitor`): Added exponential-backoff recovery probing (`3s → 6s → 12s → 15s` cap while active and disconnected, plus instant probe on `NetInfo` reconnect or `AppState === 'active'`) that flips `connectionState` back to `'online'` and triggers `queryClient.refetchQueries({ type: 'active' })`.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `lib/api.ts`, `components/QueryProvider.tsx`, and `app/_layout.tsx`; `git diff --check` passed cleanly.

### 2026-11-24 — Simplify Quiz Report hero, switch bottom docks to regular `<Glass>` floating pill scroll blur, and codify no-subtext design rule

- Codified permanent UI & Design Criteria in `AGENTS.md`: minimal component density with zero subtexts/helper hints, and centered borderless `<Glass>` floating pills whose blur strengthens on scroll (`glassEffectStyle="clear"` → `"regular"`) with **no** full-width blur rectangle behind controls.
- Simplified `student-app/app/(drawer)/(tabs)/history/[id].tsx`:
  - Removed the top hero wrapper card, percentage block, tier/duration badges, verdict subtexts, mastery bar, question circuit strip, `YOUR PICK`/`CORRECT` option subtext tags, and `Explain all` button.
  - Left only the centralized `AnimatedMascot` above the 3 Bento tiles (`Correct`, `Missed`, `Difficulty`), a clean single-row `All / Missed / Correct` segmented track, and clean question cards.
  - Replaced the bottom dock and smeared full-width `BlurView` rectangle with our regular centered `<Glass>` floating pill scroll blur (`Retake Quiz | Flashcards`) — and updated `student-app/app/(drawer)/summary.tsx` (`Quiz Me | Flashcards`) to use the same centered `<Glass>` floating pill scroll blur.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `history/[id].tsx` and 0 new errors in `summary.tsx`; `git diff --check` passed cleanly.

### 2026-11-24 — Sync Notes to cloud (`ai_preferences.study_notes`) and redesign Quiz Report (`history/[id].tsx`)

- **Cloud Notes Sync (`student-app/lib/notesService.ts`):**
  - Previously, Notes were stored only in local `FileSystem.documentDirectory` (`skeeme_study_notes_v1.json`), so simulator resets (`clearState: true`) or re-logins on a clean install lost Notes while Quizzes and Flashcards restored from Postgres.
  - Added bidirectional cloud sync via `POST /api/v2/student/preferences` (`ai_preferences.study_notes` & `ai_preferences.study_notes_deleted_ids`): `saveNote()` and `deleteNote()` persist locally in 0ms and sync to the user's Postgres `ai_preferences` column in the background, and `getStoredNotes()` merges remote `study_notes` from `user.ai_preferences` with local notes by `id` and `updatedAt`.
- **Quiz Report Redesign (`student-app/app/(drawer)/(tabs)/history/[id].tsx`):**
  - Rebuilt the legacy Quiz Report screen into an interactive **Wattage Diagnostic** matching Skeeme's design system (`useDashboardTheme`, `Allo-Bold` / `Allo-Medium`, Streamline Stickies Duo icons, Light & OLED Dark Mode):
    - **Wattage Diagnostic Hero Card:** Tier badge (`FULL WATTAGE · A+`, `BRIGHT SPARK · B+`, `WARMING UP · C`, `FILAMENT RECHARGE`), duration chip, editorial tabular score + animated Skeemy (`celebrates` / `encourages` / `error`), proportional dual-tone mastery bar, and an interactive **Question Circuit Strip** where tapping any numbered node (`1..N`) jumps and highlights that question card.
    - **Interactive Bento Telemetry & Filter Bar:** Tap-to-filter `Correct` and `Missed` bento tiles, segmented `All / Missed / Correct` filter pills, and a 1-tap `Explain all / Collapse` toggle.
    - **Editorial Question Breakdown Cards:** Colored left status spine, explicit `YOUR PICK` vs `CORRECT` option tags, and warm gold/cobalt **"Skeemy's Breakdown"** AI explanation callout.
    - **Floating Scroll-Blurred Dual 3D Capsule Dock:** Progressive 3-tier `BlurView` + `LinearGradient` backdrop with floating **`Retake Quiz`** and **`Flashcards`** 3D capsules pre-filled with the quiz topic.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `lib/notesService.ts` and `app/(drawer)/(tabs)/history/[id].tsx`; `git diff --check` passed cleanly.

### 2026-11-24 — Replace pre-splash lightbulb mascot with Skeemy rounded-squircle app logo

- Regenerated `student-app/assets/images/splash-icon.png` (512×512) and all 6 native iOS `student-app/ios/Skeeme/Images.xcassets/SplashScreenLogo.imageset/` PNGs (`1x`/`2x`/`3x` light & dark) using our rounded-squircle Skeemy app logo (`Skeemy.icon` Display P3 yellow + face crest) instead of `encourages-poster.png`.
- Validation: verified rendered PNG assets visually (`splash-icon.png` and `SplashScreenLogo.imageset/image@3x.png`); `git diff --check` passed cleanly. Requires a native iOS rebuild (`npx expo run:ios`) for the native launch storyboard to display the updated `Assets.car` image.

### 2026-11-24 — Fix Home shrunk Skeemy layout floor, simulator `missing_end` mascot recovery, and RevenueCat verbose log spam

- Fixed Home `DailyBrightnessSection` (`student-app/components/dashboard/DailyBrightnessSection.tsx`) shrinking Skeemy to `100px` when `useWindowDimensions()` transiently reports a keyboard-reduced window height during onboarding/route transitions: floored viewport dimensions with `Dimensions.get('screen')` and raised the minimum mascot size floor from `100` to `185`.
- Handled transient Masko `missing_end` errors (caused by software HEVC decode lagging wall-clock on the x86_64 iOS Simulator under Metro/Maestro CPU load) in `student-app/components/AnimatedMascot.tsx` and `student-app/components/StudyGlowMascot.tsx` by quietly restarting playback in place instead of throwing a RedBox `console.error` or hiding the mascot behind the static poster on exponential backoff.
- Lowered `__DEV__` RevenueCat log verbosity in `student-app/lib/revenuecat.ts` from `LOG_LEVEL.VERBOSE` to `LOG_LEVEL.WARN` to eliminate 80+ lines of `DEBUG [RevenueCat]` and `Purchases-LogHandlerEvent` noise on reloads.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors across all 4 modified files; `git diff --check` passed cleanly.

### 2026-11-23 — Add Maestro E2E simulator test suite (`student-app/.maestro/`)

- Created `student-app/.maestro/` automated simulator test flows matching real screen labels and accessibility targets for `com.skeeme.app`:
  - `student-app/.maestro/config.yaml`: Maestro suite configuration and ordered flow execution.
  - `student-app/.maestro/01-guest-onboarding-and-walkthrough.yaml`: Fresh-install onboarding (`clearState: true`) through all 6 steps + guided Home `+` spotlight → first note → first Spark (`Summary`) → Summary viewer → Save Study Plan handoff.
  - `student-app/.maestro/02-notes-spark-and-free-limits.yaml`: Note creation, quiet word-count metadata row, 3D Save capsule, top-right `Spark` Liquid Glass menu (`Summary`, `Quiz`, `Flashcards`), and bottom `Image | Doc` pill / Free feature-gate paywall trigger.
  - `student-app/.maestro/03-daily-glow-full-loop.yaml`: Summary & Flashcard generation flows + Home `Your Daily Glow` (`1/3 → 3/3`) verification.
  - `student-app/.maestro/04-profile-settings-and-paywall.yaml`: Profile tab, `Study history`, `Daily goals`, `Reminders`, and Pro upgrade paywall verification.
  - Added `student-app/.maestro/README.md` and `test:e2e*` npm scripts in `student-app/package.json`.
- Validation: validated `student-app/package.json` JSON syntax and `.maestro/*.yaml` structure; `git diff --check` passed cleanly.

### 2026-11-23 — Fix 3/3 Full Daily Glow Skeemy looping (`Celebrates` stays on loop without replaying earlier stages)

- Diagnosed both causes of Skeemy replaying `Idle → Encourages → Celebrates` and dropping back out of happy dancing mode at `3 / 3`:
  1. Masko graph rule: `Celebrates → Encourages` in `student-app/components/studyGlowDelivery.json` had `"conditions": [{ "op": ">=", "input": "node::loopCount", "value": 1 }]`, auto-exiting `Celebrates` after 1 loop. Changed the bundled edge condition to `behavior::celebrate == false` and added `patchCelebratesLoop()` in `student-app/lib/studyGlowRuntime.ts` so remote deliveries (Android fallback) are normalized identically.
  2. Player transitions: updated `student-app/components/StudyGlowMascot.tsx` and `student-app/lib/skeemyController.ts` so `mode === 'celebrates'` keeps looping if already on `Celebrates`, smoothly transitions from `Encourages` on live `2/3 → 3/3` progression without calling `reset()`, and cuts straight to `Celebrates` via `player.preview.showPose(celebratesId)` when opening/focusing already at `3 / 3`.
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `StudyGlowMascot.tsx`, `studyGlowRuntime.ts`, and `skeemyController.ts`; `studyGlowDelivery.json` parsed cleanly; `git diff --check` passed cleanly.

### 2026-11-23 — Float Summary viewer bottom action capsules with scroll-reactive progressive blur

- Updated `student-app/app/(drawer)/summary.tsx` to replace the flat semi-opaque `bottomDock` bar and top hairline border behind the **Quiz Me** and **Flashcards** (and guest CTA) capsules:
  - Removed `bottomDock` box background and `borderTopWidth`, set `pointerEvents="box-none"`, and deepened floating capsule shadows on the solid `capsulePrimaryBase` / `capsuleSecondaryBase` views.
  - Added a `pointerEvents="none"` progressive 3-tier `BlurView` backdrop (`100%`, `76%`, `54%` height) paired with a Reanimated scroll-driven `LinearGradient` veil (`dockFadeAnimatedStyle` via `viewerScrollY` on the viewer `ScrollView`) so blur intensity deepens cleanly when scrolling (`isViewerScrolled` hysteresis) while avoiding non-1.0 parent alpha on `UIVisualEffectView`.
  - Increased viewer `ScrollView` `paddingBottom` (`+124`) so the last takeaway/mindmap card clears the floating buttons cleanly.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json | grep "summary\.tsx"` confirmed 0 new TypeScript errors (only the 3 pre-existing RN 0.88 `TextInput` ref errors); `git diff --check student-app/app/(drawer)/summary.tsx` passed cleanly.

### 2026-11-23 — Replace legacy "S" app icon and pre-splash screen with Skeemy iOS 26 Liquid Glass icon (`Skeemy.icon`)

- Copied user's Icon Composer bundle into `student-app/assets/images/Skeemy.icon` and wired it for iOS 26 Liquid Glass:
  - Added `"icon": "./assets/images/Skeemy.icon"` under `expo.ios` in `student-app/app.json`, copied to `student-app/ios/Skeeme/Skeemy.icon`, registered as `folder.iconcomposer.icon` in `student-app/ios/Skeeme.xcodeproj/project.pbxproj`, set `ASSETCATALOG_COMPILER_APPICON_NAME = Skeemy` on Debug & Release, and removed legacy `AppIcon.appiconset`.
  - Generated matching Display P3 golden-yellow 1024×1024 `student-app/assets/images/icon.png`, 48×48 `favicon.png`, and safe-zone transparent `adaptive-icon.png` (with Android `adaptiveIcon.backgroundColor: "#FBE930"`).
- Replaced the old "S" pre-splash screen with Skeemy (`encourages-poster.png`) across `student-app/assets/images/splash-icon.png` and all 6 native iOS `student-app/ios/Skeeme/Images.xcassets/SplashScreenLogo.imageset/` PNGs (1x/2x/3x light & dark), and aligned splash backgrounds to `#F7F9FC` light / `#000000` pure OLED dark in both `student-app/app.json` and `SplashScreenBackground.colorset/Contents.json`.
- Validation: `plutil -lint student-app/ios/Skeeme.xcodeproj/project.pbxproj` passed (`OK`); JSON validation passed on `app.json` and `SplashScreenBackground.colorset/Contents.json`; `git diff --check` passed cleanly. Requires a native iOS rebuild (`cd student-app && npx expo run:ios`) to see the new icon & pre-splash on simulator/device.

### 2026-11-23 — Publish Superwall paywalls v3 (Yearly 50% OFF FIRST YEAR card redesign)

- Redesigned `superwall/components/PlanSelector.tsx`, `superwall/design/base.css`, and message catalogs in `superwall/paywalls/pro/` & `superwall/paywalls/feature-gate/`:
  - Switched the plan selector to full-width stacked Yearly + Monthly cards so the introductory Yearly offer communicates clearly without cramping or competing with yearly-vs-monthly savings percentages.
  - When Yearly has an introductory discount (`classifyIntroOffer()` → `intro_discount`), renders **`50% OFF FIRST YEAR`** (computed dynamically from store prices; no `Save 58%` badge), **`$17.49`** as the bold current price with **`$34.99`** crossed out above it, the localized monthly equivalent (**`$1.46/month`**) in a warm Skeeme gold pill, and **`Then $34.99/year`** underneath for renewal transparency.
  - Kept the Monthly card clean and compact with no subtext (`Monthly` + `$6.99 / month`), and cleaned up 3 CSS token lint warnings (`var(--radius-lg)`, `var(--text-sm)`).
- Validation: `cd superwall && npm run typecheck` passed with 0 errors; `superwall publish superwall` built with 0 warnings and promoted v3 live for both `296451` (`pro`) and `296450` (`feature-gate`); `git diff --check` passed cleanly.

### 2026-11-23 — Publish Superwall paywalls v2 (fix bottom peeking, paid yearly intro CTA, remove `SKEEME PRO` pill & plan subtexts)

- Updated `superwall/components/PlanSelector.tsx`, `superwall/design/base.css`, `superwall/paywalls/pro/`, and `superwall/paywalls/feature-gate/`:
  - Added `classifyIntroOffer()` so paid introductory discounts (`rawTrialPeriodPrice > 0` or `trialPeriodDays > 60`, e.g. Yearly's discounted first year) render `"Claim discount · {price}"` / `"Claim discount"` instead of `"Start 365-day free"`, while genuine `$0` free trials (e.g. Monthly 7-day trial) still render `"Start 7-day free"`.
  - Set `--sw-page-inset-bottom: 0px` and opaque bottom fade on `.actions` / `.sheet-actions` so plan cards never peek underneath `"Restore purchases · Terms · Privacy"`, and tightened hero/benefit spacing so the full paywall fits cleanly above the fold.
  - Removed the `"SKEEME PRO"` pill badge from both paywalls (`pro` and `feature-gate`) and removed the subtext lines from both Monthly and Yearly plan cards.
- Validation: `cd superwall && npm run typecheck` passed with 0 errors; `superwall publish superwall` pushed and promoted v2 live for both `296451` (`pro`) and `296450` (`feature-gate`); `git diff --check` passed cleanly.

### 2026-11-23 — Upgrade `expo-superwall` to `1.9.0` (`SuperwallKit 4.19.1`)

- Upgraded `expo-superwall` from `^1.1.4` (`SuperwallKit 4.15.3`) to `^1.9.0` (`SuperwallKit 4.19.1` via SPM) in `student-app/package.json` (including `allowScripts`), `student-app/package-lock.json`, and iOS Pods (`student-app/ios/Podfile.lock` / workspace).
- Validation: `tsc --noEmit` on `student-app/` confirmed 0 errors in `lib/monetization.tsx`, `app/paywall.tsx`, and `components/PlanLimitModal.tsx`; `cd student-app/ios && pod install` completed cleanly (176 pods installed, `SuperwallKit 4.19.1` linked via SPM). Requires a native iOS rebuild (`npx expo run:ios`) to run the new SDK on device/simulator.

### 2026-11-23 — Build code-first Superwall paywalls (`Skeeme Upgrade` & `Skeeme Feature Gate`) and wire feature-by-feature paywall UX

- Scaffolded `superwall/` connected to Skeeme iOS (`47457`) with Skeeme's design system (`#F7F9FC` alabaster, `#FFFFFF` cards, `#101B54` ink, `#0755B5` cobalt, `#FFD500` gold CTA, plus OLED `#000000` dark mode via `:root.dark`), animated encouraging Skeemy (`SkeemyMascot.tsx` with HEVC-alpha `.mov` + 360px Retina PNG fallback), and shared Yearly + Monthly `PlanSelector.tsx` (`com.skeeme.app.pro_yearly`, `com.skeeme.app.pro_monthly`):
  - `superwall/paywalls/pro/` (**Skeeme Upgrade**): fullscreen main paywall with animated Skeemy hero, 4 accurate Pro benefit rows, Yearly/Monthly selector with dynamic savings badge, sticky gold/cobalt CTA, Restore, Terms & Privacy.
  - `superwall/paywalls/feature-gate/` (**Skeeme Feature Gate**): 76%-height rounded `drawer` sheet that reads placement `params` (`feature`, `count`, `resetIn`) to render tailored warm copy for `notes_image`, `notes_doc`, `quiz_length`, `flashcard_length`, `daily_quiz`, `daily_flashcard`, and `daily_summary`, plus a `plans` detail route.
- Wired feature-by-feature Superwall placements, attribution, and post-upgrade continuity in `student-app/`:
  - Added `student-app/store/upgradeFlowStore.ts` (`pendingAction` → `completedAction` promotion on purchase/restore + `formatTimeUntilMidnightUtc()`).
  - Updated `student-app/lib/monetization.tsx` & `student-app/app/paywall.tsx` to forward `placement` + `params` (`feature`, `count`, `resetIn`) to Superwall `registerPlacement`, capture PostHog attribution, fall back from `feature_gate_trigger` to `upgrade_trigger` on stale-cache `PlacementNotFound`, and throttle the exit discount offer (`upgrade_discount_trigger`) to at most once every 7 days on full-paywall exits only.
  - Updated `student-app/components/PlanLimitModal.tsx` (routes Free users straight into Superwall `feature_gate_trigger`, Guests to `save-study-plan`, and modernizes fallback UI), `student-app/components/CooldownModal.tsx` (calm breather copy; removed inaccurate `"15/min"` Pro CTA), and `student-app/app/(drawer)/summary.tsx` (suppressed duplicate red error on `daily_limit_reached`).
  - Wired `student-app/app/(drawer)/notes/[id].tsx` (`notes_image` & `notes_doc` drawer + post-upgrade auto-picker resume + non-blocking paste/extract trim hint), `student-app/components/quiz/QuizSetupView.tsx` & `student-app/components/flashcards/FlashcardEditor.tsx` (`quiz_length` / `flashcard_length` drawer + post-upgrade count auto-select), and `profile.tsx` / `settings.tsx` attribution params.
- Validation: `cd superwall && npx superwall build` built both snapshots with 0 warnings; `cd superwall && npm run typecheck` passed with 0 errors; `cd superwall && npx superwall push` pushed sealed versions and `superwall promote superwall --no-interactive` promoted both live (`pro` `296451` v1 & `feature-gate` `296450` v1 on Skeeme iOS `47457`); created campaign `120428` (`feature_gate_trigger`, placement `158465`, audience `207682` `"Users without Pro"` with `no_active_entitlements`, variant `713330` → `296450` 100%) and updated `upgrade_trigger` (`116116`, variant `713335` → `296451` 100%) and `onboarding_trigger` (`116117`, variant `713337` → `296451` 100%); `tsc --noEmit` on `student-app/` confirmed 0 new errors across all modified files; `git diff --check` passed cleanly.

### 2026-11-23 — Add `STORYLINE.md` documenting Skeeme's app narrative

- Created `STORYLINE.md` at the repository root summarizing the app's narrative arc: Skeemy's living filament stages (`0 / 3` → `3 / 3` Full Glow), the core `Capture → Spark → Daily Glow` workflow, the first-time guest walkthrough arc, and brand voice principles aligned with `PRODUCT.md`.
- Validation: `git diff --check` passed cleanly (documentation-only change).

### 2026-11-23 — Redesign Note editor chrome (Option 2 "Spark" popover + unified bottom dock) & enforce 200-word Free limit

- Updated `student-app/app/(drawer)/notes/[id].tsx`:
  - Removed the inline `Summary · Quiz · Flashcards` strip between Title and Body so the note reads cleanly as paper.
  - Replaced the top-right word-count pill with a **`Spark`** pill (`WandIcon` + `"Spark"`) next to Share PDF; tapping it dismisses the keyboard and opens a top-right `<Modal>` Liquid Glass popover matching `CreateBottomSheet` (`T.radii.popover` glass card, `minHeight: 56` rows with 30px icons and press scale, hairline separators, no trailing arrows, tap-outside dismiss).
  - Moved word count and save timestamp into a quiet metadata row under the Title (`N words` for Pro and during the guest walkthrough; `N / 200 words` with amber warning + tappable `Upgrade` chip when a Free user hits the cap).
  - Merged `Image` and `Doc` into a single unified Liquid Glass pill (`attachDockGlass` with hairline divider, no transparent-view shadow warning) over a subtle `LinearGradient` bottom fade so scrolling text never clashes beneath the floating dock; preserved the appearing 3D `Save` capsule and guest walkthrough spotlight.
- Updated `student-app/lib/notesService.ts` & `student-app/app/(drawer)/notes/[id].tsx`:
  - Reduced `FREE_NOTE_WORD_LIMIT` from `500` to `200`, upgraded `clampToWordLimit()` to preserve paragraph newlines, and enforced the hard 200-word cap for Free users after the walkthrough (`enforceFreeWordLimit = !isPro && !isGuestWalkthroughActive`) across typing, pasting, and document extraction (no word limit during the first walkthrough note; returning to a longer walkthrough note preserves existing text while blocking typing more and allowing edits down).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` confirmed 0 errors in `notesService.ts` and 0 new errors in `notes/[id].tsx` (only pre-existing RN 0.88 `TextInput` ref errors); `git diff --check` passed cleanly.

### 2026-11-23 — Fix Study history redirect & shadow warning, Daily goals mascot Fabric recycle, and Pro-only Recent Summaries

- Fixed Study history bouncing back to Home in `student-app/app/(drawer)/(tabs)/_layout.tsx`: removed `options={{ href: null }}` from `library`, `history`, and `chat` `<Tabs.Screen>` declarations (Expo Router SDK 58 maps `href: null` to `hidden: true` and redirects away from hidden tabs to the first visible tab; the custom `tabBar` already renders only `primaryTabs` `index` and `profile`).
- Fixed Fabric `RCTViewComponentView` shadow efficiency warning in `student-app/app/(drawer)/(tabs)/_layout.tsx`: replaced the transparent `pillShadow` wrapper (which applied shadow props with no solid `backgroundColor`) with a plain layout wrapper `pillWrap` around `<Glass>`.
- Fixed `AnimatedMascot` starting frozen on the final winking thumbs-up frame on Daily goals after saving Reminders in `student-app/components/AnimatedMascot.tsx`: added synchronous `useLayoutEffect` unmount `playerRef.current?.reset()` and unconditional mount/`clip`/`playbackKey` `reset()` + `play()` so React Native Fabric never recycles a paused `MaskoNativeView` mid-clip onto the next screen.
- Updated `student-app/app/(drawer)/summary.tsx`: renamed `"SAVED SUMMARIES"` to `"RECENT SUMMARIES"` and gated the section on `isPro` (`!isGuest && (plan_name === 'pro' || plan_name === 'max' || is_premium === true)`) so Free and Guest users do not see it.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` confirmed 0 errors in `(tabs)/_layout.tsx` and `AnimatedMascot.tsx`, and 0 new errors in `summary.tsx` (only pre-existing RN 0.88 `TextInput` ref errors); `git diff --check` passed cleanly.

### 2026-11-23 — Add Home Screen Quick Actions (`expo-quick-actions`)

- Installed `expo-quick-actions` (alongside `expo-widgets` and `@expo/ui` in `student-app/package.json`; kept only `"expo-quick-actions"` enabled in `student-app/app.json` for now per user request).
- Added `student-app/lib/quickActions.ts` (`useQuickActionHandler`) and wired it in `student-app/app/_layout.tsx` to register 4 iOS/Android app-icon long-press actions with SF Symbols and Expo Router cold-start/warm-resume navigation:
  - **New Note** (`symbol:square.and.pencil` → `/(drawer)/notes/new`)
  - **Flashcards** (`symbol:rectangle.stack` → `/(drawer)/flashcards/create`)
  - **Quiz** (`symbol:checkmark.circle` → `/(drawer)/generate`)
  - **Summary** (`symbol:doc.text` → `/(drawer)/summary`)
  (clean single-line labels with no subtitles)
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` confirmed 0 errors in `lib/quickActions.ts` and `app/_layout.tsx`; `git diff --check` passed cleanly. Note: requires a native rebuild (`npx expo run:ios` / EAS build) for iOS/Android to surface the new quick-action menu items.

### 2026-11-23 — Replace interrupting global network modal with silent offline mode + inline red-mascot generation errors

- Disabled the interrupting global network error sheet (`GlobalErrorModalWrapper`) in `student-app/app/_layout.tsx` and updated `student-app/lib/api.ts` so network/server outages silently switch `connectionState` to `'offline'` / `'serverDown'` (with `globalError: null`) instead of popping a blocking modal over Home or saved content.
- Exported `OFFLINE_ERROR_MESSAGE`, `isCurrentlyOffline()`, `checkIsOffline()`, and `isNetworkUnavailableError()` from `student-app/lib/api.ts`.
- Wired pre-flight offline detection across all AI generation triggers so tapping **Generate** / **Let's go** or transforming a note while offline skips the glowing thumbs-up loading mascot completely and immediately shows the red sad mascot (`error`) with `"You're offline. Connect to the internet and try again."` and **Try again**:
  - `student-app/components/dashboard/FloatingSaveCapsule.tsx` (covers Summary creator, Flashcards creator, and settings save capsules).
  - `student-app/app/(drawer)/generate.tsx` (covers Quiz creator & note-to-quiz auto-start).
  - `student-app/app/(drawer)/summary.tsx` (covers note-to-summary auto-start).
  - `student-app/app/(drawer)/notes/[id].tsx` & `student-app/app/(drawer)/flashcards/[id].tsx` (covers note-to-flashcards offline launch via `'offline'` deck placeholder that creates the deck and streams on **Try again** once back online).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` confirmed 0 new TypeScript errors across `lib/api.ts`, `app/_layout.tsx`, `FloatingSaveCapsule.tsx`, `generate.tsx`, `flashcards/[id].tsx`, `summary.tsx`, and `notes/[id].tsx`; `git diff --check` passed cleanly.

### 2026-11-22 — Implement full Dark Mode palette and instant Light / Dark / System switching

- Built Skeeme's reactive Dark Mode design token engine in `student-app/components/dashboard/dashboardTokens.ts`:
  - Added `LIGHT_DASHBOARD_THEME`, `DARK_DASHBOARD_THEME` (pure OLED black & neutral charcoal surface hierarchy `#000000` / `#121214` / `#1C1C1E` with neutral borders `#222225`/`#2C2C2E`, crisp `#FFFFFF` ink, lifted cobalt `#3B8CFF`, Skeeme gold `#FFD500`, high-contrast `goldCtaBg`/`goldCtaText`, dark-safe `accentSubtle`/`accentBorder`/`accentInk`, `successBg`, `destructiveBg`, and neutral dark glass/scrim tokens), `getDashboardTheme()`, and `useDashboardTheme()`.
  - Harmonized legacy `Palette.dark` in `student-app/constants/theme.ts` and root splash/stack surface in `student-app/app/_layout.tsx` (`#000000` / `#F7F9FC`) to true black & neutral charcoal (no dark-blue surface tint).
- Hardened instant Light / Dark / System switching:
  - Updated `student-app/store/authStore.ts` (`setTheme`) to call `Appearance.setColorScheme(...)` synchronously before persisting to storage so native controls, Liquid Glass, keyboards, and `StatusBar` switch on the same frame.
  - Upgraded `student-app/hooks/use-color-scheme.ts` to combine `useRNColorScheme()` with `Appearance.addChangeListener` + live `Appearance.getColorScheme()` sync when switching into `system` mode.
  - Replaced raw `react-native` `useColorScheme` imports with `@/hooks/use-color-scheme` across `app/billing.tsx`, `app/+not-found.tsx`, `components/PlanLimitModal.tsx`, `components/CooldownModal.tsx`, `components/quiz/TheoryCard.tsx`, `components/ui/FollowUpChatModal.tsx`, `components/ui/IosCard.tsx`, `components/ui/IosPillButton.tsx`, `components/ui/PasswordField.tsx`, `components/liquid-glass/GlassSurface.tsx`, and the onboarding screens/components (`start.tsx`, `study-challenges.tsx`, `explanation-preferences.tsx`, `personalized-plan.tsx`, `OnboardingCard.tsx`, `OnboardingFooter.tsx`, `OnboardingProgress.tsx`, `OnboardingQuestion.tsx`).
- Migrated all active app screens and chrome to `useDashboardTheme()` + memoized `createStyles(T)` with reactive `<StatusBar style={T.statusBarStyle} />` and `BlurView`/`Glass` tints:
  - **Shell & Home:** `components/ui/Glass.tsx`, `app/(drawer)/(tabs)/_layout.tsx`, `app/(drawer)/(tabs)/index.tsx` (adapts StatusBar to `light` on night sky while keeping `HomeWeatherBackground.tsx` driven strictly by local time of day, independent of Light/Dark mode), `app/(drawer)/(tabs)/create.tsx`, `components/dashboard/DailyBrightnessSection.tsx`, `components/dashboard/LearningPlanOverview.tsx`, `components/dashboard/CreateBottomSheet.tsx`.
  - **Profile, Settings & Sub-screens:** `app/(drawer)/settings.tsx`, `app/(drawer)/(tabs)/profile.tsx` (including dark frosted big-lock overlay on guest Study Setup), `app/(drawer)/preferences.tsx`, `app/(drawer)/daily-goals.tsx`, `app/(drawer)/reminders.tsx`, `app/(drawer)/(tabs)/history/index.tsx`, `app/(drawer)/(tabs)/library.tsx`, `app/(drawer)/support.tsx`.
  - **Notes, Flashcards, Quizzes, Summary & Shared Modals:** `components/ui/SkeemyGenerationState.tsx`, `components/dashboard/FloatingSaveCapsule.tsx`, `components/GlobalErrorModal.tsx`, `app/(drawer)/notes/[id].tsx`, `app/(drawer)/notes/index.tsx`, `app/(drawer)/flashcards/[id].tsx`, `app/(drawer)/flashcards/create.tsx`, `app/(drawer)/(tabs)/history/saved/flashcards/[id].tsx` (dark warm-navy `#1A2034` flipped back card + contrast-split secondary/gold capsule labels), `components/flashcards/FlashcardEditor.tsx`, `app/(drawer)/generate.tsx`, `app/(drawer)/(tabs)/history/saved/quiz/[id].tsx`, `app/(drawer)/summary.tsx`, `components/quiz/MCQCard.tsx`, `components/quiz/QuizSetupView.tsx` (also preserved Reanimated 4 style separation on animated cards/wheels).
  - **Email Auth Screens:** `components/auth/AuthPrimitives.tsx`, `app/login.tsx`, `app/signup.tsx`, `app/forgot-password.tsx`, `app/otp.tsx`, `app/new-password.tsx`.
- Turned off `DEV_RESET_WALKTHROUGH_ON_RELOAD` (`false`) in `student-app/store/guestWalkthroughStore.ts` so app reloads preserve the current session and land directly on the Home dashboard without resetting the guest walkthrough or rotating `guest_device_id`.
- Validation:
  - `grep -rn 'StatusBar style="dark"' student-app/app student-app/components` returned 0 matches.
  - `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` confirmed 0 new TypeScript errors across all modified files (including `guestWalkthroughStore.ts`; only pre-existing RN 0.88 `ScrollView`/`TextInput` ref typing mismatches remain).
  - `git diff --check` passed cleanly.

### 2026-11-22 — Auto-start AI generation directly from notes (skip intermediate creator forms)

- Updated `student-app/app/(drawer)/notes/[id].tsx`:
  - Added word-boundary note title derivation (`buildCleanNoteTitle`) so untitled notes never slice words mid-character.
  - Updated `handleTransformNote` so tapping **Flashcards** skips `/(drawer)/flashcards/create` completely, creates the deck directly via `createDeckFromTopic(cleanTitle, 10)`, hands off the full note content via `setFlashcardNoteContent`, and pushes straight to `/(drawer)/flashcards/[id]` with `autoStart: 'true'`.
  - Updated **Summary** and **Quiz** taps to pass `autoStart=true` alongside `fromNote=true` with a live `"Starting ..."` pill indicator preventing double-taps.
- Updated `student-app/app/(drawer)/generate.tsx` to immediately start `streamQuizGenerate` using the full note `content` (plus `extraction_id` if present) when `fromNote=true&autoStart=true`, skipping `QuizSetupView`.
- Updated `student-app/app/(drawer)/summary.tsx` to render a full-screen Skeemy lighting-up loading view immediately when `fromNote=true&autoStart=true`, run `generateAiSummary` directly with the full note `content`, and open straight into the generated summary reader.
- Added reusable `student-app/components/ui/SkeemyGenerationState.tsx` rendering the glowing thumbs-up mascot (`animation="success"`) for loading states and the red sad mascot (`animation="error"`, `"Skeemy lost the spark"`, 3D `"Try again"` + `"Go back"` buttons) for error states, wired across `summary.tsx`, `generate.tsx`, and `flashcards/[id].tsx`.
- Rebuilt `student-app/app/(drawer)/flashcards/[id].tsx` to match the redesigned physical 3D Fanned Flashcard Stage from `history/saved/flashcards/[id].tsx` (circular back button, compact progress track + counter pill, 3D Y-axis flipping front/gold-illuminated back cards, dual 3D tactile Back/Next/Finish capsules, and `celebrates` completion screen with `"Save & Sign Up"` for guests) while preserving live SSE streaming, deck persistence, Daily Brightness/streak sync, and `SkeemyGenerationState` thumbs-up loading / red sad error screens; removed all loading subtexts across `summary.tsx`, `generate.tsx`, and `flashcards/[id].tsx`.
- Rebuilt `student-app/app/(drawer)/generate.tsx` quiz runner and results views to match the redesigned `history/saved/quiz/[id].tsx` screen pixel-for-pixel (circular back button, compact progress track + counter/timer pill, `MCQCard` / `TheoryCard`, springing centered 3D Gold/Cobalt `Next` / `Finish` capsule, and score-reactive `celebrates` / `encourages` / `error` mascot results screen with 3-column Bento Breakdown and dual 3D `Retake` + `Save & Sign Up` / `Done` capsules), while preserving `QuizSetupView`, live SSE streaming, note-content auto-start, quiz history & Daily Brightness persistence, and `SkeemyGenerationState` thumbs-up loading / red sad error screens; also capped guest `maxQuizCount` to 10.
- Fixed SSE error parsing in `student-app/lib/aiStream.ts` to inspect both `event.data` and `event.message` (where `react-native-sse` places HTTP 429 JSON bodies), ensuring `guest_limit_reached` and `daily_limit_reached` always trigger their target modals/screens and never leak raw JSON or technical error codes.
- Updated `student-app/components/ui/SkeemyGenerationState.tsx` and `student-app/components/dashboard/FloatingSaveCapsule.tsx`: added `toFriendlyErrorMessage` sanitization so raw JSON/technical strings are never rendered, and added `stopAfterMs={4800}` on the red sad `error` mascot (and `stopAfterMs={5140}` on the thumbs-up `success` mascot) so animations rest on their final frame without looping.
- Extended temporary `__DEV__`-only `DEV_RESET_WALKTHROUGH_ON_RELOAD` into `student-app/store/authStore.ts` (`hydrate`) so reloading the app while in guest mode rotates `guest_device_id` and issues a fresh guest session with a reset 0/1 trial quota during walkthrough iteration (**flip `DEV_RESET_WALKTHROUGH_ON_RELOAD` back to `false` before release**).
- Polished `student-app/app/(onboarding)/save-study-plan.tsx`: removed the `"Already have an account? Log in"` link, upgraded `"Continue with Email"` to the Skeeme 3D gold capsule button design (matching `auth-select.tsx`), and added the welcome-style staggered Reanimated entrance choreography (mascot top-drop spring, headline unfurl/wrinkle snap, subtitle, auth buttons, and legal copy).
- Added an explicit `save_note` step to `student-app/store/guestWalkthroughStore.ts` and `student-app/app/(drawer)/notes/[id].tsx`: after adding or extracting note text, a `"Tap Save when you're ready"` coach-mark points directly at the bottom-right 3D Save capsule (removing the 1.5s typing timer so users can write/edit freely), and tapping **Save** saves the note, plays the check morph, dismisses the keyboard, and then reveals the blurred `"Choose your first spark"` floating-circle spotlight.
- Added a minimum 5200ms (`LIGHTS_UP_DURATION_MS`, bypassed when `reduceMotion` is enabled) loader gate across `flashcards/[id].tsx`, `generate.tsx`, and `summary.tsx` so Skeemy always completes his full glowing thumbs-up animation before revealing streamed cards, quiz questions, or summaries (immediately bypassed on errors/limits).
- Set default note-generated counts to **5 questions** (`generate.tsx`) and **5 flashcards** (`notes/[id].tsx`, `flashcards/[id].tsx`).
- Updated Daily Glow mascot & task-order behavior:
  - `student-app/lib/dailyBrightnessModel.ts` & `dailyBrightnessModel.test.mjs`: mapped `dashboardMascotMode` to `0–1` → `idle`, `2` → `encourages`, `3` → `celebrates`, and added `orderedDailyBrightnessCategories` so completed tasks always shift to the first (leftmost) bar/slot in completion order.
  - `student-app/components/StudyGlowMascot.tsx`, `DailyBrightnessSection.tsx`, and `save-study-plan.tsx`: added instance-isolated `mode` prop to `StudyGlowMascot` so each mounted `MaskoView` controls its own player ref directly (fixing the shared `skeemyController` singleton bug where `save-study-plan.tsx`'s `autoRead` timer hijacked the Home dashboard's underlying `MaskoView` into the yellow phone `Reading` pose and left it disconnected on unmount). Home now drives `mode={dashboardMascotMode(count)}` directly (`0–1` → `idle`, `2` → `encourages`, `3` → `celebrates`), while `save-study-plan.tsx` drives `mode="reading"` in isolation.
  - `skeeme-go/internal/handlers/daily_brightness.go` & `daily_brightness_test.go`: ordered `completed_categories` by `completed_at ASC` so multi-task completion order persists server-side.
- Removed multi-stage loading text cycling (`Connecting...` / `Generating...` / `Crafting thoughtful questions...` / `Starting ...`) across `generate.tsx`, `flashcards/[id].tsx`, and `notes/[id].tsx` so only one steady headline shows while Skeemy completes his thumbs-up animation before transitioning straight into the streamed quiz, flashcards, or summary.
- Fixed bottom tab bar crash (`Cannot read property 'emit' of undefined`) when tapping Profile/Home in `student-app/app/(drawer)/(tabs)/_layout.tsx`: updated the custom `<Tabs tabBar>` callback to use Expo Router SDK 58's `BottomTabBarProps` (`emitter.emit(...)` and `navigateToTab(route.key)`) instead of the removed React Navigation v7 `navigation.emit(...)` / `navigation.navigate(...)` props.
- Fixed Fabric native-view recycling causing Home's mascot to stay in `save-study-plan.tsx`'s `Reading` (yellow phone) pose after tapping **Save & Sign Up** → **Back**: `MaskoNativeView` skips `load(delivery)` when a recycled view receives the identical `studyGlowDelivery.json`. Updated `student-app/components/StudyGlowMascot.tsx` to reset its `MaskoPlayer` on unmount (`useLayoutEffect` cleanup), unconditionally reset when `mode === 'idle'` and `currentPoseRef !== 'idle'` (including `null` on recycled mount), guard against non-idle pose drift in `onPose`, and re-sync on Home focus via `syncToken` from `student-app/components/dashboard/DailyBrightnessSection.tsx`.
- Dimmed and disabled the **Image** glass pill (`opacity: 0.32`, `disabled`, `interactive={false}`) during active guest walkthrough steps in `student-app/app/(drawer)/notes/[id].tsx` to match the Back and Share buttons.
- Replaced the numeric card-count headline (`5`) on the flashcard completion screen with `"Well done!"` (adjusted to `38px` `Allo-Black` typography) in both `student-app/app/(drawer)/flashcards/[id].tsx` and `student-app/app/(drawer)/(tabs)/history/saved/flashcards/[id].tsx`.
- Locked the entire 2×2 **STUDY SETUP** grid (`Learning style`, `Daily goals`, `Reminders`, `Study history`) for guest users in `student-app/app/(drawer)/(tabs)/profile.tsx` behind a single frosted `BlurView` overlay with one large centered gold lock medallion (tapping anywhere on the overlay routes to `/(onboarding)/save-study-plan?reason=profile`), while keeping the guest's name, glow stats, and **Save your progress** banner visible.
- Validation: `node --test student-app/lib/dailyBrightnessModel.test.mjs` (6/6 passed), `cd skeeme-go && go test -v ./internal/handlers -run "TestLocalDayWindow|TestDailyBrightness|TestRecordDailyActivity|TestTodayReturns|TestDailyActivityCategories"` (7/7 passed), `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` (0 errors in `(tabs)/_layout.tsx`, `(tabs)/profile.tsx`, `StudyGlowMascot.tsx`, `DailyBrightnessSection.tsx`, `generate.tsx`, `flashcards/[id].tsx`, and `history/saved/flashcards/[id].tsx`; 0 new errors in `notes/[id].tsx`), and `git diff --check` passed cleanly.

### 2026-11-22 — Polish guest coach-mark callout width and add blurred spotlight lock

- Updated `student-app/components/onboarding/GuestCoachMark.tsx` with `align` (`center` / `right` / `left`), `arrowOffset`, and balanced pill sizing (`minWidth: 168`, `maxWidth: 288`, `paddingHorizontal: 18`), and simplified all tutorial callouts to crisp single-line prompts with no subtext and no `"to start"` phrasing (`"Tap + for your first note"`, `"Tap New notes"`, `"Type, paste, or upload a note"`, `"Pick Summary, Quiz, or Flashcards"`).
- Updated `student-app/app/(drawer)/(tabs)/_layout.tsx` to move the Home `+` coach-mark out of the narrow 56px button container into a full-screen `BlurView` + dim scrim (`rgba(16, 27, 84, 0.34)`) spotlight overlay blocking stray taps on Home cards and the bottom nav pill while illuminating the `+` button with a gold halo and centering the arrow directly over `+`.
- Updated `student-app/components/dashboard/CreateBottomSheet.tsx` to add a `BlurView` focus scrim, prevent backdrop dismissal, and dim/disable non-note tools during the `tap_notes` walkthrough step so only `New notes` is interactive.
- Updated `student-app/app/(drawer)/notes/[id].tsx` to dim and disable both the top Back and Share buttons during active walkthrough steps, remove the redundant inline `Extract` pill from attached document cards, and replace the walkthrough transform tray with a full-screen `BlurView` (`intensity={48}`) + dim spotlight overlay (`rgba(16, 27, 84, 0.52)`) rendering 3 staggered bouncing floating circular buttons (`Summary`, `Quiz`, `Flashcards` via `FloatingTransformCircle`) directly above the upward-pointing `"Choose your first spark"` coach-mark (triggering immediately on paste/extraction or after a 1.5s typing pause / keyboard hide).
- Temporarily enabled `DEV_RESET_WALKTHROUGH_ON_RELOAD` (`__DEV__`-only) in `student-app/store/guestWalkthroughStore.ts` so full app reloads restart guest walkthrough steps from `tap_plus` during UI iteration (**remember to flip back to `false` once walkthrough polish is done**).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` (0 errors in `GuestCoachMark.tsx`, `CreateBottomSheet.tsx`, `guestWalkthroughStore.ts`, and all new lines in `(tabs)/_layout.tsx` and `notes/[id].tsx`) and `git diff --check` passed cleanly.

### 2026-11-22 — Fix infinite redirect loop back to Learning Style (`preferences.tsx`)

- Removed the legacy `useEffect` redirect in `student-app/app/(drawer)/_layout.tsx` that checked `(!user.ai_preferences || !user.ai_preferences.tone)` and forced `router.replace('/(drawer)/preferences')` on every route change or `GET /me` user refresh (since `ai_preferences.tone` is no longer used by onboarding or `preferences.tsx`, trapping users on Learning Style whenever they navigated away).
- Scoped the push-notification registration `useEffect` in `student-app/app/(drawer)/_layout.tsx` to `[token, user?.id, notificationsEnabled]` so `GET /me` refreshes no longer re-run push registration on every user object update.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` (0 errors in `student-app/app/(drawer)/_layout.tsx`) and `git diff --check` passed cleanly.

### 2026-11-22 — Implement Progressive Sign-up (Delayed Auth) & Interactive Coach-Mark Walkthrough

- **Backend (`skeeme-go`):**
  - Added migration `skeeme-go/migrations/004_guest_accounts.sql` (`is_guest`, `guest_device_id`, partial indexes) and updated `skeeme-go/migrations/migrate_test.go` and `skeeme-go/internal/models/user.go`.
  - Added `skeeme-go/internal/handlers/guest.go` and `guest_test.go`: `POST /api/v2/student/guest` (IP rate-limited, device-resumable guest session issuing standard Sanctum bearer token), `PromoteGuestOAuth` (in-place promotion for new OAuth users), and `MergeGuestIntoUser` (transactional migration of `quiz_sessions`, `flashcard_decks`, `flashcard_sessions`, `daily_brightness_completions`, and `ai_preferences` when a guest logs into an existing account or verifies an email/OTP account). Wired into `cmd/api/main.go`, `internal/handlers/auth.go`, `internal/handlers/oauth.go`, and stale (>30-day) guest pruning in `internal/jobs/pending_cleanup.go`.
  - Enforced the **1 total free trial AI generation** across all features for `subscription_tier = 'guest'` in `skeeme-go/internal/usage/daily.go` (`ErrGuestLimitReached`, `IsGuestTier`) and `daily_test.go`, returning HTTP `429` with `code: "guest_limit_reached"`.
  - Added optional `content` field support (capped at 12,000 chars) on `QuizRequest`, `FlashcardRequest`, and `SummaryRequest` (`internal/ai/types.go`, `internal/handlers/ai.go`, `internal/handlers/ai_summary.go`) so notes can be transformed directly into a Summary, Quiz, or Flashcards.
- **Mobile (`student-app`):**
  - Added `student-app/store/guestWalkthroughStore.ts` (persisted state machine: `tap_plus` → `tap_notes` → `write_note` → `pick_transform` → `trial_active` → `trial_used` → `done`, plus `pendingTransform` and `flashcardNoteContent` handoff).
  - Updated `student-app/store/authStore.ts`, `types/index.ts`, `app/_layout.tsx`, `lib/api.ts`, and `lib/aiStream.ts`: added `isGuest` and `startGuestSession()`, deferred PostHog/RevenueCat/Superwall identity until real account creation, allowed guests to navigate seamlessly between `/(drawer)/(tabs)` and auth screens (`save-study-plan`, `login`, `signup`, `otp`), and routed `429 guest_limit_reached` to `/(onboarding)/save-study-plan?reason=limit`.
  - Updated `student-app/app/(onboarding)/reminders.tsx` and `save-study-plan.tsx`: completing onboarding personalization silently starts a guest session, saves onboarding preferences, starts the coach-mark walkthrough, and lands on Home; `save-study-plan.tsx` now handles guest upgrade reasons (`trial_complete`, `limit`, `upgrade`, `profile`, `settings`) with Apple, Google, Email signup, and Login.
  - Built `student-app/components/onboarding/GuestCoachMark.tsx` (bouncing 3D gold/cobalt arrow + pill tooltip) and wired guided arrows across Home `+` (`app/(drawer)/(tabs)/_layout.tsx`), `CreateBottomSheet.tsx` (`New notes` highlight), and `app/(drawer)/notes/[id].tsx` (removed the 500-word limit, added the `"TURN THIS NOTE INTO"` strip for `Summary` / `Quiz` / `Flashcards`, and wired note handoff).
  - Wired note-content forwarding and post-trial signup prompts across `lib/summaryService.ts`, `app/(drawer)/summary.tsx`, `app/(drawer)/generate.tsx`, `app/(drawer)/flashcards/create.tsx`, `components/flashcards/FlashcardEditor.tsx`, and `app/(drawer)/flashcards/[id].tsx` (also fixing guest `maxCount` to 10 cards).
  - Made `app/(drawer)/(tabs)/profile.tsx`, `app/(drawer)/settings.tsx`, and `app/paywall.tsx` guest-aware (`Save your progress` banner, `Create free account` / `Sign in` rows, and redirecting `/paywall` to `save-study-plan?reason=upgrade` so purchases never bind to anonymous guest IDs).
- **Validation:**
  - `cd skeeme-go && go build ./...` passed (exit 0).
  - `cd skeeme-go && go test -v ./migrations ./internal/usage ./internal/handlers -run "TestApply|TestDailyLimit|TestReserve|TestMergeGuest"` — all tests passed. (Note: full `go test ./...` inside sandbox only fails on existing `miniredis`/`httptest` loopback socket tests due to sandbox network restriction.)
  - `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` — 0 TypeScript errors across all new and modified lines (only 37 pre-existing RN 0.88 `ScrollViewInstance`/`_TextInputInstance`/`BottomTabBarProps` type errors in untouched code).
  - `git diff --check` passed cleanly.
- **Remaining:** Deploy `skeeme-go` (which auto-applies `004_guest_accounts.sql` on startup) so live `student-app` builds hitting `https://skeeme.brimble.app/api/v2/student/` can call `POST /guest` and exercise the full end-to-end guest-to-account upgrade flow on device/simulator.

### 2026-11-22 — Redesign Login, Signup, Forgot Password, OTP, and New Password screens to Skeeme 3D tactile system

- Created `student-app/components/auth/AuthPrimitives.tsx` (`AuthHeader`, `AuthHero`, `AuthField`, `AuthPasswordField`, `AuthCapsuleButton`, `AuthBanner`) matching `DASHBOARD_THEME` (`#F7F9FC` alabaster surface, `#101B54` ink, `#0755B5` cobalt, `#FFD500` warm gold, `Allo-Black`/`Allo-Bold`/`Allo-Medium`, `borderCurve: 'continuous'`).
- Rebuilt `student-app/app/login.tsx`, `student-app/app/signup.tsx`, `student-app/app/forgot-password.tsx`, `student-app/app/otp.tsx`, and `student-app/app/new-password.tsx`:
  - Replaced legacy iOS grouped rows and flat `#007AFF` `AnimatedButton`s with tactile 3D input fields (`3px` extruded bottom base lip turning `#0755B5` cobalt on focus and `#DC2626` on error, Lucide `Eye`/`EyeOff` password visibility toggle), 6 tactile 3D OTP keycap tiles with `textContentType="oneTimeCode"`, bare 3D matte Streamline Stickies hero icons (`FaceIdIcon`, `WandIcon`, `KeyIcon`, `ViewMailIcon`), recessed password strength meter, and the Skeeme 3D gold/cobalt capsule CTA button.
  - Preserved all auth logic, validation, lockout timers, `reset_success` banner, `saveStudyPlan` onboarding handoff, OTP paste/auto-submit/resend cooldown, and legal links.
- Validation: `git diff --check` passed cleanly and `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` reported 0 errors across all 6 auth files.

### 2026-11-22 — Restore full backend authentication sync and live backend data loading across app screens

- Auth & session hydration (`student-app/store/authStore.ts`, `student-app/app/login.tsx`):
  - Added `hasCompletedOnboardingProfile()` so existing backend accounts with either structured `onboarding_answers` or legacy `learning_style` / `education_level` enter the workspace cleanly on login instead of being looped back through onboarding.
  - Updated `login()` to trigger background `checkAuth()` (`GET /me`) immediately so server-derived fields (`streak`, `ai_preferences`) hydrate right after sign-in, and updated `hydrate()` / `checkAuth()` to guard against post-logout races and sync `onboardingComplete` from the live backend profile.
  - Improved `login.tsx` post-login routing (respecting `onboardingComplete`) and `403` inactive/unverified account messaging.
- Live backend data loading & removal of hardcoded sample data:
  - `student-app/app/(drawer)/(tabs)/history/index.tsx`: fixed the broken endpoint `'quiz/history'` → `'quizzes/history'`, handled Go `sql.NullTime` JSON payloads (`{ Time, Valid }`) for `flashcards/decks`, added local written notes (`getStoredNotes()`), and removed the `SAMPLE_HISTORY_ITEMS` fallback so real empty states and real user history render.
  - `student-app/app/(drawer)/(tabs)/library.tsx`: removed hardcoded `SAMPLE_ITEMS` completely and wired real loading from backend (`quizzes/history`, `flashcards/decks`) + local notes/summaries/saved quizzes/decks with pull-to-refresh and an empty state.
  - `student-app/components/dashboard/DailyBrightnessSection.tsx`: extended `loadLatestResumeItem(token)` to include backend quizzes and flashcard decks alongside local items for the Home resume strip.
  - `student-app/app/(drawer)/(tabs)/profile.tsx`: replaced the hardcoded `'George'` fallback with `'Student'`, connected `useStudent()` refetch on focus, and counted deduplicated remote quizzes/decks + local notes/summaries/saved items in the `Study history` card.
- Backend preference persistence:
  - Wired `student-app/app/(drawer)/daily-goals.tsx` and `student-app/app/(drawer)/reminders.tsx` to persist changes via `POST me/onboarding` when authenticated, and updated `student-app/app/(drawer)/preferences.tsx` to propagate backend errors to `FloatingSaveCapsule` instead of swallowing them.
  - Fixed RN 0.88 `ScrollView` ref typing in `daily-goals.tsx` (`ComponentRef<typeof ScrollView>`).
- Validation: `git diff --check` passed cleanly and `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` reported 0 errors across all 9 modified files.

### 2026-11-22 — Fix squished "Get started" button on welcome screen (`auth-select.tsx`)

- Fixed `student-app/app/(onboarding)/auth-select.tsx` where wrapping the CTA in `<Animated.View style={ctaAnimStyle}>` inside a centered parent caused `AnimatedButton` to shrink-wrap tightly around `"Get started"`.
- Replaced `AnimatedButton` with the Skeeme 3D tactile gold capsule (`68%` width, `maxWidth: 248`, `54px` `#FFDF00` face, `#C99E00` `5px` bottom base lip, `3.5px` physical press depression, deep `#0057B8` `Allo-Black` label) inside an `alignItems: 'stretch'` `ctaOuterWrap` so `<Animated.View style={ctaAnimStyle}>` preserves the capsule width cleanly on Reanimated 4.
- Validation: verified 0 TypeScript errors in `auth-select.tsx` via `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json`.

### 2026-11-22 — Align personalized-plan loader checklist and Bright Idea card with Skeeme 3D capsule design

- Updated `student-app/app/(onboarding)/personalized-plan.tsx`:
  - Wrapped the 3-step `"Personalizing your plan"` loader checklist in a tactile 3D white card (`3.5px` `#D5DFEC` bottom base lip, `1.75px` `#DCE5F2` border, continuous corners) with `#0755B5` cobalt check badges + `#FFD500` gold checkmarks, subtle hollow rings for upcoming steps, and a recessed progress bar track.
  - Fixed `ProfileProgressFill` so `<Animated.View style={fillStyle}>` wraps an inner `<View style={styles.progressStepFill} />` instead of mixing static `backgroundColor` with `useAnimatedStyle` on Reanimated 4.
  - Upgraded the `"I've got a bright idea!"` summary card to a molded 3D cobalt card (`#0755B5` face, `2px` `#043B82` stroke, `5px` `#043B82` extruded base lip, and a subtle `36×4px` `#FFD500` warm-gold top accent bar) matching the 3D capsule button below it.
- Validation: verified 0 TypeScript errors in `personalized-plan.tsx` via `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json`.

### 2026-11-22 — Give onboarding option cards a subtle 3D tactile capsule identity

- Updated `student-app/components/onboarding/OnboardingCard.tsx` and `student-app/components/onboarding/onboardingStyles.ts` so onboarding option rows share a restrained sibling identity with the 3D capsule buttons:
  - Added a subtle `3px` bottom extrusion base (`#D5DFEC` unselected, `#0755B5` cobalt when selected), `1.75px` continuous-corner face (`#FFFFFF` unselected, `#F2F7FF` selected), physical `2.5px` press-down depth via `Pressable`, and `#0755B5` cobalt check circle with `#FFD500` gold checkmark (matching `FloatingSaveCapsule`).
- Validation: verified 0 TypeScript errors in `OnboardingCard.tsx` and `onboardingStyles.ts` via `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json`.

### 2026-11-22 — Update onboarding footer CTA buttons to Skeeme 3D capsule design

- Updated `student-app/components/onboarding/OnboardingFooter.tsx` (used across `name.tsx`, `daily-goal.tsx`, `personalized-plan.tsx`, and `reminders.tsx`) from the flat `#007AFF` button to the Skeeme 3D tactile capsule button (`#FFD500` gold face, 2px `#0755B5` cobalt border + 4px bottom base lip, `#101B54` ink text & arrow, 3px press-down depth, and selection haptics).
- Validation: verified 0 TypeScript errors in `OnboardingFooter.tsx` via `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json`.

### 2026-11-22 — Fix Expo SDK 58 iOS runtime crash in NitroModules (`installJSIBindingsWithRuntime:callInvoker:`)

- Following the green `npx expo run:ios` build on iPhone 17 simulator, `react-native-nitro-modules@0.35.10` threw at app startup (`Failed to install Nitro: installJSIBindingsWithRuntime: was not called - JSI Bindings could not be installed!`), cascading into a module-load error for `app/(drawer)/(tabs)/_layout.tsx` via `HomeWeatherBackground.tsx` -> `@rive-app/react-native`.
- Root cause: React Native 0.88 updated `RCTTurboModuleWithJSIBindings` (`RCTTurboModuleManager.mm:351`) to invoke `installJSIBindingsWithRuntime:callInvoker:`, whereas `NativeNitroModules+NewArch.mm` only implemented the older `installJSIBindingsWithRuntime:` selector.
- Patched `student-app/node_modules/react-native-nitro-modules/ios/turbomodule/NativeNitroModules+NewArch.mm` to implement `- (void)installJSIBindingsWithRuntime:(jsi::Runtime&)runtime callInvoker:(const std::shared_ptr<react::CallInvoker>&)callInvoker` and delegate to `[self installJSIBindingsWithRuntime:runtime]`. Verified no other dependency in `student-app/node_modules` misses the updated selector (`RNGestureHandlerModule.mm` already implements `callInvoker:`).
- Validation: source inspection and repo-wide grep across `student-app/node_modules`. Remaining: user to re-run `cd student-app && npx expo run:ios` locally to rebuild the single changed file (`NativeNitroModules+NewArch.mm`) and confirm the app boots cleanly.

### 2026-11-22 — Fix Expo SDK 58 iOS module collision between RNRive and MaskoPlayerReactNative (Dav1d)

- Diagnosed the final `Skeeme` target compile failure in `student-app/.expo/xcodebuild.log` (`NitroHash.hpp: 'cstddef' file not found` / `dav1d.h: #include "common.h" -> could not build module 'RNRive'` / `could not build Objective-C module 'Dav1d'`).
- Root cause: React Native 0.88's `spm.rb` flattens `RNRive` into `${PODS_CONFIGURATION_BUILD_DIR}` and rewrites `Pods-Skeeme.*.xcconfig` to `-fmodule-map-file="${PODS_CONFIGURATION_BUILD_DIR}/RNRive.modulemap"`. Because `RNRive.modulemap` declares an umbrella header in the shared products root, Clang treated unclaimed headers under `${PODS_CONFIGURATION_BUILD_DIR}/XCFrameworkIntermediates/MaskoPlayerReactNative/Headers/dav1d/common.h` as belonging to the C++ `RNRive` module.
- Updated `student-app/ios/Pods/Target Support Files/Pods-Skeeme/Pods-Skeeme.debug.xcconfig`, `Pods-Skeeme.release.xcconfig`, and added a matching `post_install` rewrite in `student-app/ios/Podfile` so `Pods-Skeeme` points `-fmodule-map-file` at `${PODS_ROOT}/Headers/Public/RNRive/RNRive.modulemap` (scoped strictly to `RNRive`'s public headers).
- Prior local SDK 58 native patches also in place in `student-app/node_modules/`: Swift 6 `Sendable` fix in `expo-modules-jsi/.../JavaScriptObject.swift` and `#import <React/UIView+React.h>` in `react-native-purchases-ui/ios/{PaywallViewWrapper.m,CustomerCenterViewWrapper.m}` (confirmed compiled in user's Xcode build log).
- Validation: `ruby --disable-gems -c student-app/ios/Podfile` (`Syntax OK`) and `grep -c` verified both xcconfigs replaced all `RNRive.modulemap` references. Remaining: user to re-run `cd student-app && npx expo run:ios` locally outside sandbox to confirm full app build and launch; consider persisting the two `node_modules` patches via `patch-package` if `npm install` is re-run.

### 2026-11-20 — Remove Current streak from Profile Glow Rhythm strip

- Removed the `Current streak` column from the Profile hero card in `student-app/app/(drawer)/(tabs)/profile.tsx`, leaving the 2-column strip with **Best glow** and **This week**, and updated the account-deletion confirmation copy in `student-app/app/(drawer)/settings.tsx`.
- Validation: `git diff --check`.

### 2026-11-20 — Bundle Study Glow mascot graph and all 9 clips locally inside the app

- Bundled all 9 iOS `.mov` clips of the Study Glow state machine (`Idle`, `Reading`, `Idle -> Reading`, `Encourages`, `Idle -> Encourages`, `Encourages -> Idle`, `Celebrates`, `Encourages -> Celebrates`, and `Celebrates -> Encourages`) into `student-app/assets/mascot/study-glow/*-ios.mov` and updated the sanitized `student-app/components/studyGlowDelivery.json` with the full 4-node, 9-edge, 5-input `runtimeGraph` (containing zero tokens or expiring signed URLs).
- Updated `student-app/lib/studyGlowRuntime.ts` (`buildBundledIosDelivery`, `getBundledStudyGlowRuntimeGraph`, `prefetchStudyGlow`), `student-app/components/StudyGlowMascot.tsx`, and `student-app/app/_layout.tsx` so iOS resolves each edge's video to a local `file://` URI via `expo-asset` at app startup and feeds the local `delivery` object into `MaskoView`:
  - `MaskoPlayer`'s native `MediaLoader.swift` loads `file://` URLs directly from disk without network downloads or signed-URL expiration, eliminating `clip_failed` / `clip_timeout` errors.
  - Because `MaskoView` still runs the full `runtimeGraph`, all app-level triggers (`skeemy.idle()`, `skeemy.read()`, `skeemy.encourage()`, `skeemy.celebrate()`) continue to work identically.
- Added resilient retry-with-backoff and removed red-screen `console.error` in `StudyGlowMascot.tsx` for any remote fallback.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check`.

### 2026-11-20 — Redesign app SVG icons with 3D matte shading matching Skeemy

- Upgraded all 72 custom SVG icons in `student-app/assets/icons/streamline-stickies-duo/*.svg` and the downward hint arrow in `student-app/components/dashboard/CreateButtonHint.tsx` from flat 2D fills (`#FFD500`, `#ffffff`, `#0755B5`) to 3D matte gradients inspired by Skeemy's lighting:
  - **3D Matte Gold (`url(#mg)`):** 5-stop per-shape (`objectBoundingBox`) top-left-to-bottom-right matte falloff (`#FFFDF2` creamy rim highlight -> `#FFF199` -> `#FFE033` -> `#F7B200` -> `#C97E00` warm amber underside).
  - **3D Matte Frosted Pearl (`url(#mp)`):** 4-stop per-shape (`objectBoundingBox`) cool frosted glass/pearl shading (`#FFFFFF` -> `#F2F7FF` -> `#D8E6FF` -> `#B3CCFA` soft blue ambient shadow) matching Skeemy's bulb glass.
  - **3D Matte Cobalt Extrusion (`url(#mb)`) & Molded Contour Stroke (`url(#ms)`):** Directional `userSpaceOnUse` cobalt-to-navy depth gradients (`#3388FF` -> `#0B5ED7` -> `#052A6B` fill; `#2274E8` -> `#0848A3` -> `#042359` contour stroke at `1.65` width) matching Skeemy's 3D blue hands and screw base.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check`.

### 2026-11-20 — Apply appllama-app-design-skill anti-slop and native-fidelity pass across Home, Profile, and sub-screens

- Installed `appllama-app-design-skill` to `.agents/skills/appllama-app-design-skill` and applied its anti-slop and native-fidelity laws across `dashboardTokens.ts`, `DailyBrightnessSection.tsx`, `LearningPlanOverview.tsx`, `CreateBottomSheet.tsx`, `FloatingSaveCapsule.tsx`, `app/(drawer)/(tabs)/_layout.tsx`, `app/(drawer)/(tabs)/profile.tsx`, `app/(drawer)/preferences.tsx`, `app/(drawer)/daily-goals.tsx`, `app/(drawer)/reminders.tsx`, `app/(drawer)/(tabs)/history/index.tsx`, and `app/(drawer)/settings.tsx`:
  - **Locked single grey family & shape scale (`dashboardTokens.ts`):** Unified primary ink (`#101B54`), secondary slate (`#52607A`), muted slate (`#8492A6`), borders (`#D5DFEC`, `#E6ECF5`), row press highlight (`rgba(16, 27, 84, 0.04)`), and locked corner-radius tokens (`sheet: 32`, `popover: 28`, `card: 24`, `tile: 20`, `control: 16`, `chip: 10`, `pill: 999`) with `borderCurve: 'continuous'` on every rounded element.
  - **Typography & tabular numerals:** Unified `Allo-Bold` and `Allo-Medium` across Home (`DailyBrightnessSection.tsx`) and the top/bottom Glass popovers (`LearningPlanOverview.tsx`, `CreateBottomSheet.tsx`), replacing fallback system-bold weights, and applied `fontVariant: ['tabular-nums']` to all counts, streaks, durations, times, scores, and version/confirmation codes.
  - **Flush 2×2 grid geometry & anti-slop cleanup:** Replaced `width: '48%'` with `flexGrow: 1, flexBasis: '46%'` on all 2×2 grids (`profile.tsx`, `preferences.tsx`, `reminders.tsx`) so two-column rows span 100% width and align flush with hero cards; removed the redundant `CURRENT SCHEDULE` overline inside the Reminders hero card; aligned grouped list hairline dividers (`marginLeft: 64` in `history/index.tsx`, `marginLeft: 62` in `settings.tsx`) flush with row text starts; and removed unused legacy footer styles.
  - **Press feedback, haptics & native input traits:** Added `120ms` tactile press-in scale (`0.98`–`0.985`) on standalone cards/tiles, subtle row background highlights (`rowHighlight`) on grouped list and popover rows (`history/index.tsx`, `settings.tsx`, `LearningPlanOverview.tsx`, `CreateBottomSheet.tsx`), selection haptics on tab bar / `+` / popover controls, and native keyboard attributes (`returnKeyType`, `clearButtonMode`, `autoCorrect={false}`) on inputs.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `node --test student-app/lib/dailyBrightnessModel.test.mjs` passed 5/5 tests; `git diff --check` passed clean.

### 2026-11-20 — Redesign Settings screen with calm workspace formula

- Redesigned `app/(drawer)/settings.tsx` and removed the `if (!user)` `"Loading settings…"` blocker so Settings renders immediately in both authenticated and preview modes:
  - **THEME:** 3 tactile side-by-side tiles (**Light**, **Dark**, **System**) with `streamline-stickies-duo` SVG icons (no icon background boxes) and golden check badges wired to `setTheme`.
  - **PREFERENCES:** Grouped white card with native switches for **Haptics** (`setHapticsEnabled`) and **Notifications** (`setNotificationsEnabled` + `scheduleDailyLearningReminder` / `cancelDailyLearningReminder`).
  - **BILLING & LEGAL:** Grouped white card for **Upgrade to Pro / Manage subscription**, **Restore purchases**, **Help & support**, **Privacy Policy**, and **Terms of Service**.
  - **ACCOUNT:** Grouped white card for **Log out** and **Delete account** (with the `DELETE-XXXX` verification modal) plus the app version footer.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-20 — Remove tinted backgrounds and borders behind app icons

- Removed the tinted blue/yellow background boxes, circles, and borders (`#EEF2FF`, `#EEF4FF`, `#EFF6FF`, `#FFF4CF`, `#DBEAFE`) behind icons across Home (`DailyBrightnessSection.tsx`, `LearningPlanOverview.tsx`, `CreateBottomSheet.tsx`, `RecentActivitySection.tsx`, `LearningSpaceSection.tsx`), Profile (`profile.tsx`), Learning style (`preferences.tsx`), Daily goals (`daily-goals.tsx`), Reminders (`reminders.tsx`), Study history (`history/index.tsx`), and Library (`library.tsx`) so all icons sit directly on their parent card surfaces like the bottom tab bar icons.
- Validation: `git diff --check`.

### 2026-11-20 — Add dirty-state floating 3D Save capsule and full-screen faint Skeemy loader

- Created `components/dashboard/FloatingSaveCapsule.tsx` combining:
  - **Dirty-state floating 3D duo-tone capsule (Idea A + C):** Hidden while browsing; springs up at the bottom center only when the user modifies a setting (`visible={isDirty}`), styled as a golden `#FFD500` capsule with a `#0755B5` navy border and 3D bottom lip that physically depresses on press.
  - **Full-screen faint slide-up Skeemy loader page:** Tapping Save slides up a translucent frosted full-screen overlay (`BlurView` + `rgba(247, 249, 252, 0.86)`) playing the bundled `'profile-ready'` ("Skeemy lights up and") animation (`stopAfterMs={5140}`) in parallel with `onSave()`, plus a ready-made `'error'` state (`errorAnimation` prop, retry/cancel actions) for the upcoming bad-response mascot clip.
- Replaced the pinned bottom save bars in `app/(drawer)/preferences.tsx` (**Learning style**), `app/(drawer)/daily-goals.tsx` (**Daily goals**), and `app/(drawer)/reminders.tsx` (**Reminders**) with `FloatingSaveCapsule`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check`.

### 2026-11-20 — Redesign Learning style, Daily goals, Reminders, and Study history screens

- Redesigned and split the four Profile **STUDY SETUP** destinations using the calm workspace design system (`#F7F9FC` surface, `#FFFFFF` continuous-curve cards, `#101B54` deep navy headings, `#0755B5` primary blue actions, `#FFF4CF`/`#FFE28A` golden accents, and `streamline-stickies-duo` SVG icons):
  - **Learning style (`app/(drawer)/preferences.tsx`):** Directly imports and renders the three onboarding preference groups from `components/onboarding/onboardingContent.ts` without subtexts, alternating 2×2 card grids (**How would you like me to explain things?** / `explanationPreferences` and **What's giving you the most trouble?** / `studyChallenges`) with full-width horizontal cards (**What's keeping you in the dark?** / `learningGoals`), syncing updates to `onboardingData`, `user.ai_preferences.onboarding_answers`, and `POST /me/onboarding`.
  - **Daily goals (`app/(drawer)/daily-goals.tsx`):** Uses the animated 5-row vertical wheel carousel from onboarding (`DailyGoalCarousel` with `dailyGoals` 1–20 minutes, Reanimated scroll interpolation for opacity/scale, snap-to-interval, and selection haptics) directly on the surface background without a backing white card, beneath `TimeIcon` and the prompt **"How long can we study for?"**.
  - **Reminders (`app/(drawer)/reminders.tsx`):** Hero schedule status card (`Active daily` vs `Off`) and subtext-free selectable daily time windows arranged as a 2×2 grid (`Morning`, `Afternoon`, `Evening`, `Night-owl`) plus a full-width `No reminders for now` card wired to `scheduleDailyLearningReminder` / `cancelDailyLearningReminder`.
  - **Study history (`app/(drawer)/(tabs)/history/index.tsx`):** Replaced the stacked summary card, always-on search bar, and duplicate filter pills with 3 tappable category counter tiles (**Notes**, **Quizzes**, **Flashcards**) that act as both stats and toggleable filters, plus an expandable top-right search circle button. When no category tile is selected (and no search query is entered), the screen hides the item list and displays Skeemy's looping **"Reading"** mascot animation (`reading-1dce7dad.mov` / `reading-26465e25.mp4`) positioned higher below the tiles and dimmed (`opacity: 0.28`) to blend into the background; selecting a category tile reveals that category's grouped white section cards (`THIS WEEK`, `EARLIER`) with 2-line untruncated titles and single quiet metadata lines.
- Wired all four **STUDY SETUP** cards in `app/(drawer)/(tabs)/profile.tsx` to their dedicated routes.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-20 — Enrich Profile with live study settings, long-term Glow Rhythm, actionable plan upgrades, and subtle sign-out

- Updated `app/(drawer)/(tabs)/profile.tsx`:
  - **A (Live Study Space values):** Added active setting pills inside the 2×2 grid cards (**Learning style**, **Daily goals**, **Reminders**, **Study history**) populated from `user.ai_preferences.onboarding_answers`, `onboardingData`, and saved local items (`getStoredSummaries`, `getSavedDecks`, `getSavedQuizzes`), plus a subtle top-right chevron circle.
  - **B (Long-term Glow Rhythm):** Added a 3-column consistency strip (**Current streak**, **Best glow**, **This week**) and a streak-based Glow Rank subtitle (*"Spark Starter"*, *"Rising Spark"*, *"Steady Filament"*, *"Full Wattage Scholar"*) inside the top Profile card.
  - **C (Actionable Plan & Pro Upgrade):** Removed the redundant `Free Plan` pill beneath the Glow Rank subtitle in the top Profile card (showing only `Pro Member` when subscribed) and kept the golden-accent **Unlock full brightness** upgrade banner below the **STUDY SETUP** grid for Free users.
  - **D (Quieter Log out):** Replaced the full-width red sign-out bar with a calm, centered subtle sign-out button at the bottom of the screen.
- Fixed the `ComponentType` import in `profile.tsx` to import from `'react'`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-20 — Add Skeemy story whisper, 1-to-1 progress pairing, and resume strip to Daily Glow

- Added `skeemyGlowWhisper(count, firstName)` in `lib/dailyBrightnessModel.ts` (with unit tests in `lib/dailyBrightnessModel.test.mjs`) and rendered it beneath `Your Daily Glow` in `DailyBrightnessSection.tsx` to bridge Skeemy's filament brightness with `0/3`–`3/3` progress.
- Paired each progress bar segment 1-to-1 inside its matching activity column (`Study a note`, `Complete a quiz`, `Review flashcards`) so completing an activity lights up its dedicated column segment and golden icon ring together.
- Added a compact one-tap continuity strip in the lower space of the Daily Glow card that loads the latest saved summary (`getStoredSummaries`), flashcard deck (`getSavedDecks`), or quiz (`getSavedQuizzes`) for instant resume, or opens `/(drawer)/(tabs)/library` when no local items exist yet.
- Validation: `node --test student-app/lib/dailyBrightnessModel.test.mjs` (5/5 passed) and `git diff --check`.

### 2026-11-20 — Daily Glow activities point to the Create (+) button

- The three Daily Glow activities (`DailyBrightnessSection.tsx`) are now
  pressable (120ms scale press, selection haptic) and call `showCreateHint()`
  from the new `store/createHintStore.ts` (Zustand counter, so repeat taps
  restart the hint).
- New `components/dashboard/CreateButtonHint.tsx` renders inside a 56pt
  wrapper around the + button in `app/(drawer)/(tabs)/_layout.tsx`: a
  duo-tone yellow/blue downward SVG arrow (`#FFD500` fill, `#0755B5` outline
  and 3D offset) floats directly above the + button inside a static `<View>`
  positioner (avoiding NativeWind `cssInterop` stripping `position: 'absolute'`
  on `Animated.View`) and bounces 4 times over ~2.6s before fading out. It
  hides immediately when the Create menu opens, uses a static fade under
  Reduce Motion, and announces "Tap the plus button to create." to screen
  readers.
- Validation: `git diff --check`; not yet reviewed on device/Simulator.

### 2026-11-20 — Style Create menu as a slim floating popover above the + button

- Updated `CreateBottomSheet.tsx` to match the top Settings/Support popover menu (`LearningPlanOverview.tsx`):
  - Positioned as an absolute floating `Glass` popover card (`right: 20`, `bottom: Math.max(insets.bottom, 12) + 74`, `width: 236`, `borderRadius: 28`) directly above the `+` Create button without a bottom-sheet drag handle.
  - Wrapped each menu item's icon and title in a static `<View style={styles.menuItemContent}>` with `flexDirection: 'row'` and `alignItems: 'center'` so labels consistently sit beside the 40x40 icon circles.
- Updated `app/(drawer)/(tabs)/_layout.tsx` so the `+` Create button switches to an `ArrowUp` icon while the Create menu is open and reverts to `Plus` when closed.
- Validation: `git diff --check`.

### 2026-11-19 — Remove Continue Learning from Home

- Removed the Continue Learning heading and Notes, Quizzes, and Flashcards
  action rows beneath Daily Brightness. Kept the Home header and progress card.
- Validation: source inspection only; no tests or Simulator review were run.

### 2026-11-19 — Enlarge Skeemy on Home

- Increased Skeemy's responsive Home display from 184–224 points to 208–260
  points, keeping it centered in its fixed stage above Daily Brightness.
- Validation: reviewed the Home layout in the iPhone 17 Simulator after the
  change; no additional tests were run.

### 2026-11-19 — Enlarge Skeemy again

- Increased the responsive Home mascot size to 240–300 points while preserving
  the centered fixed stage above the progress card.
- Validation: Simulator review is pending; no tests were run.

### 2026-11-19 — Add space below Skeemy

- Slightly increased the responsive mascot size to 250–315 points and added 12
  points below its stage so Daily Brightness begins lower on Home.
- Validation: Simulator review pending; no tests were run.

### 2026-11-19 — Keep Skeemy's initial Idle loop playing

- Compared Home with the working Save Study Plan screen. Both mount the same
  URL-backed `StudyGlowMascot`; Save Study Plan relies on Masko `autoPlay` for
  the initial Idle loop and waits for a live pose before requesting a state
  change. Removed the controller's metadata-load-time reset/play from Idle so
  it cannot interrupt the URL-backed clip during startup. State transitions
  still use the existing app-level controller.
- Validation: inspected the released graph and confirmed Idle is the initial
  node with a looping self-edge. No Simulator or playback validation was
  performed in this change.

### 2026-11-19 — Add timezone-aware Daily Brightness to Home

- Added the PostgreSQL daily category table, protected current-day endpoint,
  and transaction-aware completion records for quiz results and flashcard
  sessions. Validated Notes summaries record only after the generated content
  passes backend checks. Activity is keyed to `users.timezone`; a duplicate
  insert returns no new completion, and local-day reads preserve prior dates.
- Added the fixed-stage Skeemy and progress card with three indicators, live
  progress, a short message, and Continue Learning actions. Kept the existing
  tabs and Home profile control. The dashboard mascot disables only its
  onboarding Idle-to-Reading auto-transition: Idle keeps looping, Encourages
  keeps looping, and only a newly completed 3/3 transition requests celebration.
  The controller records Encourages as the post-celebration state to prevent
  replay on remount or dashboard refresh.
- Validation: full `go test ./...` passed; targeted Go tests cover all four
  progress counts, duplicate completion and celebration prevention, repeated
  reads of persisted state, timezone boundaries, invalid-zone fallback, and DST
  day lengths. Mobile TypeScript passed; targeted ESLint on the new dashboard
  and controller files had no errors. The four front-end progress/model tests
  passed. Reviewed the 0/3 Home layout in the iPhone 17 Simulator; that preview
  had no loaded activity data, and playback motion was not visually confirmed.
- Deployment follow-up: the protected endpoint and migration are in the Go API
  source; the migration applies at server startup. No remote deployment was
  performed, so authenticated production use depends on shipping this backend
  update.

### 2026-11-19 — Integrate the released Masko Study Glow player

- Replaced the stale bundled-delivery path with the official URL-based
  `@masko/player-react-native` player and a reusable fixed-size
  `StudyGlowMascot`. Added a runtime-graph loader and app-facing `skeemy`
  controller that discovers pose IDs and transition inputs from the live
  release. Kept the canvas URL in Expo public environment configuration and
  removed eager preload calls. No Daily Brightness behavior was added.
- Live delivery inspected: initial node Idle; four looping poses Idle,
  Reading, Encourages, Celebrates; controls `behavior::focus`,
  `action::encourage`, and `behavior::celebrate`; Celebrates returns to
  Encourages after one loop.
- Validation: mobile TypeScript and targeted ESLint completed with no errors
  (root layout reported existing warnings); `git diff --check` passed. iOS and
  Android Expo exports completed earlier in this task. Simulator playback was
  not visually verified because the app remains on the user-configured Home
  editing route.

### 2026-11-19 — Recreate the Learning Plan dashboard styling

- Reworked `student-app/components/dashboard/LearningPlanOverview.tsx` around
  the supplied reference: a Learning Plan heading, blue/yellow/navy quick-action
  cards, an average-progress rail with a hatched inactive state, blue-to-yellow
  fill and ring marker, plus a tall rounded seven-day activity chart.
- Average progress is calculated from the user's supplied weekly activity
  points (relative to that week's highest activity), rather than displaying a
  sample percentage. Empty activity remains explicitly empty and explains how
  it will populate. Kubai icons remain the dashboard icon family.
- Validation: `cd student-app && ./node_modules/.bin/tsc --noEmit`, targeted
  ESLint for `LearningPlanOverview.tsx`, and `git diff --check` passed. A live
  Simulator connection timed out, so final visual and motion verification on
  device remains open.

### 2026-11-19 — Refine the activity chart card silhouette

- Moved the activity icon outside the chart card into an overlapping, outlined
  circular badge, reserving a top-left inset so the card contour reads around
  the badge. Widened the outlined, hatched bars to better match the reference.
- Validation: TypeScript, targeted ESLint, and `git diff --check` passed. The
  Simulator was not available for a visual re-check.

### 2026-11-19 — Adjust Learning Plan header and shortcut cutouts

- Removed the Learning Plan title, switched the header options icon to a
  vertical ellipsis, and changed the three shortcut icons to overlap their
  cards with a surface-colored rim and matching card-color badge, creating the
  requested cutout appearance.
- Validation: mobile TypeScript, targeted ESLint, and `git diff --check`
  passed. No Simulator visual check was performed.

### 2026-11-19 — Match shortcut icon cutouts to the page surface

- Removed the shortcut icon badge rim and made the badge surround use the
  dashboard surface color, with the icon's inner circle taking its fill from
  the matching shortcut card.
- Validation: mobile TypeScript, targeted ESLint, and `git diff --check`
  passed. No Simulator visual check was performed.

### 2026-11-19 — Remove Home progress cards

- Removed Average Progress and Progress Learning from the Home overview and
  deleted their unused chart/progress helpers and route props. The three
  shortcut cards and profile options button remain.
- Validation: mobile TypeScript, targeted ESLint for both changed screens, and
  `git diff --check` passed. No Simulator visual check was performed.

### 2026-11-19 — Hide Library from the navbar

- Removed Library from the floating bottom navigation while retaining its
  route for Home shortcut destinations and direct navigation.
- Validation: mobile TypeScript, targeted ESLint for the tab layout, and
  `git diff --check` passed. No Simulator visual check was performed.

### 2026-11-19 — Compact the navbar and use native Liquid Glass

- Reduced the floating navbar pill to 56 points, tightened its spacing and
  labels, and reduced the standalone Create button to 48 points. Replaced the
  blur-only tab surface with the app's `Glass` wrapper, which uses the native
  Liquid Glass API when supported and keeps an opaque fallback for accessibility
  and unsupported platforms.
- Validation: mobile TypeScript, targeted ESLint for the tab layout, and
  `git diff --check` passed. No Simulator visual check was performed.

### 2026-11-19 — Clear Home except for its options control

- Removed Home's three shortcut cards and their icon badges, leaving the
  top-right vertical ellipsis as the only Home content. Removed the no-longer
  reachable streak modal and its state as well.
- Validation: mobile TypeScript, targeted ESLint for both affected screens,
  and `git diff --check` passed. No Simulator visual check was performed.

### 2026-11-19 — Correct navbar width and restore Create button size

- Inspected the iPhone 17 Simulator: the tab pill stretched nearly across the
  screen and the Create control was undersized. Constrained the Home/Profile
  pill to 216 points, restored Create to 56 points, restored 64-point pill
  height and labels, and set the native glass treatment to `clear` with a
  translucent accessibility fallback.
- Validation: mobile TypeScript, targeted ESLint for the tab layout, and
  `git diff --check` passed. Reviewed the result in the iPhone 17 Simulator on
  iOS 26.3; the pill is compact and Create is restored. The blank page beneath
  makes the clear glass read as a light translucent capsule.

### 2026-11-18 — Simplify dashboard quick actions and add press feedback

- Removed the redundant action arrows and all subtitles from the Notes, Quizzes,
  and Streaks cards; reduced their minimum height and removed the unused streak
  subtitle input.
- Added a reduced-motion-aware 120ms, 3% Reanimated press scale using the
  supported `ease-out` timing function; removed the now-unused arrow icon.
- Validation: TypeScript, `git diff --check`, and the iOS Expo export passed.
  Targeted ESLint had no errors and 13 Kubai wildcard-module
  `import/no-duplicates` warnings. The Simulator exposed the unsupported curve
  before it was corrected. A later screenshot verified the cards render without
  subtitles or extra arrows; Simulator tap calls returned I/O errors, so press
  feedback and destination navigation remain unverified.

### 2026-11-18 — Change Home profile icon to options

- Replaced the Learning Plan header's profile glyph with an ellipsis options
  icon while keeping its existing Profile destination.
- Validation: `npx tsc --noEmit`, targeted ESLint, and `git diff --check`
  passed; the updated Home header was visually checked in the iPhone 17
  Simulator.

### 2026-11-18 — Replace dashboard action icons with Kubai

- Installed `kubai-icons-react` and its static `kubai-icons` data dependency;
  added `KubaiNativeIcon` to render Kubai SVGs natively with `react-native-svg`.
- Replaced the tab icons (Home, Library, Profile), Learning Plan options,
  Notes, Quizzes, Streaks and progress/action icons, and Create-sheet action
  icons. Kept the standalone Create Plus as Lucide because Kubai had no good
  match; onboarding, login, and welcome icons were not changed.
- Validation: `npx tsc --noEmit` and `git diff --check` passed; targeted ESLint
  had no errors and 14 `import/no-duplicates` warnings caused by Kubai's
  wildcard icon-module type declaration. `npx expo export --platform ios
  --output-dir /tmp/skeeme-kubai-export` succeeded. The iPhone 17 Simulator
  displayed the dashboard icons; repeated Simulator I/O errors prevented
  testing the Create sheet and navigation taps.

### 2026-11-18 — Keep tab blur inside the floating pill

- Kept Home, Library, and Profile inside a pill-shaped BlurView, removing the
  full-width rectangle behind it. The pill blur strengthens when the active tab
  is scrolled; Create remains a separate blue circular button.
- Added extra scroll clearance beneath the floating controls and updated the
  navigation notes.
- Validation: mobile TypeScript check and `git diff --check` passed; targeted
  ESLint had no errors and one existing unused `BookMarked` warning in
  `profile.tsx`. A final Simulator refresh was blocked by active user input, so
  visual verification of the revised pill remains open.

### 2026-11-18 — Rework Home as a Learning Plan overview

- Replaced the Home greeting, sample resume item, and feature grid with Notes,
  Quizzes, and Streaks destinations, honest weekly-activity summaries, and a
  seven-day chart using account data only.
- Used the requested blue, yellow, surface, and dark-ink palette; routed Notes
  and Quizzes to their matching Library filters.
- Validation: `npx tsc --noEmit`, targeted ESLint, and `git diff --check`
  passed. The iPhone 17 Simulator displayed the Home screen and empty-data
  states; a Notes destination tap returned an unverified Computer Use error,
  so that navigation smoke test remains open.

### 2026-11-18 — Route directly to dashboard on launch for design iteration

- Updated `app/_layout.tsx` so unauthenticated app launches open directly into `/(drawer)/(tabs)` (Dashboard), bypassing the welcome/auth-selection and onboarding flows.
- Ensured all 4 tabs (Home, Library, Create, Profile) operate seamlessly on mock/fallback data without requiring live backend APIs or active tokens.
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Implement new 4-tab navigation and calm workspace dashboard

- Built the new permanent 4-tab navigation structure in `app/(drawer)/(tabs)/_layout.tsx`: Home (`index`), Library (`library.tsx`), Create action sheet trigger (`create.tsx`), and Profile (`profile.tsx`).
- Created `CreateBottomSheet.tsx` presenting the 5 core creation actions (New notes, Upload material, Generate summary, Create flashcards, Create a quiz) as a native modal with smooth backdrop.
- Redesigned the Home dashboard (`app/(drawer)/(tabs)/index.tsx`) using the new calm workspace philosophy:
  - `DashboardHeader.tsx`: Time-aware greeting (`Good morning! ☀️` / `Good afternoon!` / `Good evening! 🌙`), student name, formatted date, streak badge, and avatar.
  - `SkeemyCompanionCard.tsx`: Warm, friendly card with Skeemy avatar and dynamic contextual messages (`dashboardMascotDialogue.ts`).
  - `RecentActivitySection.tsx`: "Pick up where you left off" queue with measurable progress and direct "Continue →" CTA.
  - `LearningSpaceSection.tsx`: 2x2 functional feature discovery grid for My notes, Flashcards, Summaries, and Quizzes.
  - `LearningRhythmSection.tsx`: Consistency tracker with study time, streak, and M-T-W-T-F-S-S weekly activity points.
- Fixed SDK 57 Expo Router compatibility by replacing `@react-navigation/native`'s `useFocusEffect` with `expo-router`'s export in `create.tsx`.
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Document dashboard design philosophy, layout, and four-tab navigation

- Added `Dashboard architecture and design philosophy` section to `CORE.md`.
- Documented the three core principles (Clarity, Continuity, Companionship) and the calm workspace palette (Primary `#0755B5`, Accent `#FFD500`, Surface `#F7F9FC`, Text `#202B3C`).
- Documented the 4-tab navigation structure (Home, Library, Create bottom sheet, Profile) and Study Planner placement.
- Documented the full dashboard layout hierarchy: Welcome header with time-aware greetings and dynamic Skeemy dialogues, "Pick up where you left off" priority queue with measurable progress, "Your learning space" feature cards, and "Your learning rhythm" consistency metrics without toxic gamification.
- Validation: `git diff --check` passed clean.

### 2026-11-18 — Preload Study Glow mascot and show instant poster

- Created `preloadStudyGlow.ts` which background-downloads the Study Glow `.mov` clips into `FileSystem.cacheDirectory` and swaps runtime graph video URLs to local `file://` URIs, enabling instant playback like `AnimatedMascot`.
- Triggered background preloading early in `app/_layout.tsx` on launch and `app/(onboarding)/_layout.tsx` on onboarding start.
- In `StudyGlowMascot.tsx`, added a zero-latency still poster (`study-glow-idle.png`) on frame 0 until `onClip` / `onPose` fires, eliminating blank transparent gaps while video buffers.
- Synchronized the Idle -> Reading transition timer to start only after video playback begins (`videoReady`).
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Reset onboarding selections on app reload

- Changed onboarding data handling in `authStore.ts` so in-progress onboarding selections (`onboardingData` and `onboardingStep`) are purely in-memory during an active onboarding run and never persisted across app reloads.
- In `hydrate()`, explicitly deleted any residual `onboarding_data` and `onboarding_step` from `standardStorage` and initialized `onboardingData: {}` and `onboardingStep: 0`.
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Increase separation between mascot stage and headline

- Increased `marginBottom` on `mascotStage` in `save-study-plan.tsx` to 43px, lifting the grouped Skeemy and 3D scattered papers higher up and giving comfortable breathing room above "Save your study plan".
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Remove Continue with email from save study plan screen

- Removed the "Continue with email" yellow CTA button, the "or" divider, and unused `Mail` icon imports from `save-study-plan.tsx`. The screen now directly presents the native Apple and Google sign-in options under the study plan hero.
- Validation: `npx tsc --noEmit` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Elevate Skeemy slightly above surrounding 3D papers

- Lifted Skeemy slightly (`translateY: -16`) and moved his contact ground shadow up (`bottom: 12 * scale`) so he sits cleanly elevated above the scattered floor papers, preventing the front notes from overlapping his blue base and hands.
- Adjusted front papers (sheet 6 and sticky note 7) downwards slightly (`bottom: -22 * scale` and `-20 * scale`) to frame his footing on the perspective floor plane.
- Validation: `npx tsc --noEmit` passed with 0 errors.

### 2026-11-18 — Fix Study Glow mascot: use delivery JSON instead of canvas URL

- Root cause: `url=` prop routes through `KeptRelease.swift` which downloads all files to disk before rendering — this stalls silently on device so Skeemy never appears. The `delivery=` prop streams `.mov` via `WebLoader`/AVPlayer (the same path `AnimatedMascot` uses with `clip=`).
- Fix: import `studyGlowDelivery.json` (verified 200-OK signed URLs) and pass `delivery={deliveryJson}` with `getDelivery` callback for link refresh. Removed `url=` prop entirely.
- Files: `components/StudyGlowMascot.tsx`, `components/studyGlowDelivery.json`.
- Validation: `npx tsc --noEmit` passed with 0 errors.

### 2026-11-18 — Render 3D perspective floor plane with flat scattered papers around Skeemy

- Transformed the scattered study papers in `save-study-plan.tsx` into a 3D ground plane surrounding Skeemy's base using `perspective: 450` and `rotateX: '68deg'–'70deg'`, making the sheets lie completely flat on the floor in perspective.
- Split papers into behind and front depth layers with an elliptical contact ground shadow, immersing Skeemy in the center of scattered notes, piles, and yellow sticky pads on the floor.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Add scattered study papers under Skeemy and optimize save screen layout

- Added `ScatteredStudyPapers` surrounding Skeemy's base in `save-study-plan.tsx`, depicting scattered note sheets, lined exam pages, dog-eared cards, and yellow sticky pads underneath him to illustrate physical notes becoming organized on the phone.
- Pinned the top back arrow further up at `insets.top + 4` (matching other onboarding screens) and anchored the entire content block downwards via `justifyContent: 'flex-end'` and balanced padding to eliminate excess bottom space.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Provide direct release delivery for Study Glow mascot and tighten screen layout

- Bundled the `Study Glow` canvas delivery schema directly in `studyGlowDelivery.ts` and passed `delivery={STUDY_GLOW_DELIVERY}` with `getDelivery` into `MaskoView`. This bypasses the native iOS player's `KeptRelease` disk-download requirement for `url`, streaming the alpha HEVC video directly via `WebLoader` upon mount.
- Reduced excessive vertical spacing above the "Continue with email" button in `save-study-plan.tsx` by removing `flexGrow: 1` from `hero`, centering the content block, and setting a compact 16px bottom margin on the subtitle.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Unify Save Study Plan headline typography in Allo font

- Unified "Save your study plan" headline into a single cohesive title in `save-study-plan.tsx`, removing the split multi-box layout and the `Bungee-Regular` font in favor of `Allo-Bold` with an `Allo-Black` emphasis for "study plan" in `#FFDF00` yellow.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Match Save Study Plan to Blue & Yellow brand theme and fix Masko playback

- Aligned `save-study-plan.tsx` with the brand theme established on `auth-select.tsx`: vibrant `#0057B8` background, `#FFDF00` yellow header typography (`Bungee-Regular` for "STUDY PLAN"), bright yellow capsule primary button for email sign-up, clean white cards for Apple and Google, and light status bar.
- Fixed `StudyGlowMascot`: stripped all artificial React Native `<Image>` overlay wrappers that were sitting on top of `MaskoView` and blocking animation frames. `MaskoView` now renders directly with autoPlay, and triggers `behavior::focus = true` after 1.5s to smoothly transition from Idle into Reading.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Refine Save Study Plan with Blue & Yellow theme and persistent mascot loading

- Fixed mascot disappearing in `StudyGlowMascot`: eliminated premature fallback timer so the still poster image persists seamlessly over the view until live video playback actually starts (`onClip`/`onPose`), preventing any flash of empty space. Scheduled the Idle-to-Reading transition 1.8s after live frames begin.
- Redesigned `save-study-plan.tsx` around the core Skeeme Blue (`#007AFF`) and Yellow (`#FFDF00`) palette: added a glowing ambient yellow halo behind Lumi, a `✨ PLAN GENERATED` golden badge, and promoted "Continue with email" to the primary solid blue CTA button with vibrant elevated shadow.
- Removed the "Already have an account? Log in" section entirely as requested.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Fix buttons and mascot Idle-to-Reading animation in Save Study Plan

- Replaced `Pressable` functional styles in `GoogleSignInButton`, `AppleSignInButton`, and `save-study-plan.tsx` with `TouchableOpacity` + `activeOpacity` to prevent NativeWind v4 from stripping button box layout and styling. Styled all auth choices as solid elevated cards with proper shadows, 56px height, and rounded corners (18px).
- Fixed `StudyGlowMascot`: supplied the updated canvas delivery URL key as the default, prevented the static poster image overlay from permanently covering the live player, and scheduled `behavior::focus = true` after initial idle playback so the graph triggers the `Idle -> Reading` transition clip and loops reading state.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed clean.

### 2026-11-18 — Add the Save Your Study Plan handoff

- Added the post-onboarding account screen and kept answers local until the
  signed-in account accepts them. Reused the native Google sign-in helper,
  added Apple identity-token verification, and integrated the supplied Study
  Glow mascot canvas.
- Validation: student-app TypeScript, focused ESLint (0 errors; existing
  warnings), iOS Expo export, `cd skeeme-go && go test ./...`, and
  `git diff --check` passed. The iPhone 17 Simulator loaded the auth-selection
  screen, but UI taps failed as unverified; the save screen and native provider
  flows still need Simulator verification and an Apple-enabled native rebuild.

### 2026-11-18 — Polish the Save Your Study Plan screen

- Rebalanced the iOS layout around the animated mascot and grouped the Apple,
  Google, and email choices with existing-account/legal links below. The player
  sets `behavior::focus` on its first pose so the existing Idle-to-Reading
  transition can run; the supplied Reading pose is already a looping edge.
- Validation: student-app TypeScript, focused ESLint, iOS Expo export, and
  `git diff --check` passed. Simulator visual confirmation remains open.

### 2026-11-18 — Refine auth choices and trigger Reading animation

- Made email a full-width secondary button, strengthened the Google outline,
  and set the Masko focus input on the first live pose clip so Idle transitions
  into the existing Reading loop immediately.
- Validation: student-app TypeScript, focused ESLint, iOS Expo export, and
  `git diff --check` passed. The iOS export completed with the existing
  expo-superwall resolution warning. The iPhone 17 Simulator exposed Apple in
  its accessibility tree, but its screenshot did not reflect the updated
  styles or animation; repeat after a safe native bundle refresh.

### 2026-11-18 — Add a development shortcut to Save Your Study Plan

- Added a `__DEV__` button below “Get started” that opens the save screen
  without completing onboarding; its preview Back action returns to auth
  selection. Removed the attempted root startup redirect.
- Validation: student-app TypeScript, focused ESLint (0 errors; existing
  warnings), Impeccable detector (no findings), and `git diff --check` passed.
  No rebuild or Simulator interaction was performed.

### 2026-11-18 — Center the onboarding progress track

- Shortened the shared top progress track and centered it independently of the
  Back button, keeping the bar responsive with a 300-point maximum width.
- Validation: student-app TypeScript, focused ESLint, layout detector,
  `git diff --check`, and visual inspection in the iPhone 17 Simulator.

### 2026-11-18 — Return plan Back to the duration picker

- Made the personalized-plan Back button dismiss directly to the existing
  daily-goal route, avoiding intermediate onboarding pages.
- Validation: student-app TypeScript, focused ESLint, and `git diff --check`
  passed.

### 2026-11-18 — Add a name greeting before onboarding

- Added a name step before the first question, with typed Skeemy prompts,
  trimmed input, a personalized typed greeting, and automatic advance. Bundled
  the supplied one-shot wave clips for iOS and Android and routed onboarding
  entry points through the new screen. Updated the `OnboardingQuestion`
  component, `OnboardingData`, and the onboarding route guards.
- Validation: student-app TypeScript; targeted ESLint (no errors, existing
  warnings); iOS and Android Expo exports; `git diff --check`; Impeccable
  detector. Simulator visual verification remains open. Linting the login file
  also surfaced an unrelated existing set-state-in-effect error.

### 2026-11-18 — Replay Skeemy for the name greeting

- Fixed the personalized greeting handoff to explicitly reset and play the
  already-mounted Masko clip when the dialogue phase changes, rather than relying
  on remount autoplay.
- Validation: student-app TypeScript, focused ESLint, iOS Expo export, and
  `git diff --check` passed. Simulator playback confirmation remains open.

### 2026-11-17 — Design the sequential plan loader

- Replaced the “Powering up...” caption with a reference-inspired four-step
  loader: completed steps check off, one active progress bar fills at a time,
  and the last reaches 100% with Skeemy's 5.14-second playback stop. Kept the
  860 ms pose hold and plan reveal, moved Skeemy to the lower stage, used the
  brand's yellow sparkle accent, and avoided unsupported user-count claims.
- Added a playback-start callback to the shared mascot so the loader clock
  starts from Masko's pose/clip event. Updated the onboarding handoff notes.
- Validation: student-app TypeScript, targeted ESLint, iOS Expo export, and
  `git diff --check` passed. The iPhone 17 Simulator returned to auth during
  export; a final capture of the redesigned loader remains open.

### 2026-11-17 — Refine personalized plan loader

- Replaced the four loader labels with the user's three requested stages,
  removed their subtexts, and used Skeeme yellow on the progress fill and
  completed-stage badges.
- Validation: student-app TypeScript, targeted ESLint, and `git diff --check`
  passed. The final loader still needs a Simulator visual check.

### 2026-11-17 — Tighten plan-loader timing

- Started the progress clock on screen entry so all three stages complete in
  4.2 seconds, ahead of the 4.5-second target. Kept the mascot's 5.14-second
  stop and final-pose hold, dimmed inactive labels, and enlarged the heading.
- Added a clip-ready fallback for the mascot playback-start event so the stop
  timer works even if the native event is delayed.
- Validation: student-app TypeScript, targeted ESLint, and `git diff --check`
  passed. The latest loader still needs a Simulator visual check.

### 2026-11-17 — Replace Satoshi with Allo typography

- Installed `allo-font`; switched app-owned text styles and shared text
  wrappers to Allo while preserving the existing weight roles and separate
  display faces. Native platforms bundle the licensed OTF weights; web loads
  the variable WOFF2 through a web-only font map.
- Validation: TypeScript, targeted ESLint (0 errors; 34 existing warnings),
  iOS/Android/web Expo exports, `git diff --check`, and the Impeccable type
  detector passed. Web export exited successfully despite the existing
  Expo Superwall static-render error log. Simulator visual verification
  remains open; restart Metro after the WOFF2 asset configuration change.

### 2026-11-17 — Turn daily-goal choices into a wheel picker

- Replaced the duration cards with a centered, snapping 1–20-minute wheel,
  kept the unit to the selected number's right, reduced the space above
  Skeemy's question, and added a separate Continue action. Updated the local
  summary bank to generate singular/plural duration copy while preserving
  support for saved legacy values.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed. The iPhone 17 Simulator showed the new wheel;
  its unit-label alignment was corrected in source, but a final post-fix
  screenshot and gesture feel-check remain open.

### 2026-11-17 — Keep the duration unit on one line

- Changed the selected duration to one inline text run and removed its fixed
  width constraint, preventing “minutes” from wrapping under the number.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed. A post-fix Simulator capture remains open.

### 2026-11-17 — Set auth and splash mascot animations

- Bundled the supplied enthusiastic and resting clips for iOS and Android,
  added selectable variants to the shared Masko player, used the enthusiastic
  animation on auth selection and the resting animation on the startup splash.
- Validation: student-app TypeScript check, targeted ESLint (0 errors; existing
  warnings remain), iOS and Android Expo exports, and `git diff --check` passed.
  Expo exports reported the existing non-blocking `expo-superwall` resolution
  warning. Device visual verification remains open.

### 2026-11-17 — Allow time for the resting splash animation

- Extended the custom splash duration to 4.5 seconds so the resting animation
  has more time to play before the app continues.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Match splash duration and color to request

- Set the startup splash to the welcome screen's blue (`#0057B8`) and extended
  its duration to 5 seconds.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Set the onboarding mascot animation

- Bundled the supplied quietly writing clip for iOS and Android and use it on
  onboarding question and personalized-plan screens.
- Validation: student-app TypeScript check, targeted ESLint, iOS and Android
  Expo exports, and `git diff --check` passed. Exports reported the existing
  non-blocking `expo-superwall` resolution warning. Device visual verification
  remains open.

### 2026-11-17 — Add profile preparation mascot transition

- After a daily-goal choice, show the supplied lights-up animation for six
  seconds before the personalized plan; bundle the platform clips, retain
  onboarding progress/back navigation, and skip the wait with Reduced Motion.
- Validation: student-app TypeScript check, targeted ESLint, iOS and Android
  Expo exports, and `git diff --check` passed. Exports reported the existing
  non-blocking `expo-superwall` resolution warning. Device visual verification
  remains open.

### 2026-11-17 — Hold the profile-ready mascot pose

- Stop the Masko clip near its 5.167-second end, hold the thumbs-up pose for
  860 ms, then continue to the personalized plan instead of showing the clip's
  automatic loop.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Clarify profile preparation state

- Added “Powering up...” under the mascot and hid the progress bar on the
  profile transition while keeping Back navigation.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Reveal the study profile in place

- Replaced the separate profile-loading route with a same-screen reveal:
  Skeemy holds the final pose, rises and shrinks as the plan card enters, then
  the progress bar and Continue button return. Back remains available and
  Reduced Motion skips the choreography.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Clarify personalized study plan

- Reworded the plan intro in Skeemy's companion voice, replaced the stage
  badge with labeled focus/style/daily-goal summaries, and changed the CTA to
  “Let's do this!” with an arrow icon.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-17 — Add offline personalized learning summaries

- Replaced the individual answer recap with a concise local summary bank
  composed from the selected learning goal, study challenge, explanation
  preference, and daily target. This keeps the response ready during Skeemy's
  lights-up animation without a network request.
- Validation: student-app TypeScript check, targeted ESLint, `git diff
  --check`, and a Node check covering 1,080 current and legacy combinations
  passed. Device visual verification remains open.

### 2026-11-17 — Replace splash mascot animation

- Replaced the splash's resting clip with Skeemy's new eye-opening animation,
  bundled from the supplied iOS and Android assets. Kept the blue background
  and existing 5.2-second splash duration.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-16 — Add interactive onboarding replies

- Added choice-specific Skeemy responses to the first three question screens,
  removed “Knowing where to start” from visible study challenges, and kept
  daily-goal choices moving directly to the personalized summary.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed. Device visual verification remains open.

### 2026-11-16 — Set companion voice across onboarding questions

- Updated the explanation prompt and all four preference labels/descriptions,
  changed the study-challenge and reminder questions to Skeemy's first-person
  companion voice, and documented the voice rule for future onboarding copy.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed.

### 2026-11-16 — Simplify daily learning goal choices

- Removed the 30-minute choice, changed the prompt to “How long can we study
  for?”, and kept previously saved 30-minute answers readable in the summary.
- Validation: student-app TypeScript check, targeted ESLint, and
  `git diff --check` passed.

### 2026-11-16 — Load onboarding mascot from bundled clips

- Bundled the iOS HEVC and Android stacked clips and load them through Expo
  Assets on the welcome screen. Later screens reuse the local file instead of
  waiting for a network request; a logged remote fallback remains for asset
  extraction failures.
- Validation: student-app TypeScript check, targeted ESLint, iOS and Android
  Expo exports, and `git diff --check` passed. Expo export reports the existing
  non-blocking `expo-superwall` resolution warning. Device visual verification
  is still outstanding.

### 2026-11-16 — Restore animated mascot and native screen entry

- Restored the animated mascot on onboarding question screens and changed the
  stack from a fade to the platform-default transition so it moves in with the
  page's normal navigation gesture.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed. Device visual verification is still outstanding.

### 2026-11-15 — Show onboarding mascot immediately

- Replaced the question screen's streamed mascot with a bundled transparent still
  extracted from the existing Skeeme animation, so it is present immediately
  instead of waiting for remote media.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed.

### 2026-11-15 — Delay choice reveal until typing completes

- Added a short pause after the final typed character before revealing options
  and set hidden option opacity from the initial render to prevent a flash.
  Restored normal in-place mascot playback so it appears while the question is
  written, without an entrance effect.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed. The result still needs a device visual check.

### 2026-11-15 — Keep onboarding question layout steady

- Reserved the option list's layout space before reveal so the question and
  mascot stay in their final positions. Options reveal without causing layout
  movement.
- Validation: student-app TypeScript check, targeted ESLint, iOS Expo export,
  and `git diff --check` passed. The result still needs a device visual check.

### 2026-11-15 — Sequence onboarding question reveals

- Changed onboarding page navigation to native fades. Question prompts type in
  before their options fade up as a group; completed sequences are remembered
  for the app session and reset when a new flow starts from auth selection.
  Reduced Motion skips typing and retains a short opacity fade.
- Added the same one-time soft reveal to the personalized result screen.
- Validation: student-app TypeScript check, targeted ESLint (0 errors; 3 existing
  unused legal-link warnings in `auth-select.tsx`), iOS Expo export, and
  `git diff --check` passed. The motion still needs a real-device feel check.

### 2026-11-15 — Simplify explanation preferences

- Removed the step-by-step choice and the secondary descriptions from the simple
  and detailed choices. Kept previously saved step-by-step answers readable in
  the personalized summary.
- Validation: student-app TypeScript check, targeted ESLint, and `git diff --check`
  passed.

### 2026-11-15 — Add breathing room below onboarding choices

- Increased the shared onboarding list's trailing scroll padding and matched the
  personalized result screen so the final option/content clears the bottom edge.
- Validation: student-app TypeScript check, targeted ESLint, and `git diff --check`
  passed. The updated spacing has not yet been visually rechecked in Simulator.

### 2026-11-15 — Build learning-preference onboarding

- Replaced the blank onboarding entry with the learning-goals, explanation,
  study-challenges, daily-goal, personalized-summary, and optional-reminder
  screens. Connected answer persistence to signup and authenticated profiles,
  and gated notification registration on explicit reminder opt-in.
- Added a focused handler test covering authenticated onboarding profile
  persistence. Updated the mobile route documentation.
- Validation: student-app TypeScript check, Go handler tests, and iOS Expo
  export passed. `git diff --check` passed. Targeted ESLint on the onboarding
  routes and related files reported zero errors and 56 warnings; a broader
  targeted run still reports the existing `login.tsx` state-in-effect error.
  Simulator interaction was interrupted, so the onboarding screens remain
  visually unverified.

### 2026-11-15 — Realign onboarding flow to Fox App design reference

- Completely overhauled the onboarding screens (`start`, `explanation-preferences`,
  `study-challenges`, `daily-goal`, `personalized-plan`, `reminders`) to faithfully
  match the Fox App reference screens:
  - Unified onboarding styling architecture under [`onboardingStyles.ts`](file:///Users/gcg/skeeme/student-app/components/onboarding/onboardingStyles.ts)
    and [`OnboardingCard.tsx`](file:///Users/gcg/skeeme/student-app/components/onboarding/OnboardingCard.tsx).
  - Replaced `Pressable` functional styles with `TouchableOpacity` to eliminate NativeWind
    v4 style dropping issues (where `flexDirection: 'row'`, borders, and backgrounds
    were stripped).
  - Cards redesigned as solid white, elevated elements with no harsh borders (`borderWidth: 1`,
    `borderColor: 'rgba(0,0,0,0.03)'` / almost invisible), defined by soft ambient drop shadows
    (`shadowOffset: { width: 0, height: 4 }`, `shadowOpacity: 0.08`, `shadowRadius: 12`, `elevation: 3`),
    fatter and roomier proportions (`minHeight: 64`, `borderRadius: 18`, `paddingHorizontal: 20`,
    `paddingVertical: 16`), sitting against an off-white canvas (`#F8F9FA`).
  - Removed background strip and top border behind the Continue button in [`OnboardingFooter.tsx`](file:///Users/gcg/skeeme/student-app/components/onboarding/OnboardingFooter.tsx),
    allowing the blue pill button to float freely over the canvas.
  - Question card next to mascot redesigned as a compact, solid floating cloud (`maxWidth: 220`, `borderRadius: 22`,
    `shadowOffset: { width: 0, height: 6 }`, `shadowOpacity: 0.08`, `shadowRadius: 16`, `borderWidth: 0`),
    centralized into [`OnboardingQuestion.tsx`](file:///Users/gcg/skeeme/student-app/components/onboarding/OnboardingQuestion.tsx)
    featuring punchy Satoshi-Black typography (`fontSize: 20`, `lineHeight: 25`, `letterSpacing: -0.4`).
  - Increased mascot size from 86px to 130px for a prominent character presence matching the Fox reference.
  - Eliminated the pale disabled card style on the Continue button: button now stays solid blue (`ONBOARDING_BLUE` `#007AFF`) with white text, using `opacity: 0.45` when disabled so it never resembles a white background card.
  - Option card labels set in crisp `Satoshi-Bold` typography (`fontSize: 16`, `lineHeight: 21`) for clean readability without overpowering the question header.
  - Streamlined the initial goals list to 4 focused options (removed "Understand difficult topics" and "Turn my materials into clear notes"), fitting the viewport cleanly without scrolling.
  - Refactored onboarding interaction to single-selection tap-to-advance flow:
    - Removed Continue button from question screens 01 (`start`), 02 (`explanation-preferences`), 03 (`study-challenges`), and 04 (`daily-goal`).
    - Every question is single-select; selecting an option triggers haptic feedback and immediately advances to the next screen after an 180ms visual confirmation delay.
    - Preserved answers when navigating backwards via Expo Router stack and Zustand `onboardingData` state.
    - Updated question 06 to "When should Lumi remind you?" with one-tap selection or skip.
    - Screen 05 (`personalized-plan`) retains the primary Continue CTA to proceed to reminders.
    - Updated progress bar to reflect 6 total screens (`const STEPS = 6;`).
  - Tastefully integrated Skeeme's Primary Blue (`#007AFF`) and Secondary Yellow (`#FFDF00`):
    yellow milestone cap on the progress bar, yellow `STAGE 1 • FOUNDATION` pill badge and
    bullet dots on the celebratory plan card, and rich blue primary action button with ambient glow.
  - Subtitled cards on subsequent screens matching reference screen 2 ("Brand new", "Some words").
  - Personalized plan screen matching phone 4 with a centered celebratory mascot and
    deep blue "UNIT 1" plan card.
- Diagnosed and resolved the root cause of non-bold Satoshi text rendering:
  - Discovered that `student-app/assets/fonts/Satoshi-*.ttf` font binaries had corrupted
    `name` tables with PostScript names (`nameID=6`), full names (`nameID=4`), and family names
    (`nameID=1`) set to literal `'false'`.
  - On iOS CoreText / React Native, this caused custom font matching to silently fail and fall back
    to system default (San Francisco Regular).
  - Rebuilt all four font binaries (`Satoshi-Regular.ttf`, `Satoshi-Medium.ttf`, `Satoshi-Bold.ttf`,
    `Satoshi-Black.ttf`) with correct OpenType `name` table records, table directory offsets, and
    head table checksum adjustments.
  - Validation: verified TTF name tables for all 4 weights via binary inspection; ran
    `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` (0 errors);
    `git diff --check` passed clean.
- Validation: `npx tsc --noEmit` passed with 0 errors across `student-app`; targeted
  ESLint on onboarding components and routes passed with 0 errors; `git diff --check` passed.

### 2026-11-15 — Refine onboarding selection layout

- Removed decorative option icons and tightened the choice rows into separate
  bordered cards. The question and choices now bottom-align below the top
  progress bar; selection uses a gray border by default and a blue border/check
  when selected. The enabled Continue action is a full-width yellow button with
  blue text.
- Validation: TypeScript, targeted ESLint, iOS Expo export, `git diff --check`,
  and the Impeccable layout detector passed. Expo export continues to show the
  existing expo-superwall resolution warning. A follow-up simulator capture
  still showed the previous choice and Continue styling; a reload attempt was
  blocked by the simulator's focus guard, so runtime visual confirmation is
  still open.

### 2026-11-15 — Hold auth selection on blue and yellow

- Removed the 800ms headline color/font loop and its focus, app-state, and
  reduced-motion scheduling. The auth screen now stays on the blue `#0057B8`
  and yellow `#FFDF00` Bungee theme from the supplied screenshot; the mascot
  animation remains.
- Validation: student-app TypeScript check and iOS Expo export passed; targeted
  ESLint had zero errors and three existing unused legal-link warnings.
  `git diff --check` passed, and no headline-cycle logic remains. The Expo export
  still reports the existing expo-superwall resolution warning. The iPhone 17
  simulator showed the static blue/yellow screen and mascot.

### 2026-11-15 — Replace onboarding flow with blank start

- Routed “Get started” to a blank, theme-aware onboarding start screen, removed
  the old multi-step routes and their now-unused shared components, and removed
  the obsolete settings replay entry. Updated the auth guard and mobile route
  documentation.
- Validation: student-app TypeScript check and iOS Expo export passed; targeted
  ESLint had zero errors and 34 existing warnings. Including settings exposed
  its pre-existing `react-hooks/set-state-in-effect` error at `settings.tsx:90`.
  `git diff --check` passed, and no references to the deleted routes or
  components remained in app source.

### 2026-11-14 — Fix Metro font asset requests

- Fixed the nested encoded font asset URL that caused the iOS dev-client
  `ENOENT` and left the app on its splash screen. A Metro asset plugin now
  rewrites only TTFs in `assets/fonts` to direct asset paths; other assets are
  unchanged.
- Validation: plugin assertions passed; a fresh iOS dev bundle used direct
  paths for all eight fonts and all eight asset requests returned HTTP 200;
  TypeScript, targeted ESLint, iOS Expo export, and `git diff --check` passed.
  The simulator later returned to auth-select; the headline-size visual check
  is recorded below.

### 2026-11-15 — Fit Pacifico auth headline

- Reduced only the Pacifico theme's headline size from 40 to 34 so its script
  lettering has more room inside the existing highlight.
- Validation: student-app TypeScript check passed; targeted ESLint had no errors
  (three existing unused legal-link warnings); `git diff --check` passed. The
  simulator was inspected on the Bodoni theme; Pacifico's green theme still
  needs a visual fit check.

### 2026-11-15 — Match auth page to headline colors

- Made the full auth-selection background follow the headline's color cycle and
  matched the intro, CTA, account prompt, and status-bar style to each theme for
  contrast.
- Validation: student-app TypeScript check passed; targeted ESLint had no errors
  (three existing unused legal-link warnings); `git diff --check` passed. The
  iPhone 17 screenshot showed the blue/yellow theme; other cycle states remain
  to be visually checked.

### 2026-11-14 — Cycle auth headline colors and fonts

- Added five high-contrast headline color/font themes that switch together every
  800ms. The cycle pauses when auth-select loses focus, the app backgrounds, or
  Reduce Motion is enabled. Added Bungee, Comic Neue, Bodoni Moda, and Pacifico
  font assets with their SIL Open Font License files.
- Validation: student-app TypeScript check passed; targeted ESLint had no errors
  (three existing unused legal-link warnings in auth-select and warnings in
  app/_layout.tsx); `git diff --check` passed for the changed UI files; the iOS
  Expo export succeeded and included all four new fonts; the generated Metro
  `unstable_path` requests for those assets returned HTTP 200; each color pair's
  contrast exceeds 5:1. The iPhone 17 Simulator remains at the dev-client
  launcher, so the animated screen still needs a visual review.

### 2026-11-14 — Add auth-selection mascot test animation

- Added the supplied “Idle → Wakes” clip above the auth headline using the
  maintained `@masko/player-react-native` Expo module. The player uses the
  transparent HEVC file on iOS and stacked MP4 on Android, mutes audio, respects
  Reduce Motion, and pauses when offscreen/backgrounded. The deprecated
  `expo-transparent-video` package was not added.
- Validation: student-app TypeScript check passed; targeted ESLint had no errors
  (three existing unused legal-link warnings); iOS and Android Expo autolinking
  resolved the Masko module; `git diff --check` passed. The iOS dev-client build
  succeeded, installed, and launched on iPhone 17; the auth screen showed the
  mascot and no unimplemented native-view error. Android was autolink-checked
  only; native build/device review remains open.

### 2026-11-14 — Migrate app typography to Satoshi

- Routed app-owned React Native `Text` and `TextInput` usage through shared
  Satoshi-aware wrappers across 48 files. The wrappers map weight styles to
  static Satoshi faces and remove generic font weights when a Satoshi face is
  selected, while preserving explicit families and monospaced text.
- Validation: `cd student-app && npx tsc --noEmit`, targeted ESLint for the
  shared font resolver and wrappers, and `git diff --check` passed. The iPhone 17
  screen was inspected, but a reload after the final weight-resolution change
  was blocked by the computer-use focus guard; fresh visual confirmation remains
  open.

### 2026-11-14 — Remove onboarding header gap

- Hid the blank nested stack header on the auth selection screen only; the
  screen's safe-area padding and headers on other onboarding routes are
  unchanged.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors and four warnings in `auth-select.tsx`; layout detector returned no
  findings; `git diff --check` passed. The iPhone 17 simulator confirmed the
  white gap is gone.

### 2026-11-14 — Simplify auth selection screen

- Replaced the carousel, onboarding copy, and legal footer with a white screen
  containing uniformly styled Google, Apple (iOS only), and Email buttons.
  Buttons use `#007AFF` with a `#FFDF00` accent and retain their existing actions.
- Validation: student-app TypeScript check, targeted ESLint, layout detector,
  and `git diff --check` passed; the iPhone 17 simulator showed the three
  buttons on the white screen.

### 2026-11-14 — Replace auth choices with Get started

- Replaced the provider buttons with one "Get started" button that opens the
  existing `/signup` flow.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed; iPhone 17 simulator
  confirmed the single CTA on white.

### 2026-11-14 — Move Get started to bottom

- Anchored the auth selection CTA to the bottom of its white screen while
  preserving safe-area spacing.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed; iPhone 17 simulator
  confirmed the bottom placement.

### 2026-11-14 — Narrow CTA and add login link

- Narrowed the bottom CTA and added a text-only existing-account prompt linking
  to `/login`. Used the accessible blue text token for the link; kept yellow as
  the CTA's signature shadow accent rather than low-contrast text on white.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed; iPhone 17 simulator
  confirmed the narrower button and text link.

### 2026-11-14 — Add auth legal notice

- Added the requested subdued Terms of Use and Privacy Notice links beneath the
  Get started and Log in actions; the bottom-anchored group raises the actions to
  make room.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed. Simulator review of
  this latest legal notice remains open because computer-use access was not
  approved.

### 2026-11-14 — Fix auth legal wrapping and link targets

- Kept “Privacy Notice” together by separating the legal sentence from a row of
  links, and gave the Log in, Terms of Use, and Privacy Notice links at least
  44-point touch targets without adding visible button styling.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed. Simulator review
  remains open because computer-use access was not approved.

### 2026-11-14 — Tighten auth legal spacing

- Aligned legal-link labels to the start of their 44-point touch targets so the
  Terms row sits closer to the disclosure text without shrinking hit areas.
- Validation: student-app TypeScript check and targeted ESLint passed; layout
  detector returned no findings; `git diff --check` passed. Simulator review
  remains open because computer-use access was not approved.

### 2026-11-14 — Apply Satoshi to auth selection

- Added Fontshare Satoshi Regular, Medium, and Bold TTF assets; preloaded them
  with the existing Expo font loader and applied them only to the auth-select
  screen.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors (34 warnings across the two targeted files); type detector returned no
  findings; iOS Expo export succeeded with an existing expo-superwall resolution
  warning; `git diff --check` passed. The user-provided simulator screenshot
  showed the font applied.

### 2026-11-14 — Bold Get started label

- Added the Satoshi Black weight and applied it to the Get started button label.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors (34 warnings across the two targeted files); type detector returned no
  findings; `git diff --check` passed; iOS Expo export succeeded with the
  expo-superwall resolution warning. A post-change simulator review was not
  performed.

### 2026-11-14 — Add auth-selection headline

- Added “Turn pages into” in Satoshi Bold and “BRIGHT iDEAS” in Satoshi Black
  above the CTA, with blue text on a yellow highlight for contrast. Kept the
  white area above open for the planned animated mascot.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors and three existing unused legal-link warnings; Impeccable type scan
  returned no findings; iPhone 17 Simulator confirmed the headline placement.

### 2026-11-14 — Refine auth headline weight and spacing

- Kept “BRIGHT IDEAS” blue on yellow, changed its face to Satoshi Bold, and
  increased the gap below the headline group to 36 points. Both headline lines
  remain enlarged.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors and three existing unused legal-link warnings; Impeccable type scan
  returned no findings; iPhone 17 Simulator showed the larger headline and
  increased spacing.

### 2026-11-14 — Strengthen auth headline weight

- Switched “BRIGHT IDEAS” to the heavier Satoshi Black face while retaining blue
  lettering on the yellow highlight, 40/48 sizing, and 36-point CTA spacing.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors and three existing unused legal-link warnings; Impeccable type scan
  returned no findings; iPhone 17 Simulator was reviewed; `git diff --check`
  passed.

### 2026-11-14 — Reduce Home to its header and prompt

- Removed the study-tool shortcuts from Home so only the greeting/streak header
  and "Need help studying today?" prompt remain. Hid Chat alongside History in
  the tab bar, leaving Home as the only visible tab; route and feature code is
  retained.
- Updated the student-app route/capability notes.
- Validation: student-app TypeScript check and targeted ESLint passed;
  `git diff --check` passed; the iPhone 17 simulator showed only the requested
  Home content and tab.

### 2026-11-13 — Remove Home tasks and hide History navigation

- Removed the Home daily-goal/task UI and generation/completion logic, including
  its service and unused API fetches. Kept quiz and flashcard history writes and
  the history screens in code, but hid History from the primary tabs and removed
  account shortcuts that would navigate to those hidden routes.
- Updated the student-app route/capability notes.
- Validation: student-app TypeScript check passed; targeted ESLint reported no
  errors and eight warnings in `account.tsx`; `git diff --check` passed and the
  Impeccable detector returned no findings. The simulator confirmed the Home
  task/goal UI and History tab are absent.

### 2026-11-12 — Remove Pro upsell from Home

- Removed the Skeeme Pro promotion from the Home dashboard and tightened the
  goal-to-tools layout. Reworked the three study actions as compact blue-backed
  shortcuts and made goal/streak taps scroll to the measured task section rather
  than a fixed offset.
- Validation: `cd student-app && ./node_modules/.bin/tsc --noEmit` passed;
  targeted ESLint reported no errors and two existing warnings (unused `width`
  and animation hook dependencies); `git diff --check` passed. The user's
  simulator screenshot was reviewed to add more space above Daily Goal.
- No app build or release was produced. Fresh device/simulator review remains
  open under Visual migration.

### 2026-11-12 — Restore Home content and space the goal card

- The user's simulator capture showed the dashboard content missing and the
  Daily Goal card too close to the headline. Removed the delayed opacity
  animation from the full content section, added explicit top spacing to the
  goal card, and retained generous hero bottom padding.
- Validation: `cd student-app && ./node_modules/.bin/tsc --noEmit` passed;
  targeted ESLint reported no errors and one existing unused-`width` warning;
  `git diff --check` passed. No fresh native simulator capture was completed.

### 2026-11-08 — Add iOS yearly discount follow-up draft

- Duplicated Android discount paywall `234322` into iOS as draft `290222`,
  removed the Play Store bindings, and bound the iOS annual SKU
  `com.skeeme.app.pro_yearly`. Copy now uses the localized first-year offer price
  only for introductory-offer-eligible users and otherwise displays the regular
  annual plan and renewal price.
- The initial App Store offer was intended to be $17.49 for one year in the US.
  Later verification found that Apple's configured US price was $17.99; the
  correction is recorded in the activation entry below.
- Created campaign `117415` for `upgrade_discount_trigger`, with the draft paywall
  as its treatment. The campaign placement and audience are disabled pending
  publication and app rollout.
- Updated `student-app/app/paywall.tsx` to offer the follow-up to 50% of iOS
  upgrade-paywall dismissals (not onboarding, skips, or errors), and
  `student-app/lib/monetization.tsx` to distinguish genuine dismissals from
  placement skips/errors.
- Validation at that checkpoint: `cd student-app && ./node_modules/.bin/tsc
  --noEmit` passed; targeted ESLint completed with existing warnings and no
  errors; `git diff --check` passed. The paywall was still a draft and the
  campaign placement/audience were disabled. The editor preview had no store
  price values, so dynamic prices appeared blank.
- The app build was not created or shipped; see the activation entry for the
  current dashboard state and remaining rollout steps.

### 2026-11-08 — Correct and activate iOS yearly discount follow-up

- Verified the App Store offer was pay up front for one year, but its US price was
  $17.99 instead of the approved $17.49. Apple has a $17.49 price point. With user
  approval, removed the existing offer records and recreated offers for all 175
  available territories at the $17.49 US reference price, starting 2026-11-08.
  The regular $34.99 US annual renewal price was not changed.
- Published paywall `290222` as version 5 and enabled campaign `117415`'s
  `upgrade_discount_trigger` placement and no-active-Pro audience. The treatment
  points to the yearly discount paywall.
- The CLI's `asc offers create` documentation says overlapping offers are
  overwritten, but Apple rejected the attempted replacement with HTTP 409. This
  was reproduced on current CLI 2.5.1 and reported to Superwall (feedback request
  16). The rejected request did not change the offer; the existing offers were
  then replaced with the user's approval.
- Validation: App Store Connect returned 175 offers with no mode/duration/date
  mismatches and a US price of $17.49; `paywalls get` confirmed paywall version 5
  is active; `campaigns get` confirmed the placement and audience are enabled.
- Remaining: ship the app build containing the 50% genuine-dismissal routing and
  verify the App Store subscription submission/review state (`READY_TO_SUBMIT`
  at last check) before expecting eligible live customers to purchase the offer.

### 2026-11-22 — Fix Expo SDK 58 ExpoModulesJSI Swift 6 data-race compile error and add post-splash Welcome entrance animation

- Patched `student-app/node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift` (`withEncodedValue`) to pass `Int(bitPattern: slot)` across the `JavaScriptActor.assumeIsolated` closure boundary, resolving the Xcode 26.2 Swift 6 `sending 'slot' risks causing data races` compile error during `npx expo run:ios`.
- Exported `useSplashCompleted()` from `student-app/components/AnimatedSplash.tsx` and generated frame-0 posters (`enthusiastic-scribbles-poster.png`, `peacefully-opens-poster.png` in `student-app/assets/mascot/`).
- Updated `student-app/app/(onboarding)/auth-select.tsx` (and restored logged-out routing to `/(onboarding)/auth-select` in `student-app/app/_layout.tsx`) so that right when the splash screen finishes, Skeemy drops in from the top with a spring bounce, `"Turn pages into"` and `"BRIGHT IDEAS"` wrinkle/unfurl into place, and `"Get started"` / `"Not New? Log in"` spring up.
- Validation: Verified `ExpoModulesJSI` with Xcode `swift-frontend -typecheck` (Swift 6 mode, 0 errors); `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` had 1 pre-existing SDK 58 type check running.

### 2026-11-22 — Redesign Support screen and restrict Create hint arrow to Home tab

- Redesigned `student-app/app/(drawer)/support.tsx` on `DASHBOARD_THEME`:
  - Standardized the top bar with a circular white Back button and `Allo-Bold` `23px` `"Support"` title (removing the duplicate `"How can we help?"` hero heading and legacy `GlassSurface` wrapper).
  - Added 3-column tactile `TOPIC` tiles (`Bug`, `Billing`, `Feedback`) with bare 3D matte Streamline Stickies icons (`BugIcon`, `MoneyCoinIcon`, `MailIcon`) and warm-gold radio indicators.
  - Replaced the nested grey textarea and dashed box with a clean white `MESSAGE` writing card, a tactile `ATTACHMENT` screenshot row (`PictureIcon` + `Optional` pill, or image preview with `CancelIcon` remove button), and [`FloatingSaveCapsule`](file:///Users/gcg/skeeme/student-app/components/dashboard/FloatingSaveCapsule.tsx) (`label="Send"`).
- Fixed the bouncing yellow Create (+) hint arrow appearing on Study history after returning from a quiz:
  - Restricted `<CreateButtonHint />` in `student-app/app/(drawer)/(tabs)/_layout.tsx` to render only when `activeRoute === 'index'` (Home).
  - Tracked `lastConsumedHintKey` in `student-app/components/dashboard/CreateButtonHint.tsx` so remounting the tab bar after leaving a quiz or flashcard route never replays a previously consumed `hintKey`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Overhaul Saved Offline Flashcards screen with 3D fanned deck stack, Y-axis flip, and illuminated answer stage

- Rebuilt `student-app/app/(drawer)/(tabs)/history/saved/flashcards/[id].tsx` on `DASHBOARD_THEME.surface` (`flex: 1` full-screen alabaster canvas, eliminating the starry blue background bleed):
  - Standardized the top bar with a circular white Back button, compact `112×5px` progress track, and tabular-nums `N / M` counter pill.
  - Built a full-height 3D fanned flashcard stack (tilted warm-gold far card + cool-alabaster near card that peel away as cards remain) with a Reanimated 3D Y-axis flip (`perspective: 1400`, `rotateY: 0° ↔ 180°` + scale dip) and card-to-card horizontal spring transitions, keeping every `useAnimatedStyle` `<Animated.View>` free of static array styles and locking explicit `height: heroCardHeight` on both `cardFrontSurface` and `cardBackSurface` so advancing between cards never collapses the card layout.
  - Designed the front face (clean pure-white card with auto-scaled centered `Allo-Black` prompt) and illuminated warm-gold back face (`#FFFDF4` with `#FFD500` border and centered `Allo-Bold` answer), without top `QUESTION`/`ANSWER` labels or inner `"Tap to flip"` pills.
  - Added a bottom dual 3D tactile capsule dock (`Back` white 3D capsule + `Next` / `Finish` gold 3D capsule) and an open-stage `<AnimatedMascot size={224} animation="celebrates" />` completion screen (`"All flashcards reviewed and lit up."`) with `Again` / `Done` 3D capsules.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Eliminate Study History and Quiz Result mascot load delay with bundled local clips and frame-0 posters

- Registered `'reading'` in `student-app/components/mascotClipUrls.ts`, `mascotClip.ios.ts` (using bundled `study-glow/aeb14f73-38b9-4d2c-93b4-0ab021274dc4-ios.mov`), and `mascotClip.android.ts`, and pre-warmed `'reading'`, `'celebrates'`, `'encourages'`, `'error'`, and `'quietly-writes-looks'` on module load.
- Extracted frame-0 transparent poster PNGs (`reading-poster.png`, `celebrates-poster.png`, `encourages-poster.png`, `error-poster.png` in `student-app/assets/mascot/`) and wired them into `student-app/components/AnimatedMascot.tsx` so Skeemy renders at 0ms while `AVPlayer` prepares frame 0.
- Updated `student-app/app/(drawer)/(tabs)/history/index.tsx` to use `<AnimatedMascot size={236} animation="reading" />` instead of streaming a remote `https://assets.masko.ai/.../reading-1dce7dad.mov` URL.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Redesign Saved Offline Quiz completion screen with open stage, bento stats, and dual 3D capsule dock

- Redesigned the `if (isFinished)` completion view in `student-app/app/(drawer)/(tabs)/history/saved/quiz/[id].tsx`:
  - Broke the mascot and score out of the cramped floating card into a clean open hero stage (`224×224`, no background circles, tier pill, or topic chip clutter) with `ZoomIn.springify()` entrance and `stopAfterMs={4800}` on the `error` clip (also applied in `QuizCelebration.tsx` and `GlobalErrorModal.tsx`) so Skeemy animates into his red sad form and stays there without looping back to the unlit state.
  - Added staggered `FadeInDown.springify()` choreography for the oversized `66px` tabular score and encouraging remark copy (with the secondary headline removed).
  - Added a 3-column tactile bento breakdown strip (`Correct` with `ValidationIcon`, `Missed` with `CancelIcon`, and `Total` with `EducationDegreeIcon`).
  - Replaced the stacked inline buttons with a floating bottom dual 3D tactile capsule dock (`Retake` white 3D capsule with `RecycleIcon` + `Done` gold 3D capsule with cobalt check badge).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Add looping Skeemy writing loader for quiz generation and "Encourages" mascot for mid-tier scores

- Replaced the grey loading skeleton in `student-app/app/(drawer)/generate.tsx` with a centered looping `<AnimatedMascot size={240} animation="quietly-writes-looks" />` (without `stopAfterMs` so `MaskoView` loops continuously until generation completes) paired with the live `loadingStage` caption.
- Downloaded and bundled `student-app/assets/mascot/encourages-ios.mov` and `encourages-android.mp4`, registered `'encourages'` in `mascotClipUrls.ts`, `mascotClip.ios.ts`, and `mascotClip.android.ts`, and wired it into `QuizCelebration.tsx` and `history/saved/quiz/[id].tsx` for `50% – 69%` scores (`≥ 70%`: `celebrates`, `50–69%`: `encourages`, `< 50%`: `error`).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Streamline MCQCard with animated green/red option badges and appearing 3D Next capsule

- Rebuilt `student-app/components/quiz/MCQCard.tsx` and `student-app/app/(drawer)/(tabs)/history/saved/quiz/[id].tsx`:
  - Removed the topic header above the card, the `Question N` / `Easy` header inside `MCQCard`, the `× INCORRECT` / `✓ CORRECT` status badge, the black `Flip for Explanation` 3D button, and the redundant `Check Answer` step.
  - Added Reanimated option grading animations (`ZoomIn.springify()` on the green check / red wrong badge, scale bounce on correct selection, and horizontal shake on wrong selection) with inline explanation reveal (`FadeInDown`).
  - Replaced the permanently visible bottom bar with our centered appearing 3D gold/cobalt capsule (`Next` / `Finish`) that stays hidden until an option is selected and springs into view on answer.
  - Shrunk the top progress bar in `student-app/app/(drawer)/(tabs)/history/saved/quiz/[id].tsx` to a centered `112×5px` pill track (`borderRadius: 2.5`) between the Back button and the `N / M` counter pill.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Redesign Saved Offline Quiz screen and hide bottom tab bar on nested history routes

- Updated `student-app/app/(drawer)/(tabs)/_layout.tsx` to hide the floating bottom tab bar on nested `/history/*` detail routes (including offline quiz playback).
- Redesigned `student-app/app/(drawer)/(tabs)/history/saved/quiz/[id].tsx` using `DASHBOARD_THEME`:
  - Replaced the broken stacked header with a circular white Back button, cobalt progress bar, and tabular-nums `N / M` counter pill.
  - Removed the duplicate raw-LaTeX question text above `MCQCard`, keeping only the properly formatted math card.
  - Replaced the legacy `#007AFF` bottom button with our floating 3D gold/cobalt capsule (`Check Answer` → `Next` → `Finish`) and upgraded the completion screen with live score calculation and the matching Skeemy mascot (`celebrates` / `success` / `error`) + `Done` / `Retake Quiz` actions.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Replace Lucide delete icons with Skeeme 3D matte CancelIcon in Notes and Summary

- Replaced `Trash2` (`lucide-react-native`) with our bundled 3D matte `Cancel-2--Streamline-Stickies.svg` (`CancelIcon`) on note cards in `student-app/app/(drawer)/notes/index.tsx` and saved summary rows in `student-app/app/(drawer)/summary.tsx`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Move Notes "New" button to bottom-right floating 3D pill and hide in empty state

- Removed the top-right `+ New` button from the header in `student-app/app/(drawer)/notes/index.tsx` and added a bottom-right floating 3D gold/cobalt capsule (`PenIcon` + `New`) that only renders when `notes.length > 0` (hidden in the empty state).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Fix clipped text inside Notes search bar

- Updated `searchBar` (`height: 48`, pill radius) and `searchInput` (`lineHeight: 20`, `paddingTop: 0`, `paddingBottom: 0`, `marginTop: -3`) in `student-app/app/(drawer)/notes/index.tsx` to compensate for `Allo-Medium`'s tall ascender metric on iOS `UITextField` and center text cleanly alongside the search icon.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Morph Note Editor Save capsule into a circular Check button before dismissing

- Separated all Reanimated `useAnimatedStyle` wrappers (`capsuleWidthStyle`, `checkBadgeMorphStyle`) from static `StyleSheet` views (`capsuleBase`, `capsuleFace`, `checkBadge`) in `student-app/app/(drawer)/notes/[id].tsx` so the gold/cobalt pill and centered checkmark badge render cleanly during the Save → Check morph animation.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Upgrade Note Editor bottom controls to iOS 26 floating Liquid Glass pills

- Removed the bottom bar background and hairline border in `student-app/app/(drawer)/notes/[id].tsx`, positioning the `Image`, `Doc`, and appearing 3D `Save` capsule as transparent-backdrop floating pills using native `<Glass>` (`glassEffectStyle="regular"`, `interactive`) to match iOS 26 floating navbars.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Remove redundant Library button from Note Editor top bar

- Removed the `Library` pill button (along with its handler, import, and styles) from `student-app/app/(drawer)/notes/[id].tsx`, since the back button already returns directly to the Notes list.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Remove floating Summarize/Flashcards/Quiz chips from Note Editor canvas

- Removed the `Summarize`, `Flashcards`, and `Quiz Me` buttons from the middle of the writing canvas in `student-app/app/(drawer)/notes/[id].tsx` and expanded `bodyInput` `minHeight` to `360` for an uninterrupted writing surface.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Add Skeemy mascot illustration to Notes empty state

- Downloaded and bundled `student-app/assets/mascot/skeemy-notes-empty.png` (`skeemy-holds-a-small-ca9e22f4.png`) and wired it into the empty state of `student-app/app/(drawer)/notes/index.tsx` (200×200 `contain`).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Build Notes workspace (Notes List + Mixed-Media Note Editor with Free/Pro limits)

- Added local-first notes service in `student-app/lib/notesService.ts` (`appStorage` + `expo-file-system/legacy` attachment persistence, 500-word Free limit, 1-doc Free limit, 5-minute autosave interval, and document text extraction).
- Added optional `extracted_text` field to `FileExtractResponse` in `skeeme-go/internal/handlers/file_extract.go` when `include_text=true` is passed.
- Created Notes List screen (`student-app/app/(drawer)/notes/index.tsx`) with search, 2-column bento grid, empty state, and `+ New` action, and wired `New notes` in `student-app/components/dashboard/CreateBottomSheet.tsx` to `/(drawer)/notes`.
- Created Note Editor screen (`student-app/app/(drawer)/notes/[id].tsx`) with a `Library` button back to the notes list, live word counter (`N / 500` on Free, unlimited on Pro), Pro-locked image attachments, 1-doc Free limit with an `"Extract into this note?"` prompt that routes to `/paywall` if combined text exceeds 500 words, 5-minute autosave, an appearing 3D gold/cobalt `Save` capsule, PDF Share export, and 1-tap `Summarize` / `Flashcards` / `Quiz Me` actions.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json`, `cd skeeme-go && go test ./internal/handlers -run TestFileExtract`, and `git diff --check` verified.

### 2026-11-21 — Remove "Upload material" from CreateBottomSheet menu

- Removed the `Upload material` action and its unused `CloudDataTransferIcon` import from `student-app/components/dashboard/CreateBottomSheet.tsx`, leaving `New notes`, `Generate summary`, `Create flashcards`, and `Create quiz`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Remove subtitle line from Home Resume strip

- Removed the `resumeSubtitle` line (`Notes · 7 key points`) and its unused style from `student-app/components/dashboard/DailyBrightnessSection.tsx` so the Home Resume strip displays only the icon, title, and action pill.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Add and bundle Skeemy "Celebrates" mascot for quiz & flashcard completion

- Downloaded and locally bundled the official Masko `celebrates` clip (`student-app/assets/mascot/celebrates-ios.mov`, `celebrates-android.mp4`) and registered `'celebrates'` in `student-app/components/mascotClipUrls.ts`, `mascotClip.ios.ts`, and `mascotClip.android.ts`.
- Wired `animation="celebrates"` into `student-app/components/quiz/QuizCelebration.tsx` when `score >= 70` (keeping `'success'` for 50–69% and `'error'` for <50%), and replaced the legacy Award icon circle in `student-app/components/flashcards/FlashcardDeckSummary.tsx` with `<AnimatedMascot size={196} animation="celebrates" />`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Wire Skeemy error and success mascot clips across error modals, generations, and quiz results

- Registered and locally bundled the official Masko `error` (`student-app/assets/mascot/error-ios.mov`, `error-android.mp4`) and `success` (reusing bundled `profile-ready-ios.mov`, `profile-ready-android.mp4`) animations across `student-app/components/mascotClipUrls.ts`, `mascotClip.ios.ts`, and `mascotClip.android.ts` so both play offline with zero network dependency.
- Defaulted `errorAnimation = 'error'` and `animation="success"` in `student-app/components/dashboard/FloatingSaveCapsule.tsx` (preloading both clips), so failed summary/flashcard generations and settings saves automatically show the Skeemy error mascot.
- Redesigned `student-app/components/GlobalErrorModal.tsx` (used for server errors and failed quiz generations) to display `<AnimatedMascot animation="error" />` with `DASHBOARD_THEME` styling and a 3D duo-tone gold/cobalt tactile capsule CTA.
- Added `<AnimatedMascot animation={score >= 50 ? 'success' : 'error'} />` to `student-app/components/quiz/QuizCelebration.tsx` so passing and failing quizzes reflect the matching Skeemy clip.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-21 — Remove placeholder text from card-front topic inputs

- Removed the `placeholder` and `placeholderTextColor` props from the centered hero `TextInput` across `student-app/components/quiz/QuizSetupView.tsx`, `student-app/components/flashcards/FlashcardEditor.tsx`, and `student-app/app/(drawer)/summary.tsx` so only the clean blinking cursor appears on open.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Standardize Create Flashcards, Quiz, and Summary CTA labels to "Let's Go"

- Updated the floating 3D capsule button label to `"Let's Go"` across `student-app/components/flashcards/FlashcardEditor.tsx`, `student-app/components/quiz/QuizSetupView.tsx`, and `student-app/app/(drawer)/summary.tsx`.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Refine Summary Result header, add PDF Share export, and upgrade buttons to 3D tactile capsules

- Updated `student-app/app/(drawer)/summary.tsx`:
  - Removed the subject chip (`Engineering · Mechatronics`) and metadata subtitle (`7 key points · 4 formulas`) from the summary hero header, leaving only the clean unwrapped title.
  - Replaced the top-right `New` pill with a `Share` PDF export button backed by `expo-print` (`Print.printToFileAsync`) and `expo-sharing` (`Sharing.shareAsync`), generating a styled HTML-to-PDF study sheet of the summary (Big Idea, Key Takeaways, Core Formula, Important Formulas, and Mind Map).
  - Redesigned the bottom `Quiz Me` (gold `#FFD500` face on `#0755B5` 3D base) and `Flashcards` (white face on `#0755B5` 3D base) buttons to match the 3D duo-tone tactile press-down capsule style used in Daily Goals, Flashcards, and Quiz.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Redesign Summary Result page with editorial hierarchy and interactive takeaways

- Redesigned the active summary reader view in `student-app/app/(drawer)/summary.tsx` using the Skeeme design formula and Appllama native/anti-slop principles:
  - Moved the truncated nav-bar title into a full-width unwrapped `Allo-Black` 27px editorial hero header paired with a warm-gold subject chip and tabular-nums summary metadata (`N key points · M formulas`), leaving a clean minimal top bar (Back + `New` pill).
  - Broke the single wall-of-text card into modular study cards: a **Big Idea** card with a gold accent bar, an interactive **Key Takeaways** checklist with numbered badges (`01`, `02`, ...) that check off into warm-gold check circles with live `checked / total` progress tracking, a dedicated **Core Formula** spotlight card with variable chips, and a horizontal **Important Formulas** carousel with bare 3D matte `GraphBarIcon`.
  - Upgraded the **Mind Map** tab from flat boxes into a connected vertical concept tree with numbered gold nodes and a vertical spine.
  - Enhanced the bottom dual follow-up dock (`Quiz Me` + `Flashcards`) with bare 20×20 3D matte icons (`EducationDegreeIcon`, `DrawerInboxIcon`) and Reanimated press-in feedback.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Redesign Generate Summary to match card-first Flashcards & Quiz pattern

- Updated `student-app/app/(drawer)/summary.tsx` creator view to match `FlashcardEditor` and `QuizSetupView`:
  - Removed the `"Generate summary"` header title (leaving only the circular back button), `"SOURCE"` label, and popular topic chips.
  - Moved the `Topic` / `Upload` segmented switcher above a physical 3D fanned card stack whose front card IS the borderless centered `Allo-Black` `TextInput` (`"What are we summarizing?"`, autofocus on open, tap-anywhere focus).
  - Replaced the permanently docked `"Generate Summary"` button with [`FloatingSaveCapsule`](file:///Users/gcg/skeeme/student-app/components/dashboard/FloatingSaveCapsule.tsx) (`Light up summary`), springing up only when a topic or file is ready and showing the Skeemy lighting-up overlay before opening the generated summary.
  - Fixed the `SAVED SUMMARIES` row layout by wrapping the horizontal `savedRow` in an inner `<View>` inside `<Pressable>` so the icon, title/subtitle, and delete action render cleanly on one horizontal row.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Redesign Create Quiz page to match Create Flashcards card-first architecture

- Created `student-app/components/quiz/QuizSetupView.tsx` and wired it into `student-app/app/(drawer)/generate.tsx` to match the Create Flashcards design:
  - Moved the `Topic` / `Upload` segmented switcher above a physical 3D fanned card stack whose front card IS the borderless centered `Allo-Black` `TextInput` (`"What are we testing?"`, autofocus on open, tap-anywhere focus), removing section headers, suggested chips, and clutter subtexts.
  - Replaced the question-count stepper with the Reanimated horizontal snap carousel showing `[5, 10, 15, 20, 30]` with centered `"questions"` labels and warm-gold padlock badges over Pro-locked stops (`15`, `20`, `30`) that route to `/paywall`.
  - Kept the 3-column difficulty tiles (`Easy`, `Medium`, `Hard`) and streamlined the Timed Quiz toggle into a compact card with inline minute pills (`5m`–`60m`) when enabled.
  - Replaced the permanently docked bottom CTA with the appearing 3D gold/cobalt floating capsule (`Light up · N questions`) that springs up when ready.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Fix paywall redirecting to Home before presenting

- Fixed the root segment guard in `student-app/app/_layout.tsx` which redirected any non-`(drawer)`/`(tabs)` segment (including `paywall` and `billing`) back to `/(drawer)/(tabs)` before Superwall could present, causing every paywall trigger to jump to the homepage first.
- Allowed `paywall` and `billing` in the workspace route guard (and `paywall` during incomplete onboarding), and configured `paywall` with `presentation: 'transparentModal'` and a transparent container in `student-app/app/paywall.tsx` so the current screen remains blurred underneath and closing the paywall returns you to the exact screen you came from.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Add Pro-locked 15, 20, and 30 card stops with padlock badges to Flashcard carousel

- Updated `student-app/components/flashcards/FlashcardEditor.tsx`:
  - Always displays `[5, 10, 15, 20, 30]` in the horizontal card-count snap carousel; stops above `maxCount` (`15`, `20`, `30` on the free plan) display a warm-gold padlock badge over the number and route to `/paywall` when tapped or snapped onto (snapping back to the highest unlocked count on scroll).
  - Centered the `"cards"` label directly under each number by wrapping `wheelUnit` in a fixed-width Flexbox centered `wheelUnitWrap` and removing `width: '100%'` from the `<Text>` nodes.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed with 0 errors.

### 2026-11-20 — Make Create Flashcards topic input the physical flashcard front

- Updated `student-app/components/flashcards/FlashcardEditor.tsx`:
  - Moved the `Topic` / `Upload` segmented switcher above the deck stack so the hero card itself is a pure, physical flashcard front (`minHeight: 224`, `borderRadius: 28`, continuous corners) with full-height fanned back cards (`±3°` rotation, soft gold tint on the far card) that react to the card count.
  - Replaced the inner input box with a borderless, centered `Allo-Black` 28px `TextInput` written directly on the flashcard face (auto-scaling to 22px for longer topics), with tap-anywhere focus and smooth autofocus on open.
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` and `git diff --check` passed cleanly.

### 2026-11-20 — Redesign Create Flashcards as interactive 3D Spark Deck Builder with FloatingSaveCapsule

- Rebuilt `student-app/app/(drawer)/flashcards/create.tsx` and `student-app/components/flashcards/FlashcardEditor.tsx` with a minimal, tactile 3-stage layout:
  - Added a physical 3-layer fanned **3D Flashcard Stack** that springs deeper as card count grows and houses only the `Topic` / `Upload` segmented switcher and direct card-face topic editor or document upload slot (all extra header labels, suggested chips, and status footers removed).
  - Added a clean horizontal Reanimated **Card Count Snap Wheel** (`5`–`30` cards) with UI-thread scale/opacity interpolation and selection haptics, without section headers or subtext.
  - Replaced the focus list with a single-select 2×2 tactile **Bento Grid** (`Key concepts`, `Formulas`, `Exam traps`, `Q&A drills`) with bare 3D matte icons, warm gold active check badges, and zero subtext or section headers.
  - Wired [`FloatingSaveCapsule`](file:///Users/gcg/skeeme/student-app/components/dashboard/FloatingSaveCapsule.tsx) so the 3D gold/cobalt capsule (`Light up · N cards`) springs into view only when a topic or extracted document is ready, then slides up the full-screen faint Skeemy lighting-up overlay before routing into the generated deck.
- Validation: `git diff --check` and `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors.

### 2026-11-20 — Redesign Generate Summary, Create Flashcards, and Create Quiz screens

- Redesigned `student-app/app/(drawer)/summary.tsx`, `student-app/app/(drawer)/flashcards/create.tsx`, `student-app/components/flashcards/FlashcardEditor.tsx`, and the quiz setup flow in `student-app/app/(drawer)/generate.tsx` to align with the Skeeme `DASHBOARD_THEME` design system and Appllama anti-slop rules:
  - Locked primary accent to `#0755B5`, warm gold selected radio indicators (`#FFE28A` / `#FFC21C`), deep ink `#101B54`, alabaster surface `#F7F9FC`, `Allo-Bold` / `Allo-Medium` typography, tabular numerals on all counts/timers, and `borderCurve: 'continuous'` across all cards, controls, and pills.
  - Standardized all three pages on the circular white back-button header, bare 3D matte Streamline Stickies SVGs (no blue boxes/borders behind icons), consistent `Topic` / `Upload` segmented source controls, uppercase section headers, and bottom-docked tactile cobalt pill CTAs (replacing legacy `#007AFF` `AnimatedButton`s).
  - Replaced the custom hand-rolled Quiz Timer toggle in `generate.tsx` with the native React Native `Switch`, and upgraded Difficulty selection to 3-column tactile tiles matching Settings.
- Validation: `git diff --check` passed cleanly; `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` verified after edits.

### 2026-11-20 — Refine Profile screen: remove streak counter and remove log out action

- Updated `student-app/app/(drawer)/(tabs)/profile.tsx` to streamline the glow rhythm section into a clean 2-column strip showing only "Best glow" and "This week", removing the current streak counter as requested.
- Removed the bottom "Log out" button, confirmation alert, and auth store subscription from `profile.tsx`. User sign out remains accessible in the Settings screen (`student-app/app/(drawer)/settings.tsx`).
- Validation: `./student-app/node_modules/.bin/tsc --noEmit --project student-app/tsconfig.json` passed with 0 errors; `git diff --check` passed cleanly.

### 2026-11-08 — Diagnose Superwall configuration error in iOS dev client

- The user reported the homepage upgrade button failing with
  `Trying to present paywall without the Superwall config.` after restarting
  Metro with `--dev-client --clear`. The simulator logs show the Expo Superwall
  native module loading; the local iOS public key matches Superwall app `47457`.
- A temporary key-free diagnostic showed the JS store as configured while the
  native SDK reported `PENDING`; the instrumentation and temporary development
  config-manager debug logging were removed after the user confirmed both
  paywalls started working following a full app relaunch.
- Root cause was not confirmed. No provider, API-key, placement, or campaign
  changes were made to address this runtime issue.

### 2026-11-08 — Replace student credits with daily plan quotas

- Implemented Free/Pro daily quotas in Go for scan, tutor chat, quizzes,
  flashcards, and summaries; added atomic usage reservations and migration
  `skeeme-go/migrations/002_daily_ai_usage.sql`, plus 30-day request-record
  cleanup.
- Aligned the Node AI service authorization, completion, release, feature caps,
  and quota-error responses with the Go API; removed student-facing credit
  screens, rewards, referral-credit promises, and credit endpoints. Preserved
  legacy database/admin credit compatibility. Added plan-limit UI and updated
  Home upgrade copy.
- Validation: `cd skeeme-go && go test ./...`; `cd student-app && ./node_modules/.bin/tsc --noEmit`;
  `cd ai-service && ./node_modules/.bin/tsc --noEmit` all passed.
- Remaining: apply the migration and deploy the backend/service; update and
  verify the live Superwall paywall copy. No production deployment was performed.

### 2026-11-08 — Create project handoff documentation

- Added this cross-repository architecture/history guide and root `AGENTS.md`
  instructions to keep it updated after future engineering tasks.
- Linked the guide from the root `README.md`.
- Checked project READMEs, product/design docs, app/backend configuration, relevant
  source, and seven saved session checkpoints. No application code was changed.
- Verified the documented Expo Podfile modular-header settings resolve correctly
  in Expo config during prior build troubleshooting; this documentation-only task
  did not rerun builds or tests.
