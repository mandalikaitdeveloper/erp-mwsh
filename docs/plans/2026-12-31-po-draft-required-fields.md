# Plan: PO draft form leads the buyer to each unfilled field

Date: 2026-12-31 · Branch: `bugfix/po-draft-required-fields` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase/draft-po-management](../modules/purchase/draft-po-management/README.md)

## Brief

- Goal: a refused "Simpan Draf" gives no feedback, and the requirement alert keeps rows that the buyer already filled.
- Expected result (user, 2026-12-31): a filled requirement leaves the alert at once. An alert action goes to its field. A refused save shows the message and focuses the first wrong field.
- Non-goals: the save rules stay, so a term still needs a due date. No API, contract, permission, or migration change. "Lengkapi Draf" on the read-only detail stays.

## Design

- Symptom 1: a term of 100% without a date blocks the save. No request, no message, no toast, no focus on the date.
- Cause 1: `po-payment-terms-editor.tsx` passes no `error` to the date and shows none for the percent. `DatePickerForm` gives react-hook-form no ref, so it cannot focus the date. The first focus call also hits a disabled `fieldset` (`po-editor.tsx`, `pending`).
- Sibling: `po-charges-editor.tsx` hides the errors of the charge label and value ("Label biaya wajib diisi").
- Fix 1: show each message at its field (DS-O04). Reuse `useFocusFirstError` of QC: move it to `apps/web/src/hooks/`, because Purchase is its second user. Focus after a client refusal and after a server field error. An error without a visible field goes to the error toast.
- Symptom 2: the alert reads `blockers` of the last save only (`po-editor.tsx`, `setBlockers`).
- Fix 2: a pure function hides a server blocker when the form values meet it: ETA, terms (each percent and date filled, total 100%), quantity and price, WO note, and rate. Other causes wait for the server. An emptied field brings its row back. The server gate still decides at submit.
- Effect: when no blocker is left, "Ajukan Persetujuan" becomes active before a save. It already saves first, then submits (`ui.md` → PO draft form).
- Symptom 3: "Atur termin pembayaran" always focuses the percent of term 1 (`po-field-focus.ts:22`), also when only a date is empty. Fix 3: focus the first empty percent or date, else the percent of term 1. "Isi ETA" already focuses its field in the test.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | form | `apps/web/src/hooks/use-focus-first-error.ts` (moved from `features/qc/use.focus-first-error.ts`, with the QC import lines), `apps/web/src/features/purchase/po/components/form/{po-editor,po-payment-terms-editor,po-charges-editor}.tsx`, `apps/web/src/test/purchase/po/components/po-editor.required-fields.test.tsx`, `docs/modules/purchase/draft-po-management/ui.md` (Messages) | `frontend-forms`, `frontend-testing` | Fails first: an empty term date shows "Tanggal jatuh tempo wajib diisi" and has the focus; the same for an empty percent and an empty charge label; a server field error focuses its field; a hidden error shows a toast. `test:ui` on `purchase/po/components` and `qc` files that use the hook | – |
| T2 | fe | FE | form | `apps/web/src/features/purchase/po/{po-live-blockers,po-field-focus}.ts`, `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `apps/web/src/test/purchase/po/{po-live-blockers,po-field-focus}.test.ts`, the test file of T1, `docs/modules/purchase/draft-po-management/ui.md` (Blocker strip) | `frontend-forms`, `frontend-testing` | Fails first: a chosen ETA leaves one row and "1 persyaratan belum terpenuhi"; a complete term removes the last row and enables the submit; an emptied ETA brings the row back; the terms action focuses the empty date. `test:logic` on `purchase/po` | T1 |
| T3 | qa | QA | review, hand-off | `docs/reviews/`, `docs/lessons/` | `frontend-security-review`, `frontend-verify` | Security evidence, CODE review `APPROVED`, `frontend-verify`; hand-off to the user | T2 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: stop before push
- Browser check: yes (user, 2026-12-31)
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:claude-opus-5-6 | `a18225ca55` (scratch) | `vitest run --config vitest.ui.config.ts` on the new test | 1 | Empty term date: 0 requests, 0 toasts, no message, focus not on the date. Empty charge label: no label message |
| repro | T2 | claude:claude-opus-5-6 | `a18225ca55` (scratch) | same | 1 | A chosen ETA keeps 2 requirements; the terms action focuses "Persentase termin 1" while only the date is empty |
| build | T1 | claude:claude-opus-5-6 | `2bc04d8b48` → `c7377bc068` | `vitest run --config vitest.ui.config.ts` on the new test | 0 | RED 6 fail; GREEN 6 pass |
| build | T2 | claude:claude-opus-5-6 | `c7377bc068` → `97b1d49ce3` | logic test of `liveBlockers`, UI test of the editor | 0 | GREEN 11 and 8 pass |
| regression | T1, T2 | claude:claude-opus-5-6 | `97b1d49ce3` | `test:ui` 17 PO files and 15 QC files; `test:logic` `purchase/po` | 0 | 264, 618, and 1,419 pass (6 skipped) |
| browser | T1, T2 | claude:claude-opus-5-6 | `97b1d49ce3` → `bd13609d94` | Playwright on Chrome 159 at 1440x717 and 390x844, WebKit 27.2, Chromium 156; a cloned database | 0 | Every step focuses the right field inside the view; a refused save sends 0 requests, a valid save 1 PUT. Found and fixed: misaligned percent, and term rows without a size in Chromium 156 (L698) |
| security | T1, T2 | claude:claude-opus-5-6 | `bd13609d94` → `d2d8808b49` | `check:security` | 0 | PASS, no finding (`docs/reviews/2026-12-31-po-draft-required-fields-fe-security.md`) |
| review r1 | T1, T2 | codex:gpt-6-luna high | `d2d8808b49` | `codex exec -s read-only`, 2 slices | 0 | APPROVED, 1 low finding F1 (`docs/reviews/2026-12-31-po-draft-required-fields-code-branch-r1.md`) |
| fix | T2 | claude:claude-opus-5-6 | `d2d8808b49` → `eb1c21f8b1` | logic test of `liveBlockers` | 0 | F1 fixed, and spaces around a number accepted: RED 3 and 1 fail, GREEN 15 pass. `use-blocker-focus.ts` split from `po-editor.tsx` (394 lines). No lesson |
| review r2 | T2 | codex:gpt-6-luna high | `eb1c21f8b1` | same, delta | 0 | APPROVED, 0 findings (`docs/reviews/2026-12-31-po-draft-required-fields-code-branch-r2.md`) |
| verify | T3 | claude:claude-opus-5-6 | `eb1c21f8b1` | `test:logic` (all), `test:ui` (17 PO files), `typecheck:heap`, `check:conventions`, `check:arch` | 0 | 8,280 pass (6 skipped); 264 pass; 0 type errors; 0 convention errors; arch pass. Not run: the full `test:ui` and the web build. The browser check ran before the fix row |

## Record

Bug: "Simpan Draf" gave no reply when a term date was empty, and the requirement alert kept rows that the buyer already filled.
Root cause: `po-payment-terms-editor.tsx` and `po-charges-editor.tsx` did not show their field errors, and react-hook-form had no ref of the date picker and focused while the `fieldset` was disabled. The alert read only the `blockers` of the last save.
Fix: field messages, `useRefusedSave` on the shared `useFocusFirstError` (T1); `liveBlockers` and the term target of `po-field-focus.ts` (T2).
Test: `po-editor.required-fields.test.tsx` and `po-live-blockers.test.ts`; the symptoms failed before and pass after.
Verification: the ledger row `verify` on `eb1c21f8b1`. CI runs the full `test:ui`.
Security: none — checked: client trust, request body, authorization, idempotency, rendering, errors (`docs/reviews/2026-12-31-po-draft-required-fields-fe-security.md`).
Review: APPROVED by codex:gpt-6-luna high, r1 and r2.
Related risks: `PoFinancialsSheet` shows the new messages too, but no screen opens it today; it keeps the old focus behavior.

QA report: n/a — Bug tier (`docs/qa/README.md` → When a report is required)

Lessons: L698. Fold due: 137 active lessons
