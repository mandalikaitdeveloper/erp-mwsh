# Plan: reject test December period

Date: 2026-12-01 · Branch: `bugfix/reject-test-december-period` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (test fixture of `inventory`; no module doc changes)

## Brief

- Goal: `rejectService — Asia/Jakarta business date (SEC-BE-05)` fails on every day of December 2026, so the API suite and CI are red.
- Expected result: the test passes on any date, and the full API suite is green again.
- Non-goals: no product code, no other test, no change to the reject business date rule.

## Design

- Symptom: `reject.service.test.ts:402` throws P2002 on `fg_stocks_fg_id_location_id_stock_condition_period_month_key`.
  Seen in the full API suite on 2026-12-01 (plan `2026-11-30-rm-model-safety` ledger, rows `verify backend test run 2` and `verify backend final`).
- Trigger: run the file on any day of December 2026, Asia/Jakarta.
- Expected result and source: the test fixes its own clock (`:397-403`), so its result must not depend on the run date.
- Root cause: `:17-18` set `period` to the first day of the current Jakarta month, and `beforeEach` creates the `ids.wh` row for it (`:45-46`).
  `:402` creates the same key for 2026-12-01, so in December 2026 the two rows collide. From `a38ce4fad5` and `b5f1d3d198` (2026-10-16).
- Fix: `:402` upserts the December row on `fg_stock_period_unique` with qty 10. In December it overwrites the fixture row; in other months it creates the row.
  Assertions `:404-409` stay. No other file has a today-based period next to a fixed-month row (grep of `apps/api/src/test`).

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
| task | T1 GREEN | claude:opus-5-5 | `cbce6c981` → T1 commit | Same test command; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck:heap` | 0, 0 | 28 pass, 0 fail. Typecheck 0 errors. Line 402 upserts the December row on `fg_stock_period_unique`. No lesson: one-line test fix; the clock-pinning rule exists (L183, L293). |

## Record

Bug: `rejectService — Asia/Jakarta business date (SEC-BE-05) > a reject and its reverse for today post at 00:30 WIB on the first day of a month` fails with P2002 (`fg_stocks_fg_id_location_id_stock_condition_period_month_key`) on every day of December 2026.
Root cause: `period` (`reject.service.test.ts:17-18`) is the first day of the run month, and `beforeEach` (`:45-46`) creates the `ids.wh` row for it. Line 402 created the same key for 2026-12-01. Evidence: the P2002 output (ledger row `task T1 RED`); `git blame` gives `a38ce4fad5` (`:17-18`) and `b5f1d3d198` (`:402`).
Fix: line 402 upserts the December row on `fg_stock_period_unique` with qty 10 (`6d3d9ef88`).
Test: the same test — failed before (27 pass, 1 fail, P2002), passes after (28 pass, 0 fail).
Verification: affected file 28/0; API typecheck 0 errors; `check:security` PASS (2 changed files, 0 security scopes). The full gate follows in `branch-finish` §2.
Security: none — checked: the diff changes one test file and this plan; no production source, route, permission, or secret.
Review: PENDING (codex:gpt-6.2-sol, effort high).
Related risks: none found. A grep of `apps/api/src/test` found no other today-based period next to a fixed-month row.

QA report: n/a — a test-only change with no endpoint, screen, or form change (`docs/qa/README.md` → When a report is required).

Lessons: none — a one-line test fix; the clock-pinning rule exists (L183, L293). A new id here would also collide with L356–L364 of PR #627.
