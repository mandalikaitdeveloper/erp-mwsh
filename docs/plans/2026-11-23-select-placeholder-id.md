# Plan: Indonesian default placeholder for SelectForm and SelectFilter

Date: 2026-11-23 · Branch: `bugfix/po-list-infinite-autoload` (third plan mini on this branch) · Tier: Fast · Job: bugfix
Modules: -

## Brief

- Goal: the shared select controls show the English default "Select an option" (seen on "Mata Uang PO" in the
  production screenshot of 2026-11-23 and on the branch build).
- Expected result: a select without its own placeholder shows "Pilih opsi". UI text is Indonesian (`AGENTS.md`).
- Non-goals: rewording selects that pass their own placeholder; the wording rules in `ux-writing.md`.

## Design

- Cause: `placeholder = "Select an option"` defaults in `apps/web/src/components/ui/form/select.tsx:49` (SelectForm)
  and `:221` (SelectFilter).
- Fix: change both defaults to "Pilih opsi" (user decision 2026-11-23: change the shared default, option 1; the text
  follows the "Pilih <objek>" pattern of existing placeholders).
- Affected callers without an own placeholder (9 files): forecast finalize and run dialogs (2 each), issuance import
  preview tables (FG, RM), PO currency select, term document upload dialog, amend charges.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | component | `apps/web/src/components/ui/form/select.tsx`, a UI test under `apps/web/src/test/components/` | `frontend-ui` | `bun run --cwd apps/web test:ui -- select` fails first (default placeholder is "Select an option"); then the `apps/web` gate and `test:ui`. Hand-off: code review | – |

## Execution Context

- Plan approved: user, 2026-11-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 (user, 2026-11-23)
- Code reviewer: codex:gpt-6-luna medium (user, 2026-11-23, same branch)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=solo

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5.5 | `1c3e7d950` → `121cd537a` | `bun run --cwd apps/web test:ui -- select-placeholder` (RED), `test:ui -- select` (GREEN) | 0 | RED "2 failed \| 1 passed" (`expected 'Select an option' to contain 'Pilih opsi'`, SelectForm and SelectFilter); GREEN "Tests 6 passed (6)"; test `apps/web/src/test/components/form/select-placeholder.test.tsx`; no existing test asserted "Select an option"; skill `frontend-ui`; no lesson |

## Record

Fast verify (2026-11-23, HEAD `121cd537a`):

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: `check:conventions` "0 error, 2 warn"; `check:arch` "Tests 10 passed (10)"; `tsc` no error; `test:logic` "Test Files 415 passed (415)", "Tests 3642 passed (3642)".
- `bun run --cwd apps/web test:ui`: "Test Files 274 passed (274)", "Tests 2612 passed (2612)".
- `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`: `security-quality: PASS (40 changed files, 2 security scope(s))`.

QA report: n/a — Fast wording change

Lessons: none — a one-step wording change (see the branch close-out in the other two plans)
