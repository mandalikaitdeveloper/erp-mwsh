# Plan: Flaky QC decision dialog test T24.3

Date: 2027-01-01 · Branch: `bugfix/qc-decision-key-flake` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: `T24.3 starts a new key on reopen after a confirmed refusal` failed once in CI (issue #1252) and passes locally.
- Expected result: the test waits until the refusal is shown, so it passes in every order of the answer and the render.
- Scope addition (user, 2027-01-01): from 2027-01-01, 9 tests of `percentage-grid.test.tsx` fail on every branch. T2 fixes them on this branch.
- Non-goals: no production code change. A refused first send keeps its key for an unchanged retry (`acknowledge`, `use-command-outcome.ts:397-410`); that stays.

## Design

- Symptom: CI shard `frontend-ui (2)`, PR #1251, run 53002385963: `expected '<key>' not to be '<key>'` at `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx:381`. The second save sent the key of the refused first save.
- Expected result, source: the test title and the open effect `use.incoming-decision-form.ts:229-233`. A fresh open without a draft calls `command.discard()`, so the next save gets a new key.
- Root cause: line 375 waits with `findByText("Diperiksa")`. The lot shows the label "Diperiksa" from the start (`incoming-decision-lot.tsx:220`), so the wait ends before the refusal is shown.
  When the dialog closes in that gap, the attempt is still in the slot. The reopen keeps it as a draft and skips `discard()`.
  Then the new form shows the refusal and adopts its key (`acknowledge`, `use-command-outcome.ts:397-410`). The unchanged retry reuses the key. This is by design, so the test is wrong, not the product.
- Evidence: scratch probe, label count before the refusal = 1. A deferred refusal released after the wait and before the close fails 3 of 3 runs with the CI message.
- Fix: the refusal answers after 50 ms, as a server does. The test waits for the refusal inside `role="alert"`. No other QC test waits on a refusal text that is also a static label (scan of 85 messages).
- T2 symptom: `bun run --cwd apps/web test:ui` on 2027-01-01: 9 failures in `forecast/settings/components/percentage-grid.test.tsx` ("Unable to find an element with the display value: 0").
  Cause: the grid opens the current year (`percentage-grid.tsx:25`), and the mock answers only 2026 (`percentage-grid.test.tsx:44`). The product is right: the year range is 2000–2100.
  Fix: the test sets the clock to 2026-06-15 with `vi.useFakeTimers({ toFake: ["Date"] })`, so timers stay real.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | test | `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx` | `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` (the 50 ms refusal with the old wait fails first) | – |
| T2 | fe | FE | test | `apps/web/src/test/forecast/settings/components/percentage-grid.test.tsx` | `frontend-testing` | `bun run --cwd apps/web test:ui src/test/forecast/settings/components/percentage-grid.test.tsx` (9 fail first on 2027-01-01) | – |

## Execution Context

- Plan approved: user, 2027-01-01 (Plan stop, flow §5); T2 added by the user on 2027-01-01 ("Gabung di branch ini")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus (this session, user choice)
- Code reviewer: codex:gpt-6-luna high (read-only)
- Review cap: 5
- Finish: push + PR + merge into staging after ci-ok, then close issue #1252 (user, Plan stop)
- Team mode: team (`docs/team.md`)
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:opus | c0f2c7c1a (scratch `/tmp/qc-key-flake/repro`) | probe in T24.3: count of "Diperiksa" before the save; a deferred refusal released after the old wait, then the close | 1 | label count before the refusal = 1; 3 of 3 runs failed with `expected '<key>' not to be '<key>'` (the CI message). Scratch removed after the copy to the branch |
| plan | – | claude:opus | c0f2c7c1a → 89f5f873a | `git commit` (approved plan mini) | 0 | Plan stop 2027-01-01 |
| red | T1 | claude:opus | 89f5f873a | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx -t "T24.3"` with the 50 ms refusal and the old wait | 1 | `Unable to find an accessible element with the role "button" and name "Simpan"`: the old wait ends before the refusal |
| green | T1 | claude:opus | 89f5f873a → 6478776c0 | the same command 5 times; `test:ui src/test/qc/incoming`; `bunx tsc --noEmit -p apps/web/tsconfig.json` | 0 each | 5 of 5 pass; QC incoming 50 files / 1367 passed; tsc 0 |
| lesson | – | claude:opus | 6478776c0 → 7ecb4e8cd | `lessons.ts new`; `lessons.ts check` | 1, 1, 0 | L707 + `frontend-testing/references/patterns.md` line. The check failed twice on sentence length (rule 23 words, then one 23-word sentence); fixed at once (no lesson: one-step slip) |
| security | T1 | claude:opus | 7ecb4e8cd | `bun run check:security -- --base <merge-base staging> --head HEAD` | 0 | PASS (5 changed files, 0 security scope): test, docs, and skill text only |
| review r1 | T1 | codex:gpt-6-luna high | c8126399d | read-only CODE review (`codex exec -s read-only`) | 0 | APPROVED with 1 low: r1-F1 "BR11" names a QC rule about Total Reject. Accepted: the lesson and the plan cite `acknowledge` (`use-command-outcome.ts:397-410`). No lesson: a citation fix. Record `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r1.md` |
| review r2 | T1 | codex:gpt-6-luna high | b2d58bc05 | read-only delta review c8126399d..b2d58bc05 | 0 | APPROVED, no findings. Record `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r2.md` |
| ledger fix | – | claude:opus | 03dfac9ef → this commit | python move of table rows | 0 | The ledger rows of this plan and of `2026-12-31-po-ordered-tab-item-only.md` sat in the Tasks table (a perl edit anchored on the first separator). Rows moved to the Ledger, text unchanged. Lesson L708 |
| red | T2 | claude:opus | 131fe9952 | `bun run --cwd apps/web test:ui src/test/forecast/settings/components/percentage-grid.test.tsx` on 2027-01-01 | 1 | 9 failed, 10 passed: "Unable to find an element with the display value: 0" |
| green | T2 | claude:opus | 131fe9952 → this commit | the same command 3 times; `test:ui src/test/forecast` | 0 each | 19 passed each run; forecast UI 83 files / 1389 passed. Lesson L709 + `frontend-testing/references/patterns.md` line |
| review r3 | T1, T2 | codex:gpt-6-luna high | 88ecc0b53 | read-only delta review b2d58bc05..88ecc0b53 | 0 | CHANGES_REQUESTED, 1 low: r3-F1 index dates of L708, L709. Accepted, fixed. Record `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r3.md` |
| review r4 | T1, T2 | codex:gpt-6-luna high | 536cfdc54 | read-only delta review 88ecc0b53..536cfdc54 | 0 | APPROVED, no findings. Record `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r4.md` |
| verify | – | claude:opus | 536cfdc54 → this commit | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run check:bun`; `bun scripts/check-parity.ts --strict`; `bun run check:workflow` | 0 each | logic 8301 passed, 6 skipped; UI 536 files / 8120 passed; parity 0 error |
| review r5 | – | codex:gpt-6-luna high | e75488f38 | read-only delta review 536cfdc54..e75488f38 (docs) | 0 | APPROVED, no findings. Record `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r5.md` |

## Record

Bug: `T24.3 starts a new key on reopen after a confirmed refusal` failed once in CI (`expected '<key>' not to be '<key>'`, run 53002385963, issue #1252); it passed 5 of 5 runs locally.
Root cause: the test waited with `findByText("Diperiksa")`, and the lot shows the label "Diperiksa" from the start (`incoming-decision-lot.tsx:220`). The wait could end before the refusal was shown; a close in that gap kept the attempt as a draft, so the retry reused the key by design (`acknowledge`, `use-command-outcome.ts:397-410`) — evidence: scratch probe (label count 1 before the refusal; 3 of 3 failures with the CI message).
Fix: the refusal answers after 50 ms, and the test waits for "Diperiksa" inside `role="alert"` (6478776c0). No production code changed.
Test: T24.3 — failed before (50 ms refusal with the old wait: "Simpan" not found), passes after (5 of 5).
Verification: `test:ui src/test/qc/incoming` 50 files / 1367 passed; `tsc --noEmit` (apps/web) 0; final web gate 8301 passed; full `test:ui` 8120 passed; `check:security` PASS (11 files, 0 scope).
Security: none — checked: the diff changes a test, docs, and one skill line; no production source, no secret, no new dependency.
Review: `docs/reviews/2027-01-01-qc-decision-key-flake-code-branch-r1.md` … `-r4.md`: r1 APPROVED (1 low accepted), r2 APPROVED, r3 1 low accepted, r4 APPROVED on 536cfdc54
Bug 2 (T2): from 2027-01-01, 9 tests of `percentage-grid.test.tsx` failed on every branch.
Root cause 2: the grid opens the current year (`percentage-grid.tsx:25`); the mock answers only 2026 (`percentage-grid.test.tsx:44`). The product is right.
Fix 2: the test fakes only Date and sets 2026-06-15 (e51eecbef). Test: 9 failed before, 19 passed after (3 of 3 runs).
Record fix: the ledger rows of this plan and of `2026-12-31-po-ordered-tab-item-only.md` moved from the Tasks table to the Ledger (131fe9952, L708).
Related risks: none found — a scan of 85 refusal messages in `apps/web/src/test/qc` found no other wait on a text that is also a QC label.

QA report: n/a — Bug tier, test-only change

Lessons: L707, L708, L709
