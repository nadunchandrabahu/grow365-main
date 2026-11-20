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

Tests
- Component tests with React Native Testing Library, querying by role, label or text (testID only when nothing else fits).
- Mock native modules at the boundary (expo-notifications, SecureStore), never the logic under test.
