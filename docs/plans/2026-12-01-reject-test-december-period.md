# Plan: reject test December period

Date: 2026-12-01 · Branch: `bugfix/reject-test-december-period` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (test fixture of `inventory`; no module doc changes)

## Brief

- Goal: `rejectService — Asia/Jakarta business date (SEC-BE-05)` fails on every day of December 2026, so the full API suite fails locally. CI has not run it yet.
- Expected result: the test passes on any date, and the full API suite is green again.
- Non-goals: no product code, no other test, no change to the reject business date rule.

## Design

- Symptom: `reject.service.test.ts:402` throws P2002 on `fg_stocks_fg_id_location_id_stock_condition_period_month_key`.
  The full API suite showed it locally on 2026-12-01 (plan `2026-11-30-rm-model-safety` ledger, rows `verify backend test run 2` and `verify backend final`).
- Trigger: run the file on any day of December 2026, Asia/Jakarta.
- Expected result and source: the test fixes its own clock (`:397-403`), so its result must not depend on the run date.
- Root cause: `:17-18` set `period` to the first day of the current Jakarta month, and `beforeEach` creates the `ids.wh` row for it (`:45-46`).
  At `b5484b2d5`, `:402` creates the same key for 2026-12-01, so in December 2026 the two rows collide. `git blame` traces these lines to `a38ce4fad5` and `b5f1d3d198` (2026-10-16).
- Fix: line 404 (after the fix) upserts the December row on `fg_stock_period_unique` with qty 10. In December it overwrites the fixture row; in other months it creates the row.
  The assertions at lines 407 and 409–411 stay. No other stock test pairs a today-based period with a fixed-month row of the same key.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/inventory/fg/stock/reject/reject.service.test.ts` | `backend-testing` | `bun run --cwd apps/api test src/test/inventory/fg/stock/reject/reject.service.test.ts` (fails first with P2002 in December 2026); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck:heap` | – |

## Execution Context

- Plan approved: user, 2026-12-01 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session), chosen by the user at the Plan stop
- Code reviewer: codex:gpt-6.2-sol, effort high
- Review cap: 5 (Bug)
- Finish: push + draft PR + CI check (user, 2026-12-01)
- Team mode: solo
- Positions: SA=n/a; ARC=kujangga; BE=kujangga; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 RED | claude:opus-5-5 | `cbce6c981` | `bun run --cwd apps/api test src/test/inventory/fg/stock/reject/reject.service.test.ts` | 1 | 27 pass, 1 fail: `a reject and its reverse for today post at 00:30 WIB on the first day of a month`, P2002 on `fg_id, location_id, stock_condition, period_month`. Test slot: `rejdec_test` on localhost:5432, Redis 127.0.0.1:6380 index 9 (container `rms-rejdec-redis`). |
| task | T1 GREEN | claude:opus-5-5 | `cbce6c981` → T1 commit | Same test command; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck:heap` | 0, 0 | 28 pass, 0 fail. Typecheck 0 errors. Line 404 upserts the December row on `fg_stock_period_unique`. No lesson: see `## Record` → Lessons. |
| security | bug-fix §7 | claude:opus-5-5 | `6d3d9ef88` | `check:security -- --base b5484b2d5 --head HEAD`, added-line scan | PASS | 2 changed files, 0 security scopes. No production source, route, permission, or secret. |
| review-CODE | r1 | codex:gpt-6.2-sol high | `b5484b2d5` → `2999f0f09` | Read-only Orca dispatch `ctx_5ebec82d625b` in `reject-december-review` | APPROVED at `2999f0f09`, 0 high/medium open, 5 low | [Verdict and dispositions](../reviews/2026-12-01-reject-test-december-period-code-branch-r1.md). B1–B5 fixed in the plan; round 2 checks them. |
| verify | backend final | claude:opus-5-5 | `2999f0f09` | `backend-verify.ts --skip security` (the script fetches over SSH) | 0 | Bun, Prisma, migrate, conventions 0/0, architecture 74/0, API typecheck, shared gate 2089/0, API tests 8580 pass and 0 fail (566 files), strict parity 0/0, web typecheck. Later commits change only the plan and review records; no file under `apps/`. Slot: `rejdec` and `rejdec_test` on localhost:5432, Redis 6380 (`rms-rejdec-redis`) and 6379 (`rms-rejdec-control`), both answered PONG. |
| review-CODE | r2 | codex:gpt-6.2-sol high | `2999f0f09` → `04f4c19a1` | Read-only Orca dispatch `ctx_8e03ac2aa6a9` in `reject-december-review` | APPROVED at `04f4c19a1`, 0 high/medium open, 4 low | [Verdict and dispositions](../reviews/2026-12-01-reject-test-december-period-code-branch-r2.md). B1–B4 fixed, B5 partly fixed; B6–B9 accepted. |
| verify | push and draft PR | claude:opus-5-5 | `93f3589c0` | HTTPS push with the gh helper, `gh.ts pr create --draft`, `gh.ts pr checks` | 0 | Draft PR #628 to main. Checks at `93f3589c0`: no check runs yet; a draft runs no `ci-ok`. The push used the URL, so no upstream is set. |
| cleanup | test slot | claude:opus-5-5 | `93f3589c0` | `dropdb` of `rejdec`, `rejdec_test` and its clones `_w1` to `_w4`; `docker rm -f rms-rejdec-redis rms-rejdec-control`; remove both env files | 0 | No database, container or env file of this job is left. Ports 6379 and 6380 free. The worktrees `reject-december` and `reject-december-review` stay until the owner says otherwise. |

## Record

Bug: `rejectService — Asia/Jakarta business date (SEC-BE-05) > a reject and its reverse for today post at 00:30 WIB on the first day of a month` fails with P2002 (`fg_stocks_fg_id_location_id_stock_condition_period_month_key`) on every day of December 2026.
Root cause: `period` (`reject.service.test.ts:17-18`) is the first day of the run month, and `beforeEach` (`:45-46`) creates the `ids.wh` row for it. At `b5484b2d5`, line 402 created the same key for 2026-12-01. Evidence: the P2002 output (ledger row `task T1 RED`); `git blame` gives `a38ce4fad5` (`:17-18`) and `b5f1d3d198` (`:402`).
Fix: line 404 upserts the December row on `fg_stock_period_unique` with qty 10 (`6d3d9ef88`).
Test: the fixed test failed before the fix (27 pass, 1 fail, P2002), and it passes after the fix (28 pass, 0 fail).
Verification: affected file 28/0; API typecheck 0 errors; `check:security` PASS (2 changed files, 0 security scopes). The full gate follows in `branch-finish` §2.
Security: none — checked: the diff changes one test file and this plan; no production source, route, permission, or secret.
Review: `docs/reviews/2026-12-01-reject-test-december-period-code-branch-r1.md`, APPROVED at `2999f0f09` with 5 low findings. Round 2 checks the fixes of this record; see the ledger.
Related risks: `apps/api/src/test/inventory/issuance/fg/issuance.export.test.ts:87-90` pairs `latestClosedPeriod()` with a fixed January 2020 row. The two collide only when the run month is February 2020, a past date (review r1, B1). No other stock test has this pattern.

QA report: n/a — a test-only change with no endpoint, screen, or form change (`docs/qa/README.md` → When a report is required).

Lessons: none — a one-line test fix. The test keeps its fixed clock, and T06 already asks for independent tests and fixtures. A new id here would also collide with L356–L364 of PR #627.
