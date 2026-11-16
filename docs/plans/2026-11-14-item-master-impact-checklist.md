# Item master — impact checklist

Status: implemented on the branch (T25, 2026-11-16). Branch: `feature/item-master`. Tier: Full.
Coverage evidence moved to the plan: the [Coverage table](2026-11-15-item-master.md#coverage-of-the-module-docs-l007) maps every `IM-*` rule to its task, and the [ledger](2026-11-15-item-master.md#ledger) holds the evidence per task. The boxes below are not ticked one by one: no report maps each box to a command. Read them as the original coverage list.
Owner of this file: the orchestrator. Workers tick boxes only through their task reports.

This file lists every module that the item master change touches. For each module, it states
what to check before the change and the work checklist with its done condition. `feature-plan`
turns the work items into tasks. The module docs (`feature-design`) own the rules; this file
owns the coverage.

## 0. How to use this file

1. Do not start a work item before its module **Check** items are ticked.
2. Tick a box only with evidence after it: a commit SHA, a test name, or a query result.
   Example: `- [x] IM-INV-FG-W03 — a1b2c3d, test "creates an item with the sellable role"`.
3. A module is done only when all its boxes are ticked and its **Done when** line passes.
4. A box that does not apply gets `n/a` and one sentence with the reason. Never delete a box.
5. A new finding during the work becomes a new box in the same module. Do not fix it silently.
6. The phase gate in §2 runs at the contract SHA (plan T20, end of the serial backend track), at the end of the frontend track, and at integration. Inside the backend track, slices prove progress with their own tests (plan N1). Production gets one release (K10).

## 1. Scope and fixed constraints

| ID | Constraint | Source |
|---|---|---|
| K1 | Do not drop or rename the existing tables: `finish_goods`, `raw_materials`, `finish_good_categories`, `raw_mat_categories`, `fg_stocks`, `rm_stocks`, `fg_issuances`, `rm_issuances`, and their columns | User, 2026-11-14 |
| K2 | One master `items`, plus role tables `finish_good_details` (sellable) and `raw_material_details` (purchasable). A role = a row in its role table. No role flag columns on `items` | D1, schema-design §1.4 |
| K3 | Every quantity is `Decimal(18,2)`. The ledger checks whole numbers for every item with the FG role (IM9) | D2, D6 |
| K4 | `ItemStatus` = `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` on `items`. Map `PENDING` → `ACTIVE`, `FAVOURITE` → `ACTIVE` | D12 |
| K5 | Reuse the old FG and RM UUIDs as `items.id`. Child FK columns keep their names (`fg_id`, `rm_id`); only the FK target moves | D5 |
| K6 | `HOLD` only for an item with the purchasable role. The ledger checks it under the item row lock | D4 |
| K7 | Negative balance by location (integration outlet), not by role | D7 |
| K8 | `items` is a new soft-delete table: partial active indexes, `items_archive`, retention job | D8, D11 rule 5–7 |
| K9 | After the release, the old tables are frozen read-only history. No code writes them. `items` and the new tables are the only source of truth. No dual write, no sync | Q1 = A, user, 2026-11-14 |
| K10 | P1–P4 are implementation and review slices on the branch. Production gets one atomic release: API and worker stopped, backfill, reconciliation, new build started | User, review r1 F1, 2026-11-14 |
| K11 | Role removal is soft (`removed_at`); `item_legacy_refs` maps every old FG and RM id and slug | User, review r1 F17; review r1 F14 |

Open decisions that block a phase:

| ID | Question | Blocks |
|---|---|---|
| Q1 | Role of the old tables after the cutover (K1) — **decided: frozen read-only history (K9)** | — |
| Q2 | **Decided:** `A10M-GOR`, `A10M-HOL` = the same item (merge into one item with both roles). `KA-0.4MM` FG = a wrong record; the user deletes it before the migration, and the RM `KA-0.4MM` stays. Its 28 `fg_issuances` rows are not migrated; they stay only in the frozen old table | — |
| Q3 | **Decided:** the 4 overlaps are an import error (`KTB-GOR`, `KTB-HOL`, `KTB-NO1`, `KTB-OTB`, Pusat SBY, GOOD, 2026-08, both written 2026-10-21). The FG balance is correct; the RM balance of these 4 keys is not migrated | — |
| Q4 | **Decided:** keep the response shape through an adapter; a fixture baseline proves it | — |
| Q5 | **Decided:** keep the keys per role: `inventory:fg*` = sellable role, `inventory:rm*` = purchasable role. No role remap | — |
| Q6 | **Decided:** two menus (FG, RM) as role filters on `items`; a dual-role item is one row in both menus | — |

Migration preconditions (the backfill stops with an error when one fails):
- [ ] IM-MIG-P01 — No two active FG and RM rows share a code unless they are a pair (Q2)
- [ ] IM-MIG-P02 — Pair stock overlaps: the 5 Q3 keys take the FG balance; any other overlap is summed and listed in the run log (BF-P2, user decision 2026-11-15)
- [ ] IM-MIG-P06 — `A10M-GOR` and `A10M-HOL` are paired in the app before the release (BF-P1)
- [ ] IM-MIG-P05 — BF-P8 (role invariants), BF-P9 (slug versus legacy slug), BF-P10 (open Prodev members FG-only), and BF-P11 (no fractional open PO or QC obligation on an FG-role item) pass
- [ ] IM-MIG-P03 — FG `KA-0.4MM` is soft-deleted before the backfill. The backfill skips this one record and its issuances (Q2). Other soft-deleted FG and RM rows migrate as soft-deleted items, because child rows still reference them
- [ ] IM-MIG-P04 — FG `KA-0.4MM` has no child row other than `fg_issuances` (recipe, forecast, param, safety stock, prodev, QC handover); otherwise stop and ask

## 2. Phases and phase gates

| Phase | Content | Modules (sections) |
|---|---|---|
| P1 | `items`, role tables, `item_categories`, `ItemStatus`, master CRUD, imports, sheet sync | §3, §4.1–§4.4, §4.9, §5 |
| P2 | `item_stocks`, `item_issuances`, `stock_movements.item_id`, ledger, stock condition | §4.5–§4.8, §4.20 |
| P3 | Forecast, recipe, RM recommendation, discontinue, settings | §4.10–§4.14 |
| P4 | Prodev, purchase, QC, outlet, integration, warehouse, suppliers, reports | §4.15–§4.19, §4.21–§4.22 |
| P5 | Confirm no code writes the old tables (K9). No drop (K1). Remove the pairing code paths | §4.3, §6 |

Freeze check per phase (K9):
- [ ] IM-FRZ-W01 — After each phase, grep proves no write (`create`, `update`, `upsert`, `delete`, raw `INSERT`/`UPDATE`/`DELETE`) to that phase's old tables
- [ ] IM-FRZ-W02 — A convention or arch test fails on a new write to an old table

Phase gate (run from the repo root, output seen in the session):

- [ ] `bun run check:bun`
- [ ] `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`
- [ ] `bun run --cwd packages/shared gate`
- [ ] `bun run --cwd apps/api test`
- [ ] `bun run --cwd apps/api test:migration`
- [ ] `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`
- [ ] `bun run --cwd apps/web test:ui`
- [ ] `bun scripts/check-parity.ts --strict`
- [ ] `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`
- [ ] Reconciliation queries of §6 return the expected counts on a copy of production

## 3. Cross-cutting

### 3.1 Prisma schema and migrations (`apps/api/prisma/`)

Check:
- [ ] IM-DB-C01 — List every model with an FK to `FinishGood` or `RawMaterial` (27 models today) and confirm each one in §4
- [ ] IM-DB-C02 — List every CHECK constraint on `fg_stocks`, `rm_stocks`, `fg_issuances`, `stock_movements`, `stock_condition_documents` from the migrations
- [ ] IM-DB-C03 — Confirm the FK graph of `docs/modules/inventory/item-master/data.md#fk-graph`: the composite chains (`qc_incoming_items`, `qc_lots` via `purchase_order_items`; `prodev_forecasts`, `prodev_sales_copies` via the Prodev member) and the two sync-log columns without an FK
- [ ] IM-DB-C04 — Grep each new invariant column in `scripts/`, seeds, and test fixtures (L137)

Work:
- [ ] IM-DB-W01 — Models `Item`, `FinishGoodDetail`, `RawMaterialDetail`, `ItemCategory`, enum `ItemStatus` (P1)
- [ ] IM-DB-W02 — `items_archive` and its retention job (K8) (P1)
- [ ] IM-DB-W03 — Backfill migration: FG and RM → `items` with reused UUIDs, pairs merged per Q2 (P1)
- [ ] IM-DB-W04 — Category backfill: 12 FG + 20 RM categories → `item_categories` with a remap of the Int ids (P1)
- [ ] IM-DB-W05 — Models `ItemStock`, `ItemIssuance`; `stock_movements.item_id` with an FK (P2)
- [ ] IM-DB-W06 — Stock and issuance backfill per Q3 (P2)
- [ ] IM-DB-W07 — Move each child FK target to the role table, column names unchanged (K5) (P3, P4)
- [ ] IM-DB-W08 — Named CHECK constraints: `item_stocks` quantity rule (K7), `item_issuances.qty >= 0`, non-blank `items.sku` and `items.name` (L131)
- [ ] IM-DB-W09 — Read every generated `migration.sql`; remove unintended drops (D01, L014). Confirm no statement drops an old table (K1)
- [ ] IM-DB-W10 — One migration test per data migration in `src/test/migration/`, on the real tables (L021)
- [ ] IM-DB-W11 — Add each new RESTRICT child table to `src/test/setup.ts` cleanup before its parent (L144)

Done when: `prisma validate`, `prisma generate`, `migrate status` clean on the track databases; `test:migration` green.

### 3.2 Contract (`packages/shared/src/`)

Files: `enums.ts`, `inventory/fg/fg.schema.ts`, `inventory/fg/builder/builder.schema.ts`, `inventory/rm/rm.schema.ts`,
`inventory/stock-condition/stock-condition.schema.ts`, `forecast/rm/rm-forecast.schema.ts`, `forecast/rm/rm-planning.schema.ts`,
`forecast/settings/fg-option.schema.ts`, `forecast/settings/history.schema.ts`, `outlet/safety-stock/safety-stock.schema.ts`,
`purchase/po/po.schema.ts`, `qc/incoming/incoming.schema.ts`, `integration/stock-document/stock-document.schema.ts`, and their tests.

Check:
- [ ] IM-SH-C01 — List each DTO field that carries `FGStatusEnumDTO`, `MovementEntityType`, `paired_*`, or `count_fg_stock_in_rm_planning`
- [ ] IM-SH-C02 — Confirm the frozen PO schemas (`purchase/po/compat-*/*.frozen.ts`) stay unchanged

Work:
- [ ] IM-SH-W01 — `ItemStatus` enum in `enums.ts`, parity with Prisma (D06)
- [ ] IM-SH-W02 — New `inventory/item/` schemas: Request, Response, Query, Param, DTOs
- [ ] IM-SH-W03 — Remove `FGStatus` values `PENDING`, `FAVOURITE` from every wire schema that uses them
- [ ] IM-SH-W04 — Remove `paired_*` and `count_fg_stock_in_rm_planning` fields from the wire contract
- [ ] IM-SH-W05 — Integration schemas per Q4

Done when: `bun run --cwd packages/shared gate` green; `check:parity --strict` green.

### 3.3 RBAC (`packages/shared/src/rbac/permissions.ts`, seed)

Check:
- [ ] IM-RB-C01 — List the 23 keys `inventory:fg*` and `inventory:rm*` and the roles that hold them in the seed

Work:
- [ ] IM-RB-W01 — Keys stay per role (Q5). Check that the permission registry and every role assignment are unchanged after the release; no key remap
- [ ] IM-RB-W02 — 401 and 403 tests for every new or changed endpoint

### 3.4 Shared libraries (`apps/api/src/lib/`)

Files: `stock-ledger.ts`, `fg-slug.ts`, `get-or-create.ts`.

Check:
- [ ] IM-LIB-C01 — Record the current lock order in `stock-ledger.ts` (levels 1–4) and every caller of `lockStockItem` and `postStockEntries`

Work:
- [ ] IM-LIB-W01 — `TABLES` whitelist → one `items` table; level 3 locks `items` (P2)
- [ ] IM-LIB-W02 — HOLD rule (K6) and whole-number rule (K3) in `postStockEntries` under the item lock
- [ ] IM-LIB-W03 — Negative balance rule (K7)
- [ ] IM-LIB-W04 — Role change endpoints take the same item lock (race with K6)
- [ ] IM-LIB-W05 — `fg-slug.ts`, `get-or-create.ts` read `items`

Done when: deterministic race tests (T07) pass for HOLD versus role removal.

### 3.5 Seeds and scripts

Files: `prisma/seed.ts`, `prisma/seed-data/extract-production.ts`, `prisma/seed-data/forecast-groups.ts`,
`prisma/seed-data/validate-fixtures.ts`, `scripts/backfill-paired-rm.ts`, `scripts/repair-forecast-percentage-data.ts`.

Work:
- [ ] IM-SEED-W01 — Seed writes `items` and role tables; a second run changes nothing
- [ ] IM-SEED-W02 — `backfill-paired-rm.ts` and its test: mark obsolete (keep the file until P5, K1)
- [ ] IM-SEED-W03 — `repair-forecast-percentage-data.ts` reads the new FK targets

## 4. Backend modules

Each module lists its files (non-test). Paths are relative to `apps/api/src/modules/application/`.

### 4.1 `inventory/fg` (P1, P2)

Files: `fg.controller.ts`, `fg.service.ts`, `builder/builder.{controller,service}.ts`, `import/bulk/bulk.upsert.ts`,
`import/import.service.ts`, `import/queue/import.worker.ts`, `paired-rm/paired-rm.{controller,service}.ts`,
`sheet/sheet.{service,worker}.ts`, `stock/stock.service.ts`, `stock/reject/reject.service.ts`,
`stock/import/bulk/bulk.upsert.ts`, `stock/import/import.service.ts`, `stock/import/queue/fg-stock-import.worker.ts`.
Tests: 35 files under `src/test/inventory/fg/`.

Check:
- [ ] IM-INV-FG-C01 — Record each endpoint, its permission, and its response shape (baseline for compatibility)
- [ ] IM-INV-FG-C02 — Record the FG import and sheet columns; list which ones map to `items` and which to `finish_good_details`
- [ ] IM-INV-FG-C03 — Record the reject and reverse-reject flow with its version and lock checks (D12)

Work:
- [ ] IM-INV-FG-W01 — CRUD writes `items` + `finish_good_details` in one transaction (D03)
- [ ] IM-INV-FG-W02 — List and detail read `items` joined to `finish_good_details`; filters `status`, `exclude_status` use `ItemStatus`
- [ ] IM-INV-FG-W03 — Builder flow writes the role row
- [ ] IM-INV-FG-W04 — Import (bulk upsert, worker) upserts `items` + role row in chunks of 500 (D09)
- [ ] IM-INV-FG-W05 — Sheet sync reads and writes the new tables
- [ ] IM-INV-FG-W06 — Stock read, stock import, reject, and reverse-reject use `item_stocks` through the ledger (P2)
- [ ] IM-INV-FG-W07 — `paired-rm` endpoints: replace with "add the purchasable role" or remove per the design (P5)

Done when: all 35 FG test files pass or are replaced by an equal or stronger item test; 401/403 per endpoint.

### 4.2 `inventory/rm` (P1, P2)

Files: `rm.service.ts`, `import/bulk/bulk.upsert.ts`, `import/import.service.ts`, `sheet/sheet.{service,worker}.ts`,
`stock/stock.service.ts`, `stock/import/bulk/bulk.upsert.ts`, `stock/import/import.service.ts`,
`stock/import/queue/rm-stock-import.worker.ts`. Tests: 18 files under `src/test/inventory/rm/`.

Check:
- [ ] IM-INV-RM-C01 — Record each endpoint, permission, and response shape
- [ ] IM-INV-RM-C02 — Record the RM import and sheet columns and their target table
- [ ] IM-INV-RM-C03 — Record the RM trash, restore, and clean-trash flow (`inventory/shared/rm-trash.shared.ts`)

Work:
- [ ] IM-INV-RM-W01 — CRUD writes `items` + `raw_material_details` in one transaction
- [ ] IM-INV-RM-W02 — RM `barcode` and FG `code` map to `items.sku`; a missing SKU is refused (0 nulls today); old import headers accepted as aliases (IM1b)
- [ ] IM-INV-RM-W03 — Import and sheet sync on the new tables, chunks of 500
- [ ] IM-INV-RM-W04 — Stock read and stock import through the ledger on `item_stocks` (P2)
- [ ] IM-INV-RM-W05 — Trash, restore, clean trash on `items`; clean trash refuses an item with references (D11)

Done when: all 18 RM test files pass or are replaced; 401/403 per endpoint.

### 4.3 `inventory/shared` (P1, P5)

Files: `fg-group.shared.ts`, `pair-invariant.shared.ts`, `pair-rm.shared.ts`, `prodev-member.shared.ts`,
`rm-trash.shared.ts`, `rm-write.shared.ts`. Tests: `pair-invariant.{shared,imports,writers}.test.ts`, `supplier-category-lock.test.ts`.

Check:
- [ ] IM-INV-SH-C01 — List every caller of `pair-invariant.shared.ts` and `pair-rm.shared.ts`
- [ ] IM-INV-SH-C02 — Record the FG group eligibility rule (`ACTIVE`, `FAVOURITE`) in `fg-group.shared.ts:46,129`

Work:
- [ ] IM-INV-SH-W01 — Eligibility becomes `status = ACTIVE` (K4)
- [ ] IM-INV-SH-W02 — Pair invariant and pair writes: remove the code paths after P3 (P5); keep the tables (K1)
- [ ] IM-INV-SH-W03 — `rm-write.shared.ts`, `rm-trash.shared.ts` on `items`

### 4.4 `master/fg-category`, `master/rm-category`, `master/size`, `master/unit` (P1)

Files: `fg-category/fg-category.service.ts`, `rm-category/rm-category.service.ts`, `size/size.service.ts`.

Check:
- [ ] IM-MST-C01 — List the duplicate category names across FG and RM (merge candidates)
- [ ] IM-MST-C02 — Record the permission and the global-lookup status (BSEC001 allowlist) of each category route

Work:
- [ ] IM-MST-W01 — One `item-category` service on `item_categories`; old routes per the design (alias or removed)
- [ ] IM-MST-W02 — `size` FK moves to `finish_good_details.size_id`
- [ ] IM-MST-W03 — `unit` stays; FK from `items.unit_id`

### 4.5 `inventory/issuance` (P2)

Files: `fg/issuance.service.ts`, `fg/import/{import.service,bulk/bulk.upsert}.ts`, `fg/import/queue/issuance-import.worker.ts`,
`rm/issuance.service.ts`, `rm/import/{import.service,bulk/bulk.upsert}.ts`, `rm/import/queue/issuance-import.worker.ts`.
Tests: 17 files under `src/test/inventory/issuance/`, `migration/unified-issuance.test.ts`.

Check:
- [ ] IM-ISS-C01 — Record the lock and unlock rule per month and channel
- [ ] IM-ISS-C02 — Record the `PENDING` block at `fg/issuance.service.ts:296` and in the FG import (`status: { not: "PENDING" }`)

Work:
- [ ] IM-ISS-W01 — Reads and writes on `item_issuances`
- [ ] IM-ISS-W02 — Remove the `PENDING` branches (K4)
- [ ] IM-ISS-W03 — Whole-number check for every item with an active FG role, in every issuance writer and import, after the item lock (K3, IM9)

### 4.6 `inventory/stock-condition` (P2)

Files: `stock-condition.service.ts`. Tests: 2 files.

Work:
- [ ] IM-SC-W01 — Condition documents reference `items`; HOLD rule per K6
- [ ] IM-SC-W02 — Replace the FG CHECK `stock_condition <> 'HOLD'` with the ledger rule; keep the old CHECK on the old table (K1)

### 4.7 `warehouse` (P2)

Files: `warehouse/warehouse.service.ts`. Tests: `warehouse/warehouse.service.test.ts`.

Work:
- [ ] IM-WH-W01 — The stock-history check before a `stock_role` change reads `item_stocks` and `stock_movements.item_id`

### 4.8 Stock movement history (P2)

Work:
- [ ] IM-MOV-W01 — Backfill `stock_movements.item_id` from `entity_type` + `entity_id`; keep both old columns (K1)
- [ ] IM-MOV-W02 — Every movement read filters by `item_id`; index `(item_id, created_at)` and `(item_id, period_month)`

### 4.9 `suppliers` (P1)

Files: supplier material reads through `inventory/rm` and `purchase/po/suppliers/suppliers.service.ts`.
Tests: `suppliers/supplier-currency-default.test.ts`, `reports/master-reports.*`.

Work:
- [ ] IM-SUP-W01 — `supplier_materials.raw_material_id` FK → `raw_material_details.item_id`
- [ ] IM-SUP-W02 — Keep the partial unique `supplier_materials_one_preferred_per_rm`

### 4.10 `forecast` core: internal, percentage engine, settings (P3)

Files: `forecast.percentage.engine.ts`, `internal/forecast.{mapper.utils,mutation.shared,period.utils,read.shared,reset.shared,run.shared,stock.shared,types.shared}.ts`,
`internal/prodev-member.shared.ts`, `settings/settings.service.ts`. Tests: 13 root files + 9 in `forecast/settings/`.

Check:
- [ ] IM-FC-C01 — Record `FORECAST_ELIGIBLE_FG_STATUSES` and every use (`forecast.types.shared.ts:3`, `settings.service.ts:66,292`)
- [ ] IM-FC-C02 — Record how `forecast.stock.shared.ts` reads FG stock

Work:
- [ ] IM-FC-W01 — Eligibility = item with the sellable role and `status = ACTIVE`
- [ ] IM-FC-W02 — Stock reads from `item_stocks`
- [ ] IM-FC-W03 — `forecasts.fg_id`, `finish_good_forecast_params.fg_id`, `fg_safety_stocks.fg_id` FK → `finish_good_details`

### 4.11 `forecast/recipe` (P3)

Files: `recipe.service.ts`, `recipe-bom.shared.ts`, `recipe-read.shared.ts`, `recipe-export.service.ts`,
`materials/materials.service.ts`, `import/{import.schema,import.service,bulk/bulk.upsert}.ts`. Tests: 14 files.

Check:
- [ ] IM-RCP-C01 — Count the 1:1 recipes whose only item is the paired RM of the same FG (27 on the copy)
- [ ] IM-RCP-C02 — Record the status filter at `recipe.service.ts:152`

Work:
- [ ] IM-RCP-W01 — `fg_recipes.fg_id` → `finish_good_details`; `fg_recipe_items.rm_id` → `raw_material_details`
- [ ] IM-RCP-W02 — A dual-role item needs no recipe; refuse a recipe item equal to its own FG
- [ ] IM-RCP-W03 — Keep the 27 dummy recipe rows until P5 (K1); the engine ignores them after P3

### 4.12 `forecast/rm` — RM recommendation (P3)

Files: `rm-forecast.service.ts`, `anchor-group/*`, `history/history.service.ts`, `note/note.service.ts`,
`internal/rm-forecast.{bom,issuance,mapper.utils,mutation,read,reset,run,types}.shared.ts`, `internal/rm-note.read.shared.ts`,
`internal/rm-open-po.shared.ts`, `internal/rm-planning.{mutation,paired-stock,read,scope,source}.shared.ts`,
`internal/rm-work-order.shared.ts`. Tests: 32 files.

Check:
- [ ] IM-RMF-C01 — Record how `rm-planning.paired-stock.shared.ts` adds FG stock (`count_fg_stock_in_rm_planning`)
- [ ] IM-RMF-C02 — Record the BOM explosion path for a dual-role item today (dummy recipe)
- [ ] IM-RMF-C03 — Save one recommendation output on a copy of production as the baseline

Work:
- [ ] IM-RMF-W01 — A dual-role item: need = its own forecast demand, without a BOM step
- [ ] IM-RMF-W02 — Stock = one `item_stocks` balance; remove the paired-stock sum
- [ ] IM-RMF-W03 — Exclude `NEW_LAUNCHING` (prodev path) and `DISCONTINUE` items (D12)
- [ ] IM-RMF-W04 — Every `rm_*` FK → `raw_material_details`
- [ ] IM-RMF-W05 — Compare the new output with the baseline of IM-RMF-C03; every difference has a reason

### 4.13 `forecast/discontinue` (P3)

Files: `discontinue.{calc.utils,read.shared,service}.ts`, `material/material.service.ts`. Tests: 8 files.

Work:
- [ ] IM-DSC-W01 — `discontinue_anchors.fg_id`, `anchor_rm_id` → role tables
- [ ] IM-DSC-W02 — `DISCONTINUE` reads `items.status`

### 4.14 Forecast reports (P3)

Tests: `reports/forecast-reports.service.test.ts`, `reports/stock-issuance-reports.service.test.ts`.

Work:
- [ ] IM-REP-W01 — Report queries read the new tables; CSV columns unchanged

### 4.15 `prodev` (P4)

Files: `forecast/forecast.service.ts`, `internal/prodev.{fg,lock}.shared.ts`, `options/options.service.ts`,
`projection/{finish,projection}.service.ts`, `recommendation/recommendation.service.ts`, `work-order/work-order.service.ts`.
Tests: 9 files.

Check:
- [ ] IM-PRD-C01 — Record the `NEW_LAUNCHING` create path (`projection.service.ts:321,610`) and the finish path (`finish.service.ts:23`)
- [ ] IM-PRD-C02 — Record the `FAVOURITE` mapping in `options.service.ts:127`

Work:
- [ ] IM-PRD-W01 — Projection creates an `items` row + sellable role with `NEW_LAUNCHING`
- [ ] IM-PRD-W02 — Finish sets `items.status = ACTIVE`
- [ ] IM-PRD-W03 — Remove `FAVOURITE` (K4)
- [ ] IM-PRD-W04 — Member and recommendation FKs → role tables

### 4.16 `purchase` (P4)

Files: `internal/{prodev-projection,purchase-order.mapper,purchase-order}.shared.ts`, `po/po.service.ts`,
`po/{amend,approval,candidates,receipt,suppliers}/*.service.ts`. Tests: 35 + 3 files.

Check:
- [ ] IM-PO-C01 — Record the snapshot columns (`rm_code_snapshot`, `rm_name_snapshot`) and confirm they stay
- [ ] IM-PO-C02 — Record the receipt posting path to stock

Work:
- [ ] IM-PO-W01 — `purchase_order_items.rm_id`, `purchase_approval_corrections.anchor_rm_id` → `raw_material_details`
- [ ] IM-PO-W02 — A new PO refuses a `DISCONTINUE` item; an open PO is not changed (D12)
- [ ] IM-PO-W03 — Receipt posts to `item_stocks` through the ledger
- [ ] IM-PO-W04 — A new PO line of an item with an active FG role takes a whole quantity (IM9)

### 4.17 `qc` (P4)

Files: `handover/handover.service.ts`, `incoming/incoming.service.ts`, `internal/qc.shared.ts`, `issue/issue.service.ts`.
Tests: 2 + 5 files and `qc.fixture.ts`.

Work:
- [ ] IM-QC-W01 — `qc_handover_items.fg_id` → `finish_good_details`
- [ ] IM-QC-W02 — `qc_incoming_items.rm_id`, `qc_lots.rm_id`: remap with the composite chain in the retarget order (data.md#fk-graph)
- [ ] IM-QC-W03 — HOLD postings follow K6
- [ ] IM-QC-W04 — QC count, issue, return, and handover quantities of an item with an active FG role are whole (IM9)

### 4.18 `outlet` (P4)

Files: `safety-stock/safety-stock.service.ts`, `stock/stock.service.ts`, `upload/upload.service.ts`, `view/view.service.ts`.
Tests: 9 files.

Work:
- [ ] IM-OUT-W01 — Outlet stock reads `item_stocks`
- [ ] IM-OUT-W02 — `STATUS_RANK` and status filters on `ItemStatus`; remove `FAVOURITE`, `PENDING`

### 4.19 `integration` (P4)

Files: `src/modules/integration/catalog/fg/fg.service.ts`, `outlet-stock/outlet-stock.service.ts`, `stock-document/stock-document.service.ts`.
Tests: `catalog.routes.test.ts`, `outlet-stock.routes.test.ts`, `purchase-order.service.test.ts`, 3 stock-document files.

Check:
- [ ] IM-INT-C01 — Save the current response of each integration endpoint as a fixture (contract baseline)

Work:
- [ ] IM-INT-W01 — Apply Q4. The post-release response of each endpoint has the shape of the IM-INT-C01 fixture; each value equals the baseline or the approved value map (`PENDING`, `FAVOURITE` → `ACTIVE`). Check at the release (AC8)
- [ ] IM-INT-W03 — FG role removal, clean Trash, retention, and FG `KA-0.4MM` send a tombstone in the incremental catalog (AC11, IM22)
- [ ] IM-SHEET-W01 — Sheet jobs per role before and after a mutation; one-time rekey of both sheets at the release (IM20)
- [ ] IM-INT-W02 — Stock documents post to `item_stocks`; negative rule per K7

### 4.20 Lock order documentation (P2)

Work:
- [ ] IM-LCK-W01 — Update the lock order comment in `stock-ledger.ts` and in the module docs (D14)

### 4.21 Reports and exports (P4)

Tests: `reports/master-reports.{routes,service}.test.ts`.

Work:
- [ ] IM-RPT-W01 — Master reports read `items`; CSV headers unchanged unless the design says otherwise

### 4.22 Activity log (all phases)

Work:
- [ ] IM-LOG-W01 — Every new POST/PUT/PATCH/DELETE handler writes `logActivity`

## 5. Frontend (`apps/web/src/`)

| Feature | Files | Phase |
|---|---|---|
| `features/inventory/fg` | 22 | P1, P2 |
| `features/inventory/rm` | 5 | P1, P2 |
| `features/forecast/rm` | 5 | P3 |
| `features/forecast/settings` | 2 | P3 |
| `features/outlet/safety-stock` | 2 | P4 |
| `features/purchase/po` | 5 | P4 |
| `features/qc/handover` | 3 | P4 |
| `lib/rm-cache.ts`, `lib/utils/error.ts`, `shared/types.ts` | 3 | P1 |

Tests: 24 `test/inventory/fg`, 3 `test/inventory/rm`, 6 `test/forecast/rm`, 2 `test/forecast/settings`, 1 each for PO, QC handover, `rm-cache`, `error`.

Check:
- [ ] IM-FE-C01 — List every screen that shows a paired FG or RM, the paired-stock flag, or the FG status badges
- [ ] IM-FE-C02 — List every route under `app/(application)/inventory/{fg,rm}` and its permission guard

Work:
- [ ] IM-FE-W01 — Screens per Q6; load `frontend-design` before `frontend-ui`
- [ ] IM-FE-W02 — Create dialog unchanged (one role); "Tambah peran RM/FG" and "Hapus peran RM/FG" row actions and dialogs
- [ ] IM-FE-W03 — Remove the paired RM UI and the paired-stock flag (P5)
- [ ] IM-FE-W04 — Status badges: `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` only (`outlet/safety-stock/format.ts`, `columns.tsx`, `scope-panel.tsx`, `forecast/rm/components/rm-filter-row.tsx`)
- [ ] IM-FE-W05 — Category lookups (FG and RM category selects) read the one `item_categories` list; no category editor screen
- [ ] IM-FE-W08 — FG stock view shows a `HOLD` column (AC13)
- [ ] IM-FE-W09 — Invalidate both FG and RM query roots after every item mutation (IM20)
- [ ] IM-FE-W06 — Every DTO from `@erp/shared`; no local mirror
- [ ] IM-FE-W07 — UIT document and visual evidence per changed screen

Done when: `apps/web gate`, `test:ui`, and `build` green; screenshots attached for each changed screen.

## 6. Data migration and reconciliation (copy of production first)

Check before the backfill:
- [ ] IM-MIG-C01 — Count FG, RM, pairs (`paired_fg_id`), code matches (`code = barcode`): 43 / 75 / 24 / 27 on the 2026-10-26 copy. Recount on the current copy
- [ ] IM-MIG-C02 — Confirm Q2 and Q3 answers are in the design
- [ ] IM-MIG-C03 — Count rows per status: `PENDING`, `FAVOURITE` must map per K4

Reconciliation after the backfill: the formulas RC1–RC8 of `docs/modules/inventory/item-master/data.md#reconciliation` are the source; the rows below track them.
- [ ] IM-MIG-R01 — RC1 `items` count, with the `KA-0.4MM` exclusion
- [ ] IM-MIG-R02 — RC2 role counts
- [ ] IM-MIG-R03 — RC3 stock sums minus the RM rows of the 5 Q3 keys
- [ ] IM-MIG-R04 — RC4 issuance sums minus the `KA-0.4MM` issuance
- [ ] IM-MIG-R05 — RC5 legacy refs; RC6 movements and condition documents with a null `item_id` = the BF-P7 list
- [ ] IM-MIG-R06 — Every child FK row points to an existing role row [0 orphans]
- [ ] IM-MIG-R07 — The old tables still exist with their row counts unchanged (K1)

## 7. Documentation

- [ ] IM-DOC-W01 — ADR `docs/architecture/0007-item-master.md`
- [ ] IM-DOC-W02 — Module docs: `docs/modules/inventory/` (item), plus `forecast`, `master`, `purchase`, `qc`, `prodev`, `integration` where behavior changes
- [ ] IM-DOC-W03 — Update `docs/modules/forecast/paired-fg-stock/` as superseded
- [ ] IM-DOC-W04 — Rule change D07 (FG `Int` → `Decimal`) in `backend-dev-flow/references/rules/data.md` and `backend-database/SKILL.md` (needs a reviewer, flow §2.0)
- [ ] IM-DOC-W05 — PRD row in `docs/prd/README.md`
- [ ] IM-DOC-W06 — Postman collection for the new and changed endpoints
