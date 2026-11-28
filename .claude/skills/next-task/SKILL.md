---
name: next-task
description: Take the next unfinished Grow365 task from docs/PLAN.md through plan, build, proof and evidence logging, then stop. Use when the user asks to continue the build, start the next task, or work on a named task ID.
---

# Next task

Run this loop for exactly one task (the one the user named, or the first unticked task whose earlier tasks are done).

1. **Orient**
   - Read the newest entry in `docs/PROGRESS.md` and the task in `docs/PLAN.md`.
   - If an earlier task is `AWAITING DEVICE CHECK` or `BLOCKED`, tell the user and ask whether to continue anyway.
   - Open the parts of `docs/SPEC.md` the task cites (rules R1–R12, section numbers).
2. **Restate** the acceptance criteria and the required proof in a few lines. If the task is tagged `[plan-first]`, add a short plan (files, migrations, tests) and wait for approval.
3. **Check what the human must do first** (accounts, keys, devices). If something blocks the task, say exactly what's needed and stop.
4. **Tests first**: write or extend the tests that prove the acceptance criteria and run them to see them fail for the right reason.
5. **Build** in small steps. Install packages only with `npx expo install`. After a migration, run `npm run gen:types`.
   - UI work: before designing, load the `frontend-design` and `ui-ux-pro-max` skills; before animating, load `expo:expo-animation`. Follow the design process and motion rules in `.claude/rules/app-code.md` (brand tokens win; subtle motion; Reduce Motion respected).
6. **Prove it** with everything listed under the task's Proof, plus the minimums in `CLAUDE.md`:
   - `npm run verify:fast` (and `npm run verify` when the database or functions changed).
   - UI: run the Maestro flow, then open each screenshot in `artifacts/screens/` and check it (right screen, real content, no errors, light and dark).
   - Run only the feature's tagged flows plus `npm run e2e:smoke`. Run the full `npm run e2e` only when the task changes shared subflows, auth or session code, route guards or app-wide navigation (CLAUDE.md).
   - If a real phone is needed, write a numbered device checklist for the human.
7. **Log** a new entry at the top of `docs/PROGRESS.md` using the template: changes, commands with pass/fail counts, screenshots checked, device checklist, anything not verified.
8. **Close**:
   - All proof passed and no device check pending → tick the task in `docs/PLAN.md`, commit locally (`feat(<scope>): <task id> <summary>`).
   - Device check pending → status `AWAITING DEVICE CHECK`; don't tick yet.
   - Anything failing or unverifiable → status `BLOCKED: <reason>`; don't tick.
9. **Report** to the user in plain language: what was built, what was proven, what they need to check on their phones, and the next task. Then stop.
