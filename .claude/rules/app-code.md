---
paths:
  - "src/**/*.{ts,tsx}"
---

# App code rules

Structure
- Routes in `src/app/` only compose screens from `src/features/<feature>/`. Business logic doesn't live in route files.
- Shared pieces: `src/components/` (UI), `src/lib/` (supabase client, env, dates, errors), `src/theme/` (tokens, themes, ThemeProvider).
- Imports through the `@/` alias.

TypeScript
- Strict mode; no `any` (use `unknown` and narrow); no non-null assertions on data from the network.
- Database types come from `src/types/database.types.ts`; don't hand-write row types.
- Validate anything external (env, RPC results you depend on, WebView messages, deep link params) with zod.

Data
- Server state through TanStack Query hooks in `src/features/<feature>/api/`. Mutations invalidate the queries they affect.
- Map Supabase errors to friendly messages in `src/lib/errors.ts` using the codes in SPEC §6.
- Never decide access in the client; show what the server returns, and handle "not allowed" gracefully.

Dates
- Use `src/lib/dates.ts` for today/yesterday/tomorrow and formatting. No direct `new Date()` or `Date.now()` in features (inject a clock in tests).

UI
- Colours, spacing, radii and type sizes come from theme tokens. No hex values in components.
- Every pressable element has a `testID` (kebab-case, e.g. `home-card-today`) and an `accessibilityLabel`. Touch targets at least 44×44.
- Every screen has loading, empty, error and offline states.
- Text supports dynamic type; test layouts at the largest size.

Design process (human's request, 2026-11-28)
- Before designing or building a screen or component, load the `frontend-design` skill (`frontend-design:frontend-design`) and the UI UX Pro Max skill (`ui-ux-pro-max:ui-ux-pro-max`). Use them for layout, hierarchy, spacing, states, interaction and UX review.
- They lean towards the web (Tailwind, shadcn, CSS). Take the design thinking, not the stack: build with React Native, StyleSheet and `src/theme/` tokens. Never add Tailwind, NativeWind or a UI kit without asking.
- Brand rules win over any skill suggestion: SPEC §8 colours and roles, Lexend, WCAG contrast (`themes.test.ts`), and orange is never text on light backgrounds.

Motion (SPEC §8 Motion)
- Fluid and subtle where it helps people follow a change; don't overdo it. Load the `expo:expo-animation` skill before writing animation code.
- Use `react-native-reanimated` 4 and `react-native-gesture-handler` (already installed). Run animations on the UI thread, never with `setState` per frame. Prefer layout animations (`entering`/`exiting`, `LinearTransition`) for lists and appearing content, and springs for gesture-driven motion.
- About 150–300 ms for feedback and transitions. No animation may block input, delay data, or loop decoratively. Never animate the reader's WebView content.
- Respect Reduce Motion: Reanimated's `ReduceMotion.System` / `useReducedMotion()`; fall back to an instant change or a short fade.
- Haptics (e.g. the streak in 2.6) need `expo-haptics`, a native module: ask the human before adding it. Keep haptics rare and meaningful.
- Proof: Maestro screenshots show end states only. Motion feel goes on the device checklist ("smooth at 60 fps, nothing janky, OK with Reduce Motion on").

Tests
- Component tests with React Native Testing Library, querying by role, label or text (testID only when nothing else fits).
- Mock native modules at the boundary (expo-notifications, SecureStore), never the logic under test.
