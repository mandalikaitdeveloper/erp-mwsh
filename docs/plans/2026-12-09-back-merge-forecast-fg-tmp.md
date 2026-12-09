# Plan: back-merge main #841/#842/#843 into staging, ported to items

Date: 2026-12-09 · Branch: `chore/back-merge-forecast-fg-tmp` (flow §2.0) · Tier: Fast (back-merge, plan mini by BRIEF) · Job: chore
Modules: [forecast/fg-items](../modules/forecast/fg-items/README.md), [forecast](../modules/forecast/README.md)

## Brief

- Goal: bring `origin/main` fab57cab9 (#841, #842, #843) into `staging`, so the Sementara pages and the #842 fix survive the next release.
- Expected result: `/forecast/tmp` and `/forecast/rm-tmp` work on `staging`. Forecast FG Sementara reads FG items (S8). FG Grouping hides the alerts. Member percentages accept 0–999.99.
- Non-goals: no move of RM to items (S3b owns it, also for `/forecast/rm-tmp`). No eligibility change (ID2 stays). No change to `forecast/rm` beyond the merge resolution.
- Input: `/tmp/back-merge-forecast-fg-tmp/BRIEF.md` (user decisions 2026-12-09). Main plans: `2026-12-08-forecast-fg-tmp.md`, `2026-12-08-forecast-group-alerts.md`.

## Design

1. Merge `origin/main` into the branch with a merge commit (T1). Trial merge: 14 conflicting files. Every main file is checked, not only the conflicts.
2. API, FG part, on items: `itemGroupSalesJoin` gets the `mainBottleOnly` flag (`forecast.safety-scope.shared.ts:61`). The list order uses it; `loadForecastItemGroupRanks` does not. `hasTemporarySafetyBoost` reads the role of the item parameter row. `temporary_view` gives `NO_SAFETY_ADDITION` in the staging `loadShownNeedProduce` and page map (`forecast.read.shared.ts:220`, `:505`). The boost reads the `fg_safety_stocks` rows with `item_id` (ADR 0029).
3. API, RM part, legacy: `recipe-bom.shared.ts` keeps the staging filter `item_id: null` and adds `avg_forecast` to the select. Main's `temporary_view` code stays on the legacy rows unchanged. The RM routes, controller, and service take main's flag plumbing.
4. Contract: `FORECAST_MEMBER_PERCENTAGE_MAX = 999.99` in `group.schema.ts`, `history.schema.ts`, and `item-option.schema.ts` (S8 rename of `fg-option`). `temporary_view` on the forecast and RM queries.
5. Web (T2): rebuild `forecast-tmp-list.tsx` and `use.forecast-tmp.ts` from the staging item list (SKU, `item_id`) plus main's Sementara delta. Delete `group-diagnostics.tsx` and its test; take main's alert removal in the member card, editor, list, and bootstrap row. Sidebar group "Sementara" on top of the staging sidebar.
6. Docs (T3): main L504 becomes staging L518 (flow §8 renumber, mapping note in `docs/lessons/README.md`). Add a delta to `docs/modules/forecast/fg-items/` with source "back-merge #841/#842/#843". Add the RM Sementara page to `docs/modules/item/slices-todo.md` §S3b.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | shared contract, endpoint, tests | merge commit: the 14 conflicting files; `packages/shared/src/forecast/`; `apps/api/src/modules/application/forecast/` (internal, recipe, rm); `apps/api/src/test/forecast/` | `backend-dev-flow`, `backend-endpoint`, `backend-testing` | `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/forecast` (safety-addition: item Main Bottle order, boost on item rows, flag off unchanged; settings routes: 999.99) | – |
| T2 | fe | FE | route, ui, tests | `apps/web/src/app/(application)/forecast/tmp.tsx`, `rm-tmp.tsx`; `apps/web/src/features/forecast/` (tmp list, hooks, services, settings components); `apps/web/src/components/layout/sidebar.config.ts`; `apps/web/src/routeTree.gen.ts`; `apps/web/src/test/forecast/`, `apps/web/src/test/layout/sidebar.permissions.test.ts` | `frontend-dev-flow`, `frontend-ui`, `frontend-testing` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui src/test/forecast`; `bun run --cwd apps/web build`; grep: no `group-diagnostics` import, tmp list reads `sku` | T1 |
| T3 | docs | ARC | docs | `docs/lessons/L518-one-bound-per-column.md`, `docs/lessons/README.md`, `docs/modules/forecast/fg-items/README.md`, `docs/modules/item/slices-todo.md`, this plan | `lessons-learned`, `module-documentation` | `bun run check:workflow`; `bun scripts/check-parity.ts --strict`; then `backend-verify` and `frontend-verify` on the final commit; hand-off: end stop to the user (PR to `staging`) | T1, T2 |

Gates after T3 (not tasks): `check:security`, CODE review Codex `gpt-6-luna` medium through `codex exec`, chunks of 140 lines or less (L513).

## Execution Context

- Plan approved: user, 2026-12-09 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: orca (worker-start; plan mini stays sequential in this worktree)
- GitHub tracking: no
- be executor: claude:sonnet (Orca worker, same worktree)
- fe executor: claude:sonnet (Orca worker, same worktree, after T1)
- Code reviewer: codex:gpt-6-luna medium (`codex exec`)
- Review cap: 3
- Finish: push + PR to `staging` (user, 2026-12-09: "lanjutkan sampai PR push")
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet | 5f184b037 → b2e8846ff | `bun run --cwd packages/shared gate`; `bun run --cwd apps/api gate` (NODE_OPTIONS 8192); `bun run --cwd apps/api test src/test/forecast --timeout 120000`; `bun scripts/check-parity.ts --strict`; `turbo run typecheck --filter=@erp/api` | 0; 0; 0; 0; 0 | shared 3118 pass; api arch 85 pass + tsc clean; forecast 1995 pass 0 fail; parity 0 error; web typecheck leaves only forecast-tmp-list.tsx and use.forecast-tmp.ts for T2 |
| build | T2 | claude:sonnet | 1afd4e1d5 → 68e223286 | `bun run --cwd apps/web gate` (NODE_OPTIONS 8192); `bun run --cwd apps/web test:ui src/test/forecast src/test/layout`; `bun run --cwd apps/web build`; `bun scripts/check-parity.ts --strict`; greps group-diagnostics, fg_slug/fg_code/fg_name | 0; 0; 0; 0; empty | web logic 606 files 6206 pass; ui forecast+layout 73 files 829 pass; build ok (routeTree unchanged, main's entries already merged); parity 0 error; tmp list rebuilt from item list, hook test 3 pass |
| docs | T3 | claude:opus-5-5 (ARC) | 890e6d197 → (this commit) | `lessons.ts check`; `bun run check:workflow` | 0; 0 | L518 mapping note, fg-items BR19–BR21 + AC23–AC25 + back-merge clarifications, slices-todo §S3b row |
| security | all | claude:opus-5-5 | 1923c8477 → 825b0ce1e | `bun run check:security` | 0 | `docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-security.md` PASS |
| review r1 | all | codex:gpt-6-luna medium | 825b0ce1e | `codex exec -s read-only`, 5 slices | s1 REVISE, s2 REVISE, s3 BLOCKED, s4/s5 APPROVED | `…-code-branch-r1.md`; lesson L519 (review checkout removed) |
| fix r1 | s1 F1, s2 F1, s2 F2 | claude:sonnet | 825b0ce1e → f89fde832 | api gate; `test src/test/forecast` | 0; 1995 pass | mutation checks fail 2 and 1 tests |
| review r2 | s1, s2, s3 | codex:gpt-6-luna medium | f89fde832 | `codex exec -s read-only` | s1/s2 BLOCKED (r1 record not in checkout, L003), s3 REVISE | `…-code-branch-r2.md`; s3 F1–F3 and s1 F1 rejected with evidence; no lesson (L003 covers it) |
| review r3 | s1, s2, s3 | codex:gpt-6-luna medium | 37bd6916c | `codex exec -s read-only` | s2/s3 APPROVED, s1 REVISE (F1 open at cap) | `…-code-branch-r3.md`; open item goes to the user |
| verify | all | claude:opus-5-5 | 2f121b305 | backend-verify (check:bun, prisma validate, migrate status dev+test, api gate, shared gate 3118, API suite 12299), parity strict, check:security, check:workflow; frontend-verify at f89fde832 (api build, web gate 6206, test:ui 4974, web build) | all 0 | `/tmp/back-merge-forecast-fg-tmp/be-verify.log`, `web-verify.log` |

## Record

QA report: n/a — back-merge of reviewed main PRs; live browser QA only after the user says yes.

Lessons: main L504 → staging L518 (renumber only); L519 (review checkout in the scratchpad); L003 repeat (no new lesson)

Open at the review cap: CODE r3 s1 F1 (BOM boost in `recipe-bom.shared.ts`), kept by the author; user decision 2026-12-09: keep (`docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r3.md`). Live browser QA: not run (user: no).
