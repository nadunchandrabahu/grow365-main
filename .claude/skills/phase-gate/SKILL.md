---
name: phase-gate
description: Close a Grow365 phase. Runs the full checks, gets an independent verdict from the verifier subagent, and collects the human's device sign-off before the phase is marked complete. Use when every task in the current phase is ticked or the user asks to close a phase.
---

# Phase gate

1. List the phase's tasks from `docs/PLAN.md` with their status from `docs/PROGRESS.md`. If any task isn't DONE, stop and say which.
2. Run the full checks and record the results:
   - `npm run verify` (needs the local Supabase stack; start it with `npx supabase start` if Docker is running)
   - `npm run e2e` with the Android emulator attached
   - `npm run doctor`
3. Ask the `verifier` subagent to check the whole phase: "Verify Phase {n}: tasks {ids}. Re-run the checks, audit the evidence in docs/PROGRESS.md, and report PASS or FAIL in your report format."
4. If the verdict is FAIL, list the problems, fix them as normal tasks (each with its own evidence entry), and run the gate again. Don't argue a FAIL away.
5. Write a combined device checklist covering the phase's user-facing features on both phones, and ask the human to run it. Include anything the phase gate in `docs/PLAN.md` adds (for example the content-team trial in Phase 2).
6. When the verifier says PASS and the human confirms the device checklist, add a "Phase {n} complete" entry to `docs/PROGRESS.md` with the verifier's verdict, the check results and the device sign-off, and note any open questions from `docs/SPEC.md` §12 the next phase needs answered.
7. Tell the user the phase is complete and what the next phase starts with.
