# Plan: parallel test run flakes

Date: 2026-11-24 · Branch: `bugfix/forecast-group-load-timeout` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (test infrastructure; follow-up of `docs/plans/2026-11-24-api-test-speed.md`, decision D7)

## Brief

- Goal: `bun run --cwd apps/api test` (4 parallel workers, ADR 0011) fails about 3 of 16 full runs on three tests.
- Expected result: the parallel full run and `test:serial` pass every time, with the same assertions (BR1 of the api-test-speed plan).
- Non-goals: no production behavior change; no change to the 5 s statement guard of the forecast-group service; no new CI job.

## Design

Evidence: 26 full-run logs in `/tmp/forecast-group-load/evidence/` (2026-11-24, Bun 1.4.5).

1. `integration/forecast-group.service.test.ts` "member caps AC19": `57014` after 8.4 s under the service guard `SET LOCAL statement_timeout = '5s'` (`apps/api/src/modules/integration/forecast-group/forecast-group.service.ts:88`), at 6 workers. Cause [Likely]: the planner reads stale statistics right after the 12,500-row seed, the same mechanism proven for material-report S18 (api-test-speed T7). Fix `aeff62271`: `ANALYZE` in the fixture after the seed. Evidence: alone 5/5, 6 workers 5/5 full runs green.
2. `forecast/rm/rm-planning.source.test.ts:119` safety 14, expected 18. Cause [Certain]: `resetDatabase()` (`apps/api/src/test/setup.ts`) never resets the singleton `forecast_settings` row; 27 test files write it. A leftover `fg_forecast_active = false` switches the safety source to AVG_SALES (`recipe-bom.shared.ts:45-55`). Repro: the row at `false` → 10 pass, 1 fail, `Expected: 18, Received: 14`; at the default `true` → 11 pass. Serial passes only because the file order resets it by chance.
3. `purchase/tracking/tracking.write.test.ts:456` P2002 on `purchase_orders_po_number_key`. Cause [Likely]: the receipt fixture builds `po_number` as `PO-<YYYYMM>-<4 hex chars>` (`apps/api/src/test/purchase/receipt/receipt.fixtures.ts:173`, `:240`), 65,536 values per month, so random seeds collide. The column is `VarChar(20)`; 8 hex chars fit (18 chars).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/setup.ts` (`resetDatabase`: delete the `forecast_settings` row and create it with the schema defaults), `apps/api/src/test/setup.reset.test.ts` | `backend-testing` | New case in `setup.reset.test.ts`: `fg_forecast_active = false` before `resetDatabase()`, the schema default after (fails first); `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/forecast/rm/rm-planning.source.test.ts` green with the leftover row at `false` | – |
| T2 | be | BE | tests | `apps/api/src/test/purchase/receipt/receipt.fixtures.ts` (`po_number` uses the 8-char tag in both places) | `backend-testing` | A fixture case: two seeded POs get different `po_number` values of 18 chars with the full tag (fails first); `bun run --cwd apps/api test src/test/purchase/receipt/ src/test/purchase/tracking/` green | – |
| T3 | be | BE | verify | – (`aeff62271` already on the branch) | `backend-verify` | `bun run --cwd apps/api test --workers=6` 3 runs and `bun run --cwd apps/api test` (4 workers) 5 runs on the final commit, every run 0 fail; `test:serial` once; then the full `backend-verify` | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-24 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: opencode:9inf/deepseek-v4.1-flash-1017 through Orca `worker-start` in this checkout (user, 2026-11-24; L277)
- Code reviewer: codex:gpt-6-luna high, Orca worker in a detached review worktree (L274)
- Review cap: 5 (Bug)
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| carry-over | T3 input | opencode:9inf/deepseek-v4.1-flash-1017 | `5402727c2` → `aeff62271` (cherry-pick onto `main` `4d4e8fcf3`) | 5 alone, 5 full runs at 6 workers (old base) | 0 | `/tmp/forecast-group-load/evidence/t21-green-alone-*.log`, `t21-green-6w-*.log` |
| repro | T1 | claude:opus-5-5 | `aeff62271` | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.source.test.ts` with `forecast_settings.fg_forecast_active` false, then true | 1/0 | `/tmp/forecast-group-load/h1-false.log` (`Expected: 18, Received: 14`), `h1-true.log` (11 pass); the row was restored to false |
| launch | T1–T3 | claude:opus-5-5 | `9744df325` | Orca `worker-start` opencode, dispatch `ctx_c03acee20613`, spec `/tmp/forecast-group-load/spec-exec.md` | – | Orca run `run_8012881c7ca5` |
| RED | T1 | opencode:9inf/deepseek-v4.1-flash-1017 | `9744df325` | `bun run --cwd apps/api test src/test/setup.reset.test.ts` | 1 | `/tmp/forecast-group-load/t1-red.log` (6 pass, 1 fail) |
| GREEN | T1 | opencode:9inf/deepseek-v4.1-flash-1017 | `9744df325` → `911f8aa3e` | same; with the row at `false`: setup.reset + rm-planning.source; `src/test/forecast/` | 0 | `t1-green.log`, `t1-leftover-false-green.log` (18 pass), `t1-forecast-serial.log` (1745 pass) |
| RED | T2 | opencode:9inf/deepseek-v4.1-flash-1017 | `911f8aa3e` | `bun run --cwd apps/api test src/test/purchase/receipt/receipt.fixtures.test.ts` | 1 | `t2-red.log` (received `PO-202611-B062`) |
| GREEN | T2 | opencode:9inf/deepseek-v4.1-flash-1017 | `911f8aa3e` → `f12b82bd5` | fixture test; `src/test/purchase/receipt/` + `tracking/` | 0 | `t2-green.log`, `t2-receipt-tracking.log` (263 pass) |
| VERIFY | T3 | opencode:9inf/deepseek-v4.1-flash-1017 | `f12b82bd5` | `test --workers=6` ×3, `test` ×5, `test:serial` ×1, `typecheck:heap`, `check:conventions` | 0 | `t3-w6-{1,2,3}.log`, `t3-w4-{1..5}.log`, `t3-serial-1.log`: 7862 pass, 0 fail each |

## Record

QA report: n/a — Bug tier, test infrastructure only

Bug: `bun run --cwd apps/api test` (4 parallel workers, ADR 0011) failed about 3 of 16 full runs on three tests; `test:serial` passed.
Root cause: (1) `resetDatabase()` never reset the singleton `forecast_settings` row, so a leftover `fg_forecast_active = false` changed the RM safety source — evidence: `/tmp/forecast-group-load/h1-false.log` (`Expected: 18, Received: 14`), `h1-true.log` (11 pass) [Certain]. (2) The receipt fixture `po_number` kept only 4 hex chars of its tag, so seeds collided on `purchase_orders_po_number_key` (P2002) [Likely]. (3) Stale planner statistics after the 12,500-row forecast-group seed pushed the AC19 query past the 5 s guard (`57014`) [Likely].
Fix: `aeff62271` ANALYZE after the forecast-group seed; `911f8aa3e` `resetDatabase()` deletes and creates `forecast_settings` with the schema defaults; `f12b82bd5` fixture `po_number` uses the full 8-char tag (18 chars, `VarChar(20)`).
Test: `resetDatabase > puts the singleton forecast settings back to the schema defaults` — failed before (`t1-red.log`), passes after; `numbers two seeded POs of one period with the full fixture tag` — failed before (`t2-red.log`, received `PO-202611-B062`), passes after.
Verification: T3 on `f12b82bd5`: 3 runs at 6 workers, 5 runs at 4 workers, 1 `test:serial`, each 7862 pass, 0 fail (`/tmp/forecast-group-load/t3-*.log`). Full `backend-verify` on `75bbb348c`: bun, prisma, conventions, arch, typecheck, shared (1910 pass), test (7862 pass, 0 fail, 139 s), parity, security ✅; `migrate` and `web` skipped (no schema or contract change; the development database `flamboyan` lacks 18 migrations from `main`). `check:security`: `security-quality: PASS (7 changed files, 0 security scope(s))`.
Security: none — checked: the diff touches only `apps/api/src/test/` and docs; no production source, route, SQL, or permission change; the reset and the ANALYZE run only against the `_test` clones of the run.
Review: codex:gpt-6-luna high. r1 `docs/reviews/2026-11-24-forecast-group-load-timeout-code-branch-r1.md` APPROVED (code); r2 `…-r2.md` REVISE, F1 medium (L279 rule too broad), fixed in `b17e8d040`; r3 `…-r3.md` APPROVED.
Related risks: the singletons `purchase_order_approval_policies` and `recommendation_release_settings` are not reset by `resetDatabase()`; their required fields have no schema default, and their tests manage them (L279 Guard).
Lessons: L279
