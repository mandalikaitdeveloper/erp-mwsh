# Plan: item S12d — contract migration (release 2)

Date: 2026-12-22 · Branch: a new `feature/item-s12d-contract` from `staging`, created after the build gate (not
`feature/item-s12d-followups`) · Tier: Full
Modules: [item release](../modules/item/release/README.md) BR17, AC28, AC29, AC68–AC70;
[data.md §7](../modules/item/release/data.md#7-contract-migration-s12d-br17); [ADR 0031](../architecture/0031-item-release-migration.md) item 5;
[ADR 0032](../architecture/0032-item-pre-cutover-history.md)

**Build gate.** Do not start this plan before both hold:
1. Release 1 (`staging` → `main`, with S12a–S12f) is deployed and stable on every production deployment.
2. The user signs off release 1 in writing (BR17, Q15). Record the date and the words in the ledger.

Written on `feature/item-s12d-followups` (master plan a, T8). Its start bundle is asked on the new branch.

## Change brief

S12d drops the old FG and RM keys of every ADR 0029 table after release 1, per BR17 as rewritten on 2026-12-22 (Q69,
Q70): every dual-key table loses `fg_id`, `rm_id`, `raw_material_id`, `anchor_rm_id`, and `reference_fg_id`;
`stock_opname_items` also loses `entity_type` and `entity_id`; `item_id` and `item_type` become NOT NULL everywhere; the
pair triggers, the pair function, `raw_materials.paired_fg_id`, and `finish_goods.count_fg_stock_in_rm_planning` go. A
`DO` block refuses the run when any row still needs an old key (data.md §7 step 1). The readers and `@erp/shared` drop the
old-row filter (35 API files on `staging` `92821e287`). Non-goals: the drop of the legacy tables, the two backup tables,
the `stock_domain` columns, and `purchase_receipt_items.stock_movement_id` (Q70: a separate job with its own sign-off).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | – | Ready 2026-12-22 (release README, S12d update) | ARC |
| ARC | Mikael | T1–T4, T10 | Inventory committed; contract migration committed and deployed on the track databases | BE; QA after records |
| BE | Mikael | T5–T9 | Migration tests (AC28, AC29, AC68–AC70) green; old-row filters removed; API tests and typecheck green | ARC |
| FE | n/a | – | no screen change | – |
| QA | Mikael | T11–T14 | QA report PASS on a production clone rehearsal | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | design | `docs/modules/item/release/data.md` §7 (inventory table) | `backend-database` | D01, D13 | Inventory from `information_schema.columns`, `pg_constraint`, `pg_indexes`, `pg_trigger` of a database at the S12d base: every old key column, CHECK, FK, unique key, index, and trigger, one row each, with its table | – |
| T2 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: every inventory row maps to a step of T3 | T1 |
| T3 | contract | ARC | migration | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_item_s12d_contract/migration.sql` | `backend-database` | D01, D11, D13 | From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the T6 and T7 callers. The migration tests are T5 (BE owns `apps/api/src/test/`) | T2 |
| T4 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA, next BE | T3 |
| T5 | be | BE | tests | `apps/api/src/test/migration/item-s12d-contract.migration.test.ts` (new; replay helper `qc-migration-replay.ts` `createReplayDatabase`), the existing migration tests of N1 | `backend-database`, `backend-testing` | D01, D13, T01 | Written against the replayed state before the migration, run against the real T3 file: AC28 (one `forecasts` row with `item_id` NULL → abort, nothing dropped); AC70 twice (one LEGACY `stock_opname_items` row, then one LEGACY `stock_transfer_items` row → abort, no column dropped); AC29 and AC68 (old key columns gone on both stock line tables and every ADR 0029 table, `item_id` NOT NULL, triggers and function gone); AC69 (legacy tables, `stock_domain`, and the backup-table names untouched). N1: each existing test that asserts a dropped object on the migrated test database moves to the replay helper or drops that assertion, with the rule it proved named in the ledger (L234). `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api typecheck` | T4 |
| T6 | be | BE | service | the 35 API files with `item_id: { not: null }` or `item_id IS NOT NULL` (list from `rg -l` at T3), their tests | `backend-database`, `backend-testing` | D03, A04 | `rg -n -e "item_id: \{ not: null \}" -e "item_id IS NOT NULL" apps/api/src/modules` has no match (positive control: `rg -n "item_id" apps/api/src/modules/application/item/item.service.ts`); affected tests and `bun run --cwd apps/api typecheck` green | T4 |
| T7 | be | BE | tests | `apps/api/src/test/fixtures/legacy-rows.ts` and its OLD-ROW and FK-GUARD users | `backend-testing` | T01 | Fixtures no longer write old key columns; `bun run --cwd apps/api test` green | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE` | T5, T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | Track merged, next ARC | T8 |
| T10 | docs | ARC | docs | `docs/modules/item/release/` (BR17 `implemented`, runbook release 2 section), `docs/prd/README.md` | `module-documentation` | – | BR17 status `implemented`; runbook names the release 2 steps (backup, `migrate deploy`, gate rerun) | T9 |
| T11 | qa | QA | black box | `docs/qa/<date>-item-s12d.md` → Black box | `backend-testing` | – | AC28, AC29, AC68–AC70 on a fresh production clone of each deployment (read-only dump, `production-db` rules: never reset, `migrate deploy` only) | T10 |
| T12 | qa | QA | white box | `docs/qa/<date>-item-s12d.md` → White box | `backend-security-review`, `backend-code-review` | – | WB row for BR17; release gate 0 GAP after the migration on each clone; CODE branch review `APPROVED` | T10 |
| T13 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T11, T12 |
| T14 | qa | QA | hand-off | `docs/qa/<date>-item-s12d.md` → Sign-off | none (hand-off) | – | QA sign-off, `branch-finish`, end stop | T13 |

Notes:
- N1 (T5, L148): 32 files under `apps/api/src/test/migration/` name an object that T3 drops (`rg -l -e "identity_check"
  -e "paired_fg_id" -e "count_fg_stock_in_rm_planning" -e '"fg_id"' -e '"rm_id"' -e '"entity_type"' -e "anchor_rm_id"
  -e "reference_fg_id" -e '"raw_material_id"' apps/api/src/test/migration`, at `504e0ec51`). A test that replays the
  migrations up to an earlier folder (`createReplayDatabase`) is not affected. A test that reads the migrated test database
  is: for example `item-stock-s7c2.migration.test.ts:348` and `:394` and `item-stock-s7c1.migration.test.ts:195` list the
  exact constraints of the two stock line tables. T5 rebuilds the list at its start and classifies every file.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC | `feature/item-s12d-contract` | `apps/api/prisma/` | `apps/web/`, `apps/api/src/` |
| be | BE | `feature/item-s12d-contract-be` | `apps/api/src/modules/`, `apps/api/src/test/` (the T5 migration test included) | `apps/web/`, `apps/api/prisma/` |
| docs | ARC | `feature/item-s12d-contract` | `docs/modules/item/release/`, `docs/prd/README.md` | `apps/`, `packages/` |
| qa | QA | `feature/item-s12d-contract` | `docs/qa/`, `docs/reviews/`, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `PENDING`
- Orchestrator: `PENDING`
- Doc author: `PENDING`
- Doc reviewer: `PENDING`
- Main executor: `PENDING`
- Parallel executors: `be = PENDING; fe = none`
- Code reviewer: `PENDING`
- Review cap: `PENDING`
- Finish: `PENDING`
- GitHub tracking: `PENDING`
- Team mode: `PENDING` (read `docs/team.md` at the PR base when the plan starts)
- Positions: `SA=PENDING; ARC=PENDING; BE=PENDING; FE=n/a; QA=PENDING`
- QA report: `PENDING` (`docs/qa/<date>-item-s12d.md`)
- Build gate: `PENDING` (release 1 sign-off date and words)
- Contract SHA: `PENDING`
- Fork SHA: `PENDING`
- Base commit: `PENDING`
- Environment per track: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
