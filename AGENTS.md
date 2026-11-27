# Repository Agent Instructions

- Before repository changes, inspect the relevant code and current `git status`;
  preserve unrelated user changes.
- After completing each engineering task, update [`CORE.md`](./CORE.md): refresh
  current state and open follow-ups, then add a concise dated entry under Recent
  engineering history. Record only validation actually performed.
- Never record credentials, tokens, private keys, or full environment values in
  `CORE.md`, `AGENTS.md`, or other documentation.
- Verify current source and live service state when historical notes may be stale.
- **UI & Design Criteria (Always Enforce):**
  - **Minimal component density & zero subtexts:** Avoid overcrowding screens with extra cards, badges, overlines, helper hints, or explanatory subtexts. Keep cards, tiles, paywalls, and result screens crisp with only primary labels/values and no subtext clutter.
  - **Floating pill scroll blur:** Bottom floating actions must use a centered, borderless `<Glass>` pill whose blur strengthens on scroll (`glassEffectStyle="clear"` → `"regular"` / scroll-aware fallback), with **no** full-width blur rectangle or solid bar behind the controls.
  - **Never display app version numbers in the UI:** Do not show version labels (e.g. `Skeeme v1.2.5`) on Settings, force-update, or any user-facing screen.
