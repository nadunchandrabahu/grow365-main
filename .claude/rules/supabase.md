---
paths:
  - "supabase/**"
---

# Supabase rules

Migrations
- Every schema change is a new file from `npx supabase migration new <name>`. Never edit a migration that has run anywhere (local reset doesn't count, a cloud project does).
- After each migration: `npx supabase db reset`, `npm run test:db`, `npm run gen:types`, and commit the regenerated types.
- Use `extensions.` for extension functions (`extensions.crypt`, `extensions.gen_salt`), `gen_random_uuid()` for ids, `timestamptz` for times, `text` with `check` constraints for lengths.

Security
- `alter table … enable row level security` in the same migration that creates the table, with explicit policies per operation and role (`to authenticated`). No `using (true)` on anything user-specific.
- Wrap `auth.uid()` as `(select auth.uid())` in policies (it's evaluated once per statement, not per row).
- SECURITY DEFINER functions: `private` schema only, `set search_path = ''`, schema-qualified names, `revoke execute … from public, anon`, then grant only what's needed. They must check the caller (`p_user`) themselves.
- Time logic takes `p_now timestamptz` (and `p_user uuid`) so tests can pin the clock. Public wrappers pass `now()` and `(select auth.uid())`.
- Raise errors with a code as the message (`raise exception 'WRONG_PASSWORD'`) from the list in SPEC §6; add new codes there first.
- Never store secrets in tables (including `app_config`).

Tests (pgTAP, `supabase/tests/*.test.sql`)
- One file per area (`access.test.sql`, `streak.test.sql`, `groups.test.sql`…), wrapped in `begin; … rollback;`.
- Use the vendored Basejump helpers: `tests.create_supabase_user`, `tests.authenticate_as`, `tests.clear_authentication`, `tests.rls_enabled`.
- For every policy, test the allowed case and at least one denied case (other user, anon, non-member). Assert row counts with `results_eq` or `is(count…)`: RLS hides rows silently, so "no error" proves nothing.
- Implement the matrices in SPEC §10 row by row and name each test after its row.

Edge Functions (`supabase/functions/<name>/index.ts`)
- Validate input with zod; return JSON `{ error: { code, message } }` with correct HTTP status codes.
- Use the secret key only from the function environment; never log it, request bodies with personal data, or tokens.
- Functions called by Apps Script or database webhooks set `verify_jwt = false` in `supabase/config.toml` and check their own HMAC or shared-secret header with a constant-time comparison.
- Keep pure logic (parsing, validation, recipient selection) in separate modules with Deno tests next to them (`*_test.ts`).
