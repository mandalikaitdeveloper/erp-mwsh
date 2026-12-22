# Plan: item S12f — pre-cutover history on item keys, last legacy readers, English names

Date: 2026-12-21 · Branch: `feature/item-s12f-full-history` (flow §2.0) · Tier: Full
Modules: [item release](../modules/item/release/README.md) (S12f: BR30–BR39, AC48–AC66, AB8–AB10),
[data §9–§10](../modules/item/release/data.md), [flow §6](../modules/item/release/flow.md),
[ADR 0032](../architecture/0032-item-pre-cutover-history.md)

## Change brief

- `item:migrate` gets the S12f stages: every legacy stock movement and monthly stock row moves to two item-keyed
  history tables outside the live ledger; LEGACY opnames and transfers become ITEM documents in place; legacy
  condition documents and live attachments copy to the item tables; receipt lines point at history movements
  (BR30–BR33, BR35; data.md §9; flow.md §6).
- Every product reader of a frozen table or of `stock_domain` LEGACY moves to the item path; the arch-test allowlist
  shrinks (BR34; flow.md §6 "Readers after S12f").
- `pj` → `pic` in the database, Prisma, `@erp/shared`, API, and web; company terms stay (BR36, BR37; data.md §10).
  The `sj` → `delivery_note` rename of QC moved to the #995 port (Q66); N0 checks it (AC58).
- Non-goals: the drop of the legacy tables, old keys, pair objects, and backup tables (BR38); a history screen (Q60);
  renames of `opname`, `penyerahan`, `bardat`, `rekap`, `acuan`, `edar`; the `flamboyan` and `performance` rehearsal (A6).
- Start gate: no contract task before the #995 port (`feature/qc-back-merge-items`) merges into `staging` (Q65, N0).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position (`docs/team.md`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready (`3f86adbe4`); SA hand-off note with the self-review | ARC (Mikael) |
| ARC | Mikael | T4–T6, T17–T18 | Start bundle approved; `self-review ARC`; contract SHA with the `packages/shared` gate green and app type errors only in the listed callers. Records: module docs `implemented`, PRD row, runbook, Postman | BE, FE (Mikael); after T18: QA (Mikael) |
| BE | Mikael | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged | ARC (Mikael) |
| FE | Mikael | T13–T16 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged | ARC (Mikael) |
| QA | Mikael | T19–T22 | CODE branch review `APPROVED`, QA report PASS (with the `mandalika` clone run of AC61), sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` (S12f) | `feature-discovery`, `module-documentation` | – | Ready recorded at `3f86adbe4` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the SA hand-off note (S12f) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note at `3f86adbe4`, next ARC (Mikael) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (models `ItemStockHistoryMovement`, `ItemStockHistorySnapshot`, `PurchaseReceiptItem`, `StockOpname`, `Account`), `apps/api/prisma/migrations/<ts>_item_s12f_history/migration.sql`, `apps/api/prisma/migrations/<ts>_item_s12f_english_names/migration.sql`, `apps/api/src/test/migration/item-s12f.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/warehouse/stock-opname/` (`*.schema.ts` with its `*.schema.test.ts`), `packages/shared/src/warehouse/next-step.schema.ts` with its test, `packages/shared/src/warehouse/transfer/transfer.schema.test.ts` (Q67) | `backend-database`, `backend-endpoint` | D01, D02, D11, D13, H06 | Two phases (`orchestrator` O4), see N1. From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` with `item-s12f.migration.test.ts` red first (AC62: legacy and backup tables keep 374 and 59 rows; AC66: `stock_opnames` has `pic_account_id` with its index, index attribute, FK, and named NOT NULL constraint and none of the old `pj` names, and every row keeps its account id; AC58 part 1: the catalog query of N0 finds no `sj_` or `SURAT_JALAN` name, index attributes included; AB9; AC60: a role row holding `qc:penyerahan:read` and `warehouse:opname:read` keeps both keys after every S12f migration, and `git diff` of `packages/shared/src/rbac/permissions.ts` against the fork SHA is empty). Then from the repo root: `bun run --cwd packages/shared gate` (schema tests red first for the renamed fields); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the caller folders of N3 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, plan checks of `feature-plan/references/plan-checks.md`, every BR30–BR39 and AC48–AC66 mapped to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded; next BE and FE (Mikael) | T4, T5 |
| T7 | be | BE | endpoint, tests | `apps/api/src/modules/application/warehouse/stock-opname/` (route `/pic-options`, the `pic` relation), `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts` (next-step `role`, Q67), `apps/api/src/test/setup.ts` (cleanup of the two history tables), its callers in `apps/api/src/test/warehouse/`, `apps/api/src/test/migration/`, `apps/api/src/test/scripts/item-migration/`, `apps/api/src/test/qc/internal/release-step.test.ts`, `apps/api/src/test/scripts/qc-hold-backfill.test.ts`, `apps/api/src/test/scripts/release-qc-lots.test.ts` | `backend-endpoint`, `backend-testing` | H06, A04, S01 | First task of `be`: `bun run --cwd apps/api typecheck` green (the N3 callers). `bun run --cwd apps/api test src/test/warehouse/stock-opname/ src/test/warehouse/stock/ src/test/warehouse/transfer/ src/test/qc/internal/release-step.test.ts src/test/scripts/qc-hold-backfill.test.ts src/test/scripts/release-qc-lots.test.ts` with the route test of AC59 red first (`/pic-options` 200 with the opname permission, 401 without a token, 403 without the key; `/pj-options` 404) | T6 |
| T8 | be | BE | jobs (script) | `apps/api/scripts/item-migration/` (new `stage-history.ts`, `blockers.ts`, `control-totals.ts`, `stage.ts`, `report.ts`), `apps/api/src/test/scripts/item-migration/apply-history.test.ts`, `history-blockers.test.ts` | `backend-database`, `backend-testing` | D09, D13, D14, T07 | `bun run --cwd apps/api test src/test/scripts/item-migration/` with these red first: AC48, AC49 (history movement and paired RM), AC50 (snapshots, none merged), AC51 (opname to ITEM, no new ledger row), AC52 (open LEGACY opname refuses), AC53 (receipt link), AC57 (one missing history row refuses, nothing written), AC63 (transfer), AC64 (condition document, one live attachment, deleted one listed), AB8 (`live_balance_hash` over every `item_stock_balances` row — item, Warehouse or outlet, condition, quantity — equal before and after the S12f stages), AB1 (second run refused with the history stages); blockers `HISTORY_LINE_COLLISION`, `HISTORY_QTY_FRACTIONAL`, `HISTORY_LOCATION_UNKNOWN`, `HISTORY_TRANSFER_CONDITION` each listed by the dry run. `bun run --cwd apps/api typecheck`. See N2 | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/modules/integration/stock-document/stock-document.service.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts`, `apps/api/src/test/integration/stock-document/` | `backend-endpoint`, `backend-testing`, `backend-security-review` | S11, D14, A04 | `bun run --cwd apps/api test src/test/warehouse/warehouse.service.test.ts src/test/integration/stock-document/` with AC55 (422 issue "movement_id sudah dipakai dokumen lain" at `lines.0.movement_id` for a history key, case-insensitive) and AC56 (400 `WAREHOUSE_STOCK_ROLE_LOCKED` from one history row) red first; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/warehouse/stock-opname/` (`stock-opname.shared.ts`, `plan/plan.service.ts`, `count/count.service.ts`, `decision/decision.service.ts`), `apps/api/src/modules/application/warehouse/transfer/` (`internal/transfer.shared.ts`, `transfer.service.ts`, `internal/transfer-next-steps.shared.ts`), `apps/api/src/modules/application/warehouse/warehouse.service.ts` (the LEGACY-only type-change transfer guard, removed; BR12), `apps/api/src/test/warehouse/stock-opname/`, `apps/api/src/test/warehouse/transfer/`, `apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts`, `apps/api/src/test/fixtures/legacy-rows.ts` | `backend-endpoint`, `backend-testing` | A08, D03 | `bun run --cwd apps/api test src/test/warehouse/stock-opname/ src/test/warehouse/transfer/ src/test/arch/` with AC54 and AC65 (converted opname lines and transfer detail 200 with item SKU and name) red first and the arch allowlist of flow.md §6 (positive control: a probe reference to `finish_goods` in a module file fails the arch test); `rg -l -e "stock_domain: \"LEGACY\"" -e "=== \"LEGACY\"" apps/api/src/modules/application/warehouse apps/api/src/modules/integration` prints nothing (positive control: the same `rg` on `2997cb497` prints 3 files; the purchase payment source `LEGACY` has another meaning and stays out of scope, H5); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; security evidence file `docs/reviews/2026-12-2x-item-s12f-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/item-s12f-full-history-be` merged into the branch after the per-track CODE review; next ARC | T11 |
| T13 | fe | FE | api-client, ui | `apps/web/src/features/warehouse/stock-opname/` (the `/pic-options` service, the plan dialog, detail, list), `apps/web/src/features/warehouse/next-step.labels.ts` and `components/next-step-card.tsx` (`role` label map, AC67), `apps/web/src/test/warehouse/` (stock-opname, my-tasks, components, transfer, `next-step.labels.test.ts`) | `frontend-api-client`, `frontend-ui`, `frontend-testing` | FA02, FT02, FQ01 | First task of `fe`: `bun run --cwd apps/web typecheck` green (the N3 callers). `bun run --cwd apps/web test:logic src/test/warehouse` with the service test of `/pic-options` red first (exact call list); `bun run --cwd apps/web test:ui src/test/warehouse` (label "PJ" unchanged; AC67: the next-step card shows "oleh PJ: Ani" and "oleh Kepala Gudang" from `role`); visual: Stock Opname plan dialog and detail | T6 |
| T14 | fe | FE | ui | `apps/web/src/features/warehouse/stock-opname/components/list/columns.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`, `transfer-form.tsx`, `transfer-list-table.tsx`, `apps/web/src/test/warehouse/` | `frontend-ui`, `frontend-testing` | FA01, FQ01 | `bun run --cwd apps/web test:ui src/test/warehouse` and `test:logic src/test/warehouse` (no LEGACY case rendered); `rg -n "LEGACY" apps/web/src/features/warehouse` prints nothing (positive control: on `2997cb497` it prints the 4 files); `bun scripts/check-parity.ts --strict` after the `be` merge | T13 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web type check green; security evidence file; ledger row `self-review FE` | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/item-s12f-full-history-fe` merged after the per-track CODE review; next ARC | T15 |
| T17 | docs | ARC | docs | `docs/modules/item/release/` (README status S12f `implemented`, runbook §2 and §4 for the S12f stages and A8, flow §6 status), `docs/modules/warehouse/stock-opname/` (renamed `pic` field and route), `docs/architecture/0032-item-pre-cutover-history.md` (Accepted), `docs/prd/README.md` (S12f `qa`, Next QA), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (`/pic-options`, renamed `pic` fields) | `module-documentation` | – | Links resolve; `bun run --cwd apps/api postman:validate`; `rg -n -e "pj_account_id" -e "pj-options" docs/modules/warehouse apps/api/docs/postman` prints only history notes (positive control: before T17 it prints the API docs rows); committed before the CODE branch review | T12, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael) | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-2x-item-s12f.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB case per AC48–AC67. AC61 runs on fresh `mandalika` clones (dump 2026-12-20 or newer, runbook §6): dry run, apply, release gate in both modes 0 GAP, the items-only role sweep of every GET route without a permission error, control totals and hashes equal | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-2x-item-s12f.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR30–BR39 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-2x-item-s12f.md` → Sign-off | none (hand-off) | – | Sign-off, then `branch-finish` (push, draft PR into `staging`, one CI check), end stop to the user | T21 |

Notes:
- N0 (start gate): T4 waits until `feature/qc-back-merge-items` merges into `staging`. Then step 9 of `feature-plan`
  merges `staging` into this branch, runs the AC58 check of the port's `sj` rename (the catalog names of schema `public` on the contract test
  database after `migrate deploy`, and `rg` of `apps/api/src` without `src/test/migration/` and the two stored-result files named in README AC58, `apps/web/src`, `packages/shared/src`, `apps/api/prisma/schema.prisma`, as README AC58;
  migration SQL and migration tests keep the old names as history), reruns the `pj`
  catalog query and `rg` of data.md §10 and the LEGACY `rg`
  of flow.md §6, and updates those lists in an ARC docs commit before T4 (the port drops `qc_penyerahan` and can add
  callers).
  Result (2026-12-21, `staging` `3460ef1bc`, merge `560ba1e1d`): the `rg` passes; the catalog keeps two QC index
  attributes with `sj_`, which T4 renames (data.md §10; AC58 part 1 moves to the T4 migration test); `pj` test callers
  are 27 (N3); the LEGACY and frozen-table readers of flow.md §6 are unchanged (README Codebase findings, N0).
- N1 (rename SQL): Prisma writes DROP and ADD for each renamed field. In phase B the contract worker replaces them
  with `RENAME COLUMN` (on the table, and on each index for its attribute), `RENAME VALUE`, `RENAME CONSTRAINT`, `ALTER INDEX … RENAME`, `ALTER TRIGGER … RENAME`, and
  `ALTER FUNCTION … RENAME` plus `CREATE OR REPLACE FUNCTION` with the new column names (data.md §10). Phase B
  checks the generated SQL for any `DROP` outside data.md §9–§10.
- N2 (script stages): order and FKs of flow.md §6 (6a–6g). Hashes as `stock_key_hash`
  (`apps/api/scripts/item-migration/stage-stock.ts:159`): sorted tuples as text, md5. No `await` in a loop over rows.
- N3 (contract callers): T4 renames the `pj` fields that `apps/api/src/modules` (6 files in `warehouse/stock-opname/`),
  `apps/api/src/test` (27 files in `warehouse/`, `migration/`, `scripts/item-migration/`, `qc/internal/`, and `scripts/`), `apps/web/src/features` (9 files in
  `warehouse/stock-opname/`), and `apps/web/src/test` (8 files in `warehouse/`) use, counted on `1425db521` and recounted at N0 on `560ba1e1d`. T7 and T13 fix
  them as the first task of each track; N0 recounts them.
  Q67 (2026-12-21, after T4 `9aea8aa78`): the wire field `pj_name` and the next-step field `peran` join the contract
  (`next-step.schema.ts`); their callers are `stock-opname.shared.ts` and `transfer-next-steps.shared.ts` with the my-tasks and
  transfer next-step tests (API), and `next-step.labels.ts`, `next-step-card.tsx` with the warehouse component, stock-opname,
  and transfer tests (web). Count them with `rg -e 'pj_name' -e '\.peran' -e 'peran:' -e 'PERAN' -e 'PeranEnum'`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Mikael): `claude:sonnet` worker, instructed by the orchestrator | `feature/item-s12f-full-history` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/item-s12f.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/warehouse/stock-opname/`, `packages/shared/src/warehouse/next-step.schema.ts` and its test, `packages/shared/src/warehouse/transfer/transfer.schema.test.ts` (Q67) | `apps/web/`, other `apps/api/src/`, QC and purchase tracking (the #995 port owns them) |
| be | BE (Mikael): `claude:sonnet` worker | `feature/item-s12f-full-history-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/modules/integration/stock-document/`, `apps/api/scripts/item-migration/`, `apps/api/src/test/` except the contract migration test | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (Mikael): `claude:sonnet` worker | `feature/item-s12f-full-history-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/test/warehouse/` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s12f-full-history`, after the tracks merge | `docs/modules/`, `docs/architecture/0032-*`, `docs/prd/README.md`, Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa | QA (Mikael) | `feature/item-s12f-full-history`, after the records commit | `docs/qa/2026-12-2x-item-s12f.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user start bundle 2026-12-21). Code starts after the N0 gate
- Transport: `orca` (reviewers on the `cli` row `codex exec -s read-only`: Orca cuts long `worker_done` bodies of `gpt-6-luna`, probe 2026-12-10)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort medium (user), `CODEX_HOME=~/.codex`
- Main executor (contract): `claude:sonnet` (user: "sonnet writes, opus instructs")
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet`
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet; be run shape = Orca worker per track; fe run shape = Orca worker per track; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium` (user start bundle 2026-12-21)
- Code reviewer: `codex:gpt-6-luna` medium; fallback `agy:gemini-4-neon-high`
- Review cap: 5 per stage (Full)
- Finish: push + draft PR into `staging` + one CI check
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-22-item-s12f.md` (black box AC48–AC67 on the `mandalika` clone, white box BR30–BR39)
- Contract SHA: `f628cdbe0` (merge of `feature/item-s12f-full-history-contract`: `9aea8aa78` T4, `d1084e7db` T4 Q67 amendment)
- Fork SHA: the ARC hand-off commit after `f628cdbe0` (`docs(item): S12f contract locked`), recorded in the ledger
- Base commit: `06ecbac5d` (the contract worktree start)
- Environment per track (O3, 2026-12-21): all on 127.0.0.1:5432 and Redis 6379. The main checkout's `apps/api/.env` points at a
  remote database, so the contract track runs in its own worktree `../ERP-FLAMBOYAN-s12f-contract`, branch
  `feature/item-s12f-full-history-contract` from `06ecbac5d`, merged back with `--no-ff`.
  - contract: dev `flamboyan_s12f_contract` (REDIS_DB 12), test `flamboyan_s12f_contract_test` (REDIS_DB 13), API port 3201; `claude:sonnet` worker
  - be: dev `flamboyan_s12f_be` (REDIS_DB 14), test `flamboyan_s12f_be_test` (REDIS_DB 15), API port 3202; parallel suite on Redis 6380 indexes 1–4, after contract settles
  - fe: no database and no Redis (Vitest only)
  - O7 baseline reuses the be slot after be settles. The `claude:sonnet` Orca worker row reuses the probe of 2026-12-21 (`docs/testing/agent-transport-probes.md`, QC-New-probe)

## Hand-off 2026-12-22 (to another PC)

The user moves the work to another PC. This section holds every fact the next session needs; the scratchpad of this
session is not kept. Read it, the Ledger, and `docs/reviews/2026-12-21-item-s12f-*` first.

### State

| Branch (pushed) | Head | State |
|---|---|---|
| `feature/item-s12f-full-history` | this commit | Plan branch. Holds docs, the contract (merge `f628cdbe0`), and the settled fe track (merge `99d23526a`) |
| `feature/item-s12f-full-history-be` | `0994cb609` | be track T7–T11 done; CODE review be r1 = REVISE; **not merged** |
| `feature/item-s12f-full-history-fe` | `8979659aa` | Settled, already merged into the plan branch (pushed for traceability) |
| `feature/item-s12f-full-history-contract` | `d1084e7db` | Settled, already merged (pushed for traceability) |

- Contract SHA `f628cdbe0`; Fork SHA `54860dd38`. Base `staging` `3460ef1bc` (the #995 port, PR #1030).
- Positions: Mikael holds SA, ARC, BE, FE, QA. Mode 1 (Full execution). Roster unchanged (Execution Context).
- Orca run `run_9e6e3de340a7` belongs to the old PC; start a new run on the new PC.
- Nothing is in a PR. GitHub Actions billing may still block CI (memory, 2026-12-21 port note).

### Next steps, in order

- H1. Set up the be worktree on the new PC (`orchestrator/references/worktree-env.md`):
  `git worktree add ../ERP-FLAMBOYAN-s12f-be feature/item-s12f-full-history-be`, `bun install`, local `apps/api/.env` and
  `.env.test` with a local `DATABASE_URL` (never the remote `db.prisma.io` URL of the old main checkout), two databases
  (dev and `_test`), `env DATABASE_URL=... bunx prisma migrate deploy` on both (229 migrations), `bunx prisma generate`,
  `bun run --cwd apps/api build`. The old PC used `flamboyan_s12f_be` and `flamboyan_s12f_be_test`, REDIS_DB 14 and 15.
- H2. Fix dispatch to the be track (CODE review be r1, `docs/reviews/2026-12-21-item-s12f-be-code-r1.md`):
  - Bta3: add a legacy transfer fixture whose paired RM line has qty 2.5; the dry run lists `HISTORY_QTY_FRACTIONAL`
    (`apps/api/src/test/scripts/item-migration/history-blockers.test.ts`); fix the loader in `snapshot-history.ts` if it misses
    transfer lines.
  - L107: AC54 (`stock-opname.converted.routes.test.ts`), AC65 (`transfer.converted.routes.test.ts`), and the fractional
    condition-document test passed on their first run. Break each behavior, record the failing run, restore with
    `git apply -R`, run green.
  - Checks: the touched tests, `bun run --cwd apps/api test src/test/scripts/item-migration/`, one API typecheck with
    `NODE_OPTIONS=--max-old-space-size=8192`, a `Re-review:` line in `docs/reviews/2026-12-21-item-s12f-be-security.md`,
    `bun run check:security -- --base 54860dd38 --head HEAD`.
  - Rejected findings, no action: Bma1, Bs1, Bta1, Bta2, Btb1, Btc1.
- H3. CODE review be r2 on the fix delta (`codex:gpt-6-luna` medium, `cli` read-only, `CODEX_HOME=$HOME/.codex`, small
  slices with explicit `sed -n` ranges of 100 lines: luna medium stops unread on big slices, L557).
- H4. T12: merge `feature/item-s12f-full-history-be` into the plan branch with `git merge --no-ff` (no `-m`, L409). Then
  `bun scripts/check-parity.ts --strict` (the fe track waited for this).
- H5. ARC plan fixes before T17: the T10 Verification `rg -l -e "stock_domain: \"LEGACY\"" -e "=== \"LEGACY\""` also matches the
  purchase payment source `LEGACY` (other meaning, `purchase-order.mapper.shared.ts`, `payment-term.service.ts`): scope it to
  `apps/api/src/modules/application/warehouse` and `apps/api/src/modules/integration`; the control on `2997cb497` prints 5
  files, not 8. Done 2026-12-22: the unscoped control prints 5 files (2 purchase); the scoped control prints 3 files (`transfer-next-steps.shared.ts`,
  `transfer.service.ts`, `warehouse.service.ts`); the scoped command on the merge `9514b96f6` prints nothing. T10 Files omit `apps/api/src/modules/application/warehouse/warehouse.service.ts` (the LEGACY-only type-change
  transfer guard, removed; ITEM transfers never blocked a type change, BR12).
- H6. T17 records (ARC), T18 hand-off, then the O7 baseline (`backend-verify`, `frontend-verify` in full) and the whole-branch
  CODE review, then QA T19–T22. AC61 needs a fresh `mandalika` clone (dump 2026-12-20 or newer, runbook §6): the
  `mandalika-20261220-034501.dump` file and the two clones `flamboyan_s12_gate_a`/`_b` and role `s12_items_only` live on
  the old PC only. AC62 (backup tables 374 and 59 rows) also needs that clone.
- H7. `branch-finish`: push, draft PR into `staging`, one CI check; the user merges.

### Decisions made after the start bundle (all recorded in the README)

- Q67: next-step `peran` → `role` (`staff`, `head`, `pic`) and `pj_name` → `pic_name` (user).
- Q68: AC35 superseded by BR32/AC51; new blocker `HISTORY_CONDITION_DOCUMENT_CHECK` (ARC).
- The API error code `STOCK_OPNAME_PJ_INVALID` → `STOCK_OPNAME_PIC_INVALID` (ARC, BR36); be and fe both changed.
- N0: two QC index attributes kept `sj_` names after the port; the S12f rename migration renames them
  (`ALTER TABLE <index> RENAME COLUMN`; `ALTER INDEX ... RENAME COLUMN` is a syntax error on PostgreSQL 18.4).

### Lessons to write at close-out (`lessons-learned`)

- `CODEX_HOME` of an Orca account can expire; use `CODEX_HOME=$HOME/.codex`.
- `gpt-6-luna` at effort medium stops unread on slices above about 600 diff lines; give explicit 100-line `sed -n` ranges.
- An `rg` for `\bpj\b` misses `pj_name`; a rename inventory needs `pj_` and `Pj[A-Z]` too (Q67).
- A column rename keeps the attribute name of its index (N0).
- Sonnet workers used `sed -i` and a piped test command despite the Edit-only and L110 constraints (fe continuation, T10).
- An 8.6 GB host cannot run two Sonnet workers with the API typecheck (8 GB heap) and a full suite of another session at
  once; run one track at a time.


## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `3f86adbe4` | – | – | Copied from the SA hand-off note (S12f): every BR30–BR39 has an AC (AC48–AC66 after DESIGN r1), negative examples AC52, AC57, AC59, abuse cases AB8–AB10; no `ui.md` (no screen change). Pass |
| design | – | claude:claude-opus-5-5 | `3f86adbe4` → `493ec9268` | – | – | ADR 0032, data.md §9–§10, flow.md §6 |
| review DESIGN r1 | – | codex:gpt-6-luna medium | `493ec9268` → `e37ba648b` | `codex exec -s read-only`, 1 + 3 slices | 0 | REVISE; A1, A2, B1 accepted; B2 rejected (unread), C incomplete. `docs/reviews/2026-12-21-item-s12f-design-r1.md` |
| review DESIGN r2 | – | codex:gpt-6-luna medium | `e37ba648b` → `013724f71` | 4 slices | 0 | REVISE; AD1, B21, B22, C11, C12, C21, C22 accepted. `docs/reviews/2026-12-21-item-s12f-design-r2.md` |
| review DESIGN r3 | – | codex:gpt-6-luna medium | `013724f71` | 2 delta slices | 0 | APPROVED. `docs/reviews/2026-12-21-item-s12f-design-r3.md` |
| self-review ARC | T5 | claude:claude-opus-5-5 | `d84dd7d5d` | `feature-plan` checklist and `plan-checks.md` | – | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group has black box, white box, sign-off; BR30–BR39 and AC48–AC66 each map to T4, T7–T10, T13–T14, or T19; no two tracks share a path (contract owns the one migration test file; be owns the rest of `apps/api/src/test/`); N3 lists the contract callers by folder; every test path and script in a Verification exists on `d84dd7d5d`; no pipe in a cell. Pass |
| review PLAN r1 | – | codex:gpt-6-luna medium | `34aa030ef` → `bae5a3f77` | 2 slices | 0 | REVISE; P21 accepted, P11 rejected (PENDING fields by design). `docs/reviews/2026-12-21-item-s12f-plan-r1.md` |
| review PLAN r2 | – | codex:gpt-6-luna medium | `bae5a3f77` → `02798ae86` | 2 slices | 0 | REVISE; Q21, Q22 accepted. `docs/reviews/2026-12-21-item-s12f-plan-r2.md` |
| review PLAN r3 | – | codex:gpt-6-luna medium | `02798ae86` | 1 delta slice | 0 | APPROVED. `docs/reviews/2026-12-21-item-s12f-plan-r3.md` |
| start bundle | – | user | `360f6e116` | – | – | Module docs and plan approved; mode 1; QA final reviewer `codex:gpt-6-luna` medium; executors as Execution Context |
| scope change | – | user | `1425db521` | – | – | Q66: the QC `sj` → `delivery_note` rename moved to the #995 port (confirmed by the user in both sessions); T4, T7, T13, AC58, AC66, data.md §10 narrowed to `pj` |
| review DESIGN+PLAN r4 | – | codex:gpt-6-luna medium | `4c1d502b7` → `04ce93817` | 1 delta slice | 0 | REVISE; R41, R42 accepted. `docs/reviews/2026-12-21-item-s12f-design-plan-r4.md` |
| review DESIGN+PLAN r5 | – | codex:gpt-6-luna medium | `04ce93817` | 1 delta slice | 0 | APPROVED. `docs/reviews/2026-12-21-item-s12f-design-plan-r5.md` |
| review DESIGN+PLAN r6 | – | codex:gpt-6-luna medium | `0082c5620` | 1 delta slice | 0 | Low only (R61, fixed: full `schema.prisma` path in N0); counts as APPROVED. `docs/reviews/2026-12-21-item-s12f-design-plan-r6.md` |
| review DESIGN+PLAN r7 | – | codex:gpt-6-luna medium | `c2247ecdf` | 1 delta slice | 0 | APPROVED (AC58 excludes the two stored-result files of the #995 port). `docs/reviews/2026-12-21-item-s12f-design-plan-r7.md` |
| N0 gate | – | claude:claude-opus-5-5 (ARC) | `560ba1e1d` | – | – | Merged `staging` `3460ef1bc` (port PR #1030). AC58 `rg` pass (control 84 files); catalog: two QC index attributes keep `sj_`, moved into T4; `pj` test callers 27; LEGACY readers unchanged |
| review DESIGN+PLAN r8 | – | codex:gpt-6-luna medium | `30d9c6d0a` | 1 delta slice | 0 | APPROVED (low only); R81 rejected: `ALTER INDEX … RENAME COLUMN` is a syntax error on PostgreSQL 18.4, `ALTER TABLE <index> RENAME COLUMN` works. `docs/reviews/2026-12-21-item-s12f-design-plan-r8.md` |
| launch T4 phase A | T4 | claude:sonnet (orca) | `06ecbac5d` | – | – | Dispatch `ctx_f7b6e0c95c1e`, run `run_9e6e3de340a7`; schema.prisma only, checkpoint expected |
| report T4 phase A | T4 | claude:sonnet (orca) | `06ecbac5d` | `bunx prisma validate` 0, `bunx prisma format` 0 | – | Checkpoint: schema.prisma only, no commit. Accepted: extra FK indexes (D02), `@unique` on the receipt history link. Orchestrator wrote `20261221150000_item_s12f_history/migration.sql` with `migrate diff` (143 lines: 5 drift index drops and the `pj` DROP/ADD for phase B to remove) |
| launch T4 phase B | T4 | claude:sonnet (orca) | `06ecbac5d` + phase A tree | – | – | Dispatch `ctx_8b16a05f2357`; migrations, migration test red first, shared contract, one T4 commit |
| report T4 phase B | T4 | claude:sonnet (orca) | `9aea8aa78` (branch `-contract`) | item-s12f migration test 14 pass (RED 13 fail first); shared gate 3154 pass; check:parity 0 error; turbo typecheck errors only in N3 callers; `test:migration` folder 34 fail in old caller tests (T7) | – | Orchestrator check: both migration checksums equal on the contract dev and test databases; N0 catalog query finds no `sj_` or `pj` name. Open points: `pj_name` and `peran` (→ Q67), history tables missing from `src/test/setup.ts` (→ T7), AC62 backup-table counts need the clone (→ T19) |
| scope change | – | user | `9aea8aa78` | – | – | Q67: next-step `peran` → `role` (`staff`, `head`, `pic`) and `pj_name` → `pic_name` in S12f; T4 reopens for the contract part |
| review DESIGN+PLAN r9 | – | codex:gpt-6-luna medium | `daa0bd230` | 1 whole run (BLOCKED, cut output) + 2 slices (b retried once) | 0 | R9a1 and R9b1 (medium) rejected with evidence: planned code change, and T7 already names the transfer caller; APPROVED by disposition. `docs/reviews/2026-12-21-item-s12f-design-plan-r9.md` |
| launch T4 Q67 amendment | T4 | claude:sonnet (orca) | `c16002f59` (branch `-contract`) | – | – | Dispatch `ctx_f1a572ddb0e1`; next-step `role` and `pic_name` in `@erp/shared`, RED first |
| report T4 Q67 amendment | T4 | claude:sonnet (orca) | `d1084e7db` | next-step test RED (missing export) then 16 pass; shared gate 3158 pass; check:parity 0 error; typecheck errors only in T7/T13 callers | – | Orchestrator reran the next-step test: 16 pass. Schema is not `.strict()` (no neighbor is); `peran` fails by the missing required `role` |
| merge contract | T4 | orchestrator | `f628cdbe0` | `git merge --no-ff` | 0 | Contract SHA |
| self-review ARC (contract) | T5 | claude:claude-opus-5-5 | `f628cdbe0` | catalog query, checksums, next-step test | – | Contract matches data.md §9–§10 and Q67; both migrations equal by checksum on the contract dev and test databases; no `sj_` or `pj` catalog name; no alias; caller errors only in the T7 and T13 folders. Pass |
| hand-off ARC → BE, FE | T6 | claude:claude-opus-5-5 | this commit | – | – | PRD row S12f `contract-locked`, Next: BE, FE (Mikael). Boundary question asked after the commit `b62ffdb8e`: user chose 1 (be and fe in parallel) |
| fan-out | – | orchestrator | `54860dd38` | – | – | Worktrees `../ERP-FLAMBOYAN-s12f-be` (`-be`, dev `flamboyan_s12f_be` REDIS_DB 14, test `flamboyan_s12f_be_test` REDIS_DB 15, 229 migrations) and `../ERP-FLAMBOYAN-s12f-fe` (`-fe`, no database); API built in both |
| launch be T7 | T7 | claude:sonnet (orca) | `54860dd38` | – | – | Dispatch `ctx_3b465935f7ed`; one large task per launch (L215) |
| launch fe T13–T15 | T13, T14, T15 | claude:sonnet (orca) | `54860dd38` | – | – | Dispatch `ctx_36c23e569833`; up to the security checkpoint |
| report fe T13–T15 | T13, T14, T15 | claude:sonnet (orca) | `e0446c18a` | typecheck 0; test:logic warehouse 1145 pass; test:ui warehouse 1038 pass (RED 6 fail first); LEGACY `rg` empty (control on `2997cb497`: 6 files); check:parity 0; check:security PASS | 0 | Checkpoint at the security row, no finding. Orchestrator reran next-step labels and service tests: 11 pass. Open: error code `STOCK_OPNAME_PJ_INVALID` (renamed by be T7 note, then fe) |
| review CODE fe r1 | T13, T14 | codex:gpt-6-luna medium | `e0446c18a` | 3 slices | 0 | REVISE: Fc2 (medium, deleted LEGACY tests without a negative replacement) and Fc1 (low) accepted. `docs/reviews/2026-12-21-item-s12f-fe-code-r1.md` |
| note be T7 | T7 | orchestrator | – | – | – | Sent to `ctx_3b465935f7ed`: rename the API error code `STOCK_OPNAME_PJ_INVALID` → `STOCK_OPNAME_PIC_INVALID` (BR36) |
| report be T7 | T7 | claude:sonnet (orca) | `d65369644` | typecheck 0; scoped suite 2022 pass (1 fail fixed, rerun 38 pass); test:migration 1195 pass, 1 hook timeout in the QC penyerahan test that passes alone | 0 | Orchestrator: route test 47 pass, API typecheck 0, no `pj` name in product code (comments and Indonesian texts keep "PJ"). Accepted low: local test names `pj`, `pjId` stay. Worker read the skills only in part (spec asks the full SKILL.md; repeated in the T8 spec) |
| launch be T8 | T8 | claude:sonnet (orca) | `d65369644` | – | – | Dispatch `ctx_890af95af3bc`; S12f history stages, red first |
| launch fe continuation | T13, T14 | claude:sonnet (orca) | `e0446c18a` | – | – | Dispatch `ctx_95e23f95b915`; Fc2, Fc1, error code `STOCK_OPNAME_PIC_INVALID`, final track checks |
| report fe continuation | T13, T14 | claude:sonnet (orca) | `273310e76`, `8979659aa` | web gate 0 (6515 tests); test:ui warehouse 1042 pass (6 load timeouts in a concurrent run, 64/64 alone); verify-greps 0; check:parity 0; check:security PASS | 0 | RED: plan dialog 1 of 19 fail first; four negative LEGACY tests fail when the old branch returns. Process deviation: the worker used `sed -i` on test files against the Edit-only rule; orchestrator read the diff. Orchestrator reran plan-dialog and transfer-list tests: 45 pass |
| review CODE fe r2 | T13, T14 | codex:gpt-6-luna medium | `273310e76` | 1 delta slice | 0 | APPROVED. `docs/reviews/2026-12-21-item-s12f-fe-code-r2.md` |
| self-review FE | T15 | claude:claude-opus-5-5 | `8979659aa` | – | – | frontend-security-review evidence PASS (no finding); affected tests and web typecheck green; CODE review APPROVED. Pass |
| merge fe (hand-off FE → ARC) | T16 | orchestrator | `99d23526a` | `git merge --no-ff` | 0 | `check:parity --strict` waits for the be merge |
| report be T8 | T8 | claude:sonnet (orca) | `e121e1128` | item-migration folder 289 pass (RED 19 of 23 fail first); typecheck 0 | 0 | Decisions: (a) AC35 and the total `legacy_document_lines_frozen` changed for BR32 → Q68; (b) a Trash item snapshot at an unknown location is `HISTORY_LOCATION_UNKNOWN` (BR31); (c) opname and transfer conversion in one CTE statement (composite FK ON UPDATE RESTRICT); (d) a condition-document CHECK gap → new blocker `HISTORY_CONDITION_DOCUMENT_CHECK` (Q68); (e) no test for `HISTORY_QTY_FRACTIONAL` on a condition document → fix dispatch. Host load above 100 from another workspace's tsc |
| launch be T8 fix + T9 | T8, T9 | claude:sonnet (orca) | `31b8f92b0` | – | – | Dispatch `ctx_35d7f0c93227`; blocker `HISTORY_CONDITION_DOCUMENT_CHECK` and fractional test (Q68), then T9 (AC55, AC56). Orchestrator reran the T8 tests: 23 pass |
| report be T8 fix + T9 | T8, T9 | claude:sonnet (orca) | `6b13b3ac7`, `0fb76c83e` | item-migration folder 294 pass; warehouse service and stock-document 94 pass; typecheck 0 (8192 heap) | 0 | The host slept mid-run (API error); orchestrator sent a resume note. RED: 3 new blocker tests, AC55, AC56, BR34 inverse test. The fractional condition-document test was written after the code and passed first (no break-restore run). Legacy CHECK `stock_condition_documents_no_return_check` makes every legacy outlet document a blocker. Orchestrator reran T9 tests: 94 pass |
| launch be T10 + T11 | T10, T11 | claude:sonnet (orca) | `0fb76c83e` | – | – | Dispatch `ctx_7334dc54c145`; LEGACY readers removed, arch allowlist, then the security row |
| report be T10 + T11 | T10, T11 | claude:sonnet (orca) | `dfbeb7b85`, `bf6647f2e`, `0994cb609` | stock-opname 242 pass; transfer 497 pass; warehouse and arch 377 pass; arch alone 128 pass; combined Verification run 866 pass, 1 arch timeout (AC28, 67.8 s, passes alone); typecheck 0; check:conventions 0; check:security PASS | 0 | RED: arch test (allowlist narrowed). AC54 and AC65 route tests passed first (ITEM path existed; no break-restore run). `warehouse.service.ts` lost the LEGACY-only type-change transfer guard: orchestrator read the old code, it filtered `stock_domain: "LEGACY"` only, ITEM transfers never blocked a type change (BR12), so no rule is lost. Plan gaps for ARC: T10 `rg` also matches the purchase payment source `LEGACY` (other meaning); T10 Files omit `warehouse.service.ts`. Process deviations: one `sed -i`, one piped test command (L110). Host: another session runs a full serial API suite |
| pause | – | orchestrator | `0994cb609` (branch `-be`) | – | – | Stopped at a safe point: the orchestrator default after the user said the run is too slow and heavy; the user did not answer the stop-or-continue question: be settled to its security checkpoint, not merged, nothing pushed. Next: CODE review be, merge be, `check:parity --strict`, T17 records, QA T19–T22, finish |
| review CODE be r1 | T7–T11 | codex:gpt-6-luna medium | `0994cb609` | 6 slices | 0 | REVISE: Bta3 accepted plus the L107 break-restore proofs; Bma1, Bs1, Bta1, Bta2, Btb1, Btc1 rejected with evidence. `docs/reviews/2026-12-21-item-s12f-be-code-r1.md` |
| launch be fix (stopped) | – | claude:sonnet (orca) | `0994cb609` | – | – | Dispatch `ctx_90402d56ef56` stopped before any edit (hand-off to another PC); the be worktree stays clean. The fix is hand-off H2 |
| hand-off | – | orchestrator | this commit | `git push` | – | User moves the work to another PC; all four S12f branches pushed; next steps H1–H7 |
| resume (new PC) | – | claude:claude-opus-5-5 (inline) | `657eb314c` | H1: Orca worktree `item-s12f-be`, `bun install`, `migrate deploy` on `flamboyan_s12f_be` and `flamboyan_s12f_be_test` (229 migrations), `prisma generate`; Redis 6383 | 0 | User: QC bugfix first, then S12f; stop at H6 for the fresh `mandalika` dump |
| fix be (H2) | Bta3 | claude:claude-opus-5-5 (inline) | `0994cb609` → `a53bcde4f` | `bun run test src/test/scripts/item-migration/history-blockers.test.ts` | 1 → 0 | RED: the new transfer test, dry run exit 0 and no blocker (`loadHistoryFractional` read no transfer line). GREEN: 15 pass, 0 fail. Loader reads every transfer counter |
| break-restore (H2) | L107 | claude:claude-opus-5-5 (inline) | `a53bcde4f` | AC54 `''::text AS name` in `plan.service.ts`; AC65 `name: ""` in `transfer.shared.ts`; condition-document fractional `WHERE false` in `snapshot-history.ts`; each `git apply -R` | 1 → 0 | Each broken run 0 pass, 1 fail; each restored run 1 pass, 0 fail; worktree clean after |
| verify be (H2) | – | claude:claude-opus-5-5 (inline) | `a53bcde4f` | `bun run --cwd apps/api test src/test/scripts/item-migration/`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run check:security -- --base 54860dd38 --head HEAD` | 0 | 295 pass, 0 fail; tsc exit 0; PASS (100 changed files, 2 security scopes); `Re-review:` line in the be security file |
| review CODE be r2 | Bta3, L107 | codex:gpt-6-luna medium | `a53bcde4f` | `codex exec -s read-only`, one delta slice (81 lines) | 0 | APPROVED, no findings. `docs/reviews/2026-12-21-item-s12f-be-code-r2.md` |
| merge be (H4) | T12 | claude:claude-opus-5-5 (inline) | `657eb314c` + `983b6059e` → `9514b96f6` | `git merge --no-ff --no-edit feature/item-s12f-full-history-be`; `bun scripts/check-parity.ts --strict` | 0 | Merge clean; parity 0 error, 0 warn |
| ARC plan fix (H5) | T10 | claude:claude-opus-5-5 (inline) | `9514b96f6` | `git grep -l` of the T10 patterns on `2997cb497` and on the merge | 0 | Unscoped control 5 files (2 purchase, other meaning); scoped control 3 files; scoped on the merge: none. T10 Verification and Files updated |
| self-review BE | T7–T11 | claude:claude-opus-5-5 (inline) | `983b6059e` | `backend-testing` and `backend-security-review` checklists over the be track and the H2 fix | 0 | Every BR30–BR35 and BR34 reader has a test that failed first or a break-restore run (L107); no test skipped or weakened; security evidence PASS with the `Re-review:` line; CODE be r2 APPROVED. Pass |
| hand-off BE → ARC | T12 | claude:claude-opus-5-5 (inline) | `9514b96f6` | – | – | be merged (`--no-ff`); boundary question answered by the user instruction "lanjutkan S12f H6 tanpa dump dulu" (2026-12-22): continue as ARC, then QA |
| records | T17 | claude:claude-opus-5-5 (inline) | `9514b96f6` → `c6a308e47` | `bun run --cwd apps/api postman:validate`; `rg -n -e "pj_account_id" -e "pj-options" docs/modules/warehouse apps/api/docs/postman`; link check of the changed Markdown files | 0 | JSON valid; rg none (positive control before T17: 13 hits in 5 files); links resolve (8 broken S12e plan links of BR22–BR29 fixed). ADR 0032 was already Accepted. PRD row `qa`, Next QA |
| self-review ARC | T17 | claude:claude-opus-5-5 (inline) | `c6a308e47` | `module-documentation` checklist | – | README status and BR30–BR39 `implemented`; flow §6 Implemented; runbook §2 (history blockers, A8 check) and §4 (writers stay stopped, history totals and `live_balance_hash`); renamed wire names match `packages/shared/src/warehouse/`. Pass |
| hand-off ARC → QA | T18 | claude:claude-opus-5-5 (inline) | `c6a308e47` | – | – | Records commit `c6a308e47`; next QA (Mikael, this session, same user instruction). AC61 and AC62 wait for a fresh `mandalika` dump (user) |
| review CODE branch r1 | T18 | codex:gpt-6-luna medium | `92763e461` | `codex exec -s read-only`, 18 slices (L557 100-line reads; `apicodea` and `apicodeb` split after BLOCKED coverage reruns) | 0 | 11 REVISE findings, each rejected with evidence or closed as no defect (dispositions in `docs/reviews/2026-12-22-item-s12f-code-branch.md`); no lesson (rejected findings, no code change) |
| QA black box and white box | T18 | claude:claude-opus-5-5 (inline) | `92763e461` | QA rows BB1–BB25 and WB1–WB10 from the module docs (L613) | – | Q1 medium (verify red, below) and Q2 low (AC67 had no API test for `role` `head`). Both returned to BE |
| verify O7 r1 | T18 | claude:claude-opus-5-5 (inline) | `92763e461` | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` | 1 | 12668 pass, 1 fail: `item-stock-ledger.test.ts` LEGACY opname case resolved; T10 changed `createPlanRow` outside its Verification folders (QA Q1, L618) |
| fix QA Q1 (BE) | T10 | claude:claude-opus-5-5 (inline) | `d4f450026` | `bun run --cwd apps/api test src/test/lib/item-stock-ledger.test.ts src/test/warehouse/stock/ src/test/warehouse/stock-opname/`; API typecheck | 1 → 0 | `createLegacyPlanRow` in the stock-opname fixtures, used by the 4 LEGACY cases; 404 pass, 0 fail; tsc 0. L618 |
| review CODE branch r2 | Q1 | codex:gpt-6-luna medium | `d4f450026` | one delta slice | 0 | APPROVED, no findings |
| fix QA Q2 (BE) | T11 | claude:claude-opus-5-5 (inline) | `0fc0a2b56` | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.my-tasks.service.test.ts`; break-restore (L107): `APPROVE_RECEIPT` role `staff` | 0 | New AC67 case; broken 0 pass 1 fail, restored 22 pass 0 fail. Passed first run, so break-restore; no lesson |
| review CODE branch r3 | Q2 | codex:gpt-6-luna medium | `0fc0a2b56` | one delta slice (23 lines) | 0 | APPROVED, no findings |
| verify O7 r2 | T18 | claude:claude-opus-5-5 (inline) | `0fc0a2b56` | `backend-verify`, web `gate`, web `test:ui`, and `test:migration` (own DB `flamboyan_s12f_mig_test`, Redis 6383 DB 5), all at the same time | 1 | Web gate TS6133 (`locked` in `transfer.service.ts`, S12f; `lineItemFields` in `tracking.service.ts`, already on `staging`), L619. Load timeouts outside the branch: API 3, `test:ui` 1, `test:migration` 11, L620 |
| fix web typecheck (BE) | T11 | claude:claude-opus-5-5 (inline) | `1280a7018` | `bunx tsc --noEmit -p apps/web/tsconfig.json` | 2 → 0 | Removed the unused `locked` parameter (6 sites) and the unused `lineItemFields` import; no behavior change. L619 |
| review CODE branch r4 | – | codex:gpt-6-luna medium | `1280a7018` | one delta slice (70 lines) | 0 | APPROVED, no findings (record round 4) |
| verify O7 | T18 | claude:claude-opus-5-5 (inline) | `1280a7018` | `NODE_OPTIONS=--max-old-space-size=8192 bun .agents/skills/backend-verify/scripts/backend-verify.ts` beside web `gate` then `test:ui`; then `test:migration` alone; AC58 `rg` and T17 `rg` | 0 | backend-verify all 11 steps ✅ (bun, prisma, migrate, conventions, arch, typecheck, shared, test 12670 pass 0 fail, parity, web, security); web gate 0 error 6 warn (F003 outside the branch); `test:ui` 439 files, 5678 pass; `test:migration` 1195 pass 0 fail; both `rg` exit 1 (no hit) |
| QA report | T18 | claude:claude-opus-5-5 (inline) | `1280a7018` | – | – | `docs/qa/2026-12-22-item-s12f.md`: Result PENDING. AC61 and the clone part of AC62 (BB15, BB17) and WB10 wait for a fresh `mandalika` dump (user). Every other row PASS; Q1 and Q2 fixed |
| lessons | – | claude:claude-opus-5-5 (inline) | `1280a7018` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | L618–L620 new. L617 is skipped: PR #1036 (`bugfix/qc-back-merge-s3-spy-restore`) holds it. Fold due: 58 active lessons |
| plan-gate | – | claude:claude-opus-5-5 (inline) | `f62a56834` | `bun run check:plan-gate`; `bun scripts/check-commit-msg.ts`; `check:golden`; `check:positions`; `check-protected-branch.ts --base staging`; `check-parity.ts --strict`; `check:bun` | 1 | plan-gate: `e37ba64` (DESIGN r1 fixes, pushed) added one Codex probe row to `docs/testing/agent-transport-probes.md` before the plan approval. No product path; not rewritten (no force-push). CI does not run plan-gate. L621. Every other check exit 0 (commit-msg 60 ok, length warnings only) |
| QA clone | T19 | claude:claude-opus-5-5 (inline) | `4492cf376` | `pg_restore` of `mandalika-20261222-034501.dump` into `flamboyan_s12_gate_a`/`_b`; `prisma migrate deploy` on B; `item:migrate` dry run without and with the mapping, then `--apply --confirm-db flamboyan_s12_gate_b` | 1 → 0 | First copy of the dump cut (`end of file`, 124 of 142 data tables), clones dropped (L623); second copy complete. Dry run: the 17 known blockers, no S12f history blocker; with the 17-row QA mapping: none. Apply: 95 of 95 control totals equal; `finish_goods` 374 and backup 59 rows kept (AC62) |
| QA gate | T19 | claude:claude-opus-5-5 (inline) | `4492cf376` | side A `main` `3a20e5205` :3101 (8 `PAIR` steps, 8 × 200), side B :3102; `item:gate export` and `compare --mapping` in PERCENTAGE + FG Forecast and MODEL + RM Issuance; settings restored | 1 → 0 | First export failed: the clone token email `qa-clone@localhost` failed the job payload email check; new token. Both modes 0 GAP; rule `ID1` removed 0 rows. No lesson (QA harness input) |
| QA sweep | T19 | claude:claude-opus-5-5 (inline) | `4492cf376` | role `s12f_items_only` (all grants except the 17 `FROZEN_TABLES`); this branch :3103 under the role; GET sweep of 252 routes; 68 history reader calls against :3102 | 0 | Control: `raw_materials` permission denied, `items` 756. Round 2: 200 ×177, no 5xx, 69 routes not reachable with clone data (listed by reason in BB15); history readers same body 68 of 68; 42501 in the log: 0. One rerun after HTTP 429 (rate limit) with a delay; no lesson |
| QA final review | T21 | codex:gpt-6-luna high | `4492cf376` + report | `codex exec -s read-only`, r1–r3 | 0 | r1 REVISE QF1 (sweep claim, accepted, L622), r2 REVISE QF2 (counts, accepted), r3 APPROVED ([record](../reviews/2026-12-22-item-s12f-qa-final.md)) |
| self-review QA | T21 | claude:claude-opus-5-5 (inline) | – | `docs/qa/README.md` checklist | – | One BB row per AC48–AC67 and one WB row per BR30–BR39, every row PASS; expected results from the module docs (L613); findings Q1–Q3 fixed; no secret or production value in the report except row counts and hashes. Pass |
| sign-off | T22 | claude:claude-opus-5-5 (inline) | – | – | – | QA report Result PASS, signed Mikael 2026-12-22. Next: PR #1048 ready for review |
| review r5 | – | codex:gpt-6-luna high | `b7c74241b` | delta `1280a7018..b7c74241b` (docs only), `codex exec -s read-only` | 0 | APPROVED, no findings ([record](../reviews/2026-12-22-item-s12f-code-branch.md#round-5-delta-1280a7018b7c74241b)); Manual merge rule item 3 failed on the lessons and the plan link after r4; no lesson (the rule already states it) |
| integration | – | claude:claude-opus-5-5 (inline) | trial `staging` + #1036 + `b7c74241b` | API gate, web gate, API suite, `test:ui`, lessons check, parity | 0 | lessons index conflict with #1036 (L617), both sides kept; API 12672 pass, `test:ui` 5678 pass; all exit 0 |
