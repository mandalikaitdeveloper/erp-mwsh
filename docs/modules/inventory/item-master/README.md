# Inventory — Item master

Status: ready (discovery done 2026-11-27), slice 1 (`feature/items-fg-rm`, from `origin/main` 93903b7bb)
Owner modules: backend `apps/api/src/modules/application/inventory/` (FG, RM), `apps/api/src/modules/application/prodev/projection/` (FG writer); contract `packages/shared/src/inventory/`; frontend `apps/web/src/features/inventory/` (FG, RM)
Base paths: `/api/app/inventory/fg`, `/api/app/inventory/rm` (kept)
Input: PR #346 (`origin/feature/item-master`, head ab22e0cd8) and the v2 draft of 2026-11-26 (worktree `Review-PR-436`, not committed). This README replaces both. The v1 dual-role model (one item with an FG role and an RM role) is no longer the target (Clarifications 2026-11-27).

## Purpose

ERP stores goods in two tables: `finish_goods` (FG) and `raw_materials` (RM). A good that is sold and also bought from a supplier exists twice: one FG row, one RM row, and a `paired_fg_id` link. The pair exists only so that RM Recommendation can plan the purchase of that good (user, 2026-11-27).

The target stores each good once as an **item**. An item has exactly one **type**: FG or RM. A sold good that is also bought becomes an FG item with the flag "Bisa hitung rekomendasi". The pair feature goes away.

The work runs in slices. Each slice merges to `main` alone. **Slice 1** (this branch) adds the item identity and the SKU. It does not change stock, purchase, QC, warehouse, forecast, or integration behavior.

## Problem and impact

- **Problem.** One physical good can have two records, two codes, and two balances. The pair link and its rules (FG P1–P15, F1–F3) exist only to feed RM Recommendation.
- **Who has it.** Master data editors (FG and RM menus), planners (RM Recommendation), Purchase staff, QC, and warehouse staff.
- **Outcome of slice 1.** Every FG and RM row belongs to one item with one SKU. A pair is one item. A SKU is unique over FG and RM together. The FG and RM menus say "SKU".
- **Outcome of the target.** One record per good; no pair; RM Recommendation counts FG items that have the flag.
- **Success signal of slice 1.** The backfill reconciliation is green on a production copy. No two items share a SKU. Every existing test of the other modules passes without a change to their code.
- **Non-goals of slice 1.** See Scope → Out of scope.
- **Affected modules and data.** inventory FG and RM (create, edit, import, builder, sheet sync, Trash), prodev projection (creates FG rows), seed, `scripts/`. Read-only for every other module.

## Codebase findings

Discovery on `origin/main` 93903b7bb, 2026-11-27.

- Exists: FG and RM are separate models (`apps/api/prisma/schema.prisma:949` `RawMaterial`; `FinishGood` with `code @unique`, `slug @unique`). The pair is `raw_materials.paired_fg_id @unique` (`schema.prisma:958`).
- Exists: a constraint trigger keeps one unit per pair and refuses `is_others` on a paired RM (`prisma/migrations/20261112090000_fg_rm_pair_invariant/migration.sql`, FG P11–P15).
- Exists: the FG code cannot change: FG update ignores `code` (`inventory/fg/fg.service.ts:374`).
- Exists: the RM barcode is optional on create (`packages/shared/src/inventory/rm/rm.schema.ts:53-55`) and editable on every RM, a paired RM included (`inventory/rm/rm.service.ts:238`). A duplicate answers 400 "Barcode telah digunakan, tolong ubah dengan barcode lainnya" (`rm.service.ts:189,272`).
- Exists: writers of `finish_goods` and `raw_materials` outside tests: `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/fg/import/bulk/bulk.upsert.ts` (FG and paired RM, raw SQL), `inventory/rm/rm.service.ts`, `inventory/rm/import/bulk/bulk.upsert.ts` (raw SQL), `inventory/shared/pair-rm.shared.ts`, `inventory/shared/rm-trash.shared.ts`, `inventory/shared/rm-write.shared.ts`, `prodev/projection/finish.service.ts`, `prodev/projection/projection.service.ts`, `prisma/seed.ts`, `scripts/backfill-paired-rm.ts`, `scripts/benchmark/fixtures.ts`.
- Exists: 178 test files create FG or RM rows through Prisma, and 23 through raw `INSERT` (`apps/api/src/test`). A slice 1 that needs every writer to create the item by hand changes about 200 test files. `feature-design` must pick a mechanism that keeps those fixtures unchanged.
- Exists: the old header names. FG import expects `CODE` (`inventory/fg/import/import.service.ts:27`). RM sheet sync expects `BARCODE` (`inventory/rm/sheet/sheet.service.ts:21`). FG screens say "KODE PRODUK" and "Kode" (`apps/web/src/features/inventory/fg/components/form/fg-form-fields.tsx:38`, `fg/components/table/columns.tsx:134`).
- Exists: other inventory screens also say "KODE", "KODE FG", "Code", or "BARCODE" for the same value: FG stock summary, FG and RM issuance, issuance prints (`apps/web/src/features/inventory/issuance/fg/components/fg-issuance-print.ts:17`, `issuance/rm/components/rm-issuance-print.ts:17`). A case-insensitive search for `kode|barcode|"code"` finds 51 non-test files in `apps/web/src/features/inventory` (fg 19, rm 19, issuance 14 with 4 for the channel code, which is a different value). `feature-design` lists each label (L259).
- Exists: FG has `lead_time` in `FinishGoodForecastParam`. FG has no MOQ and no price. RM has suppliers and prices (`supplier_materials`) and `RawMaterialForecastParam`.
- Data (local development database `flamboyan`, read-only, 2026-11-27; not production): 374 FG, 452 RM (451 live), 77 pairs. Every pair has FG code = RM barcode. 17 pairs have different names, 13 have different slugs. 1 RM in Trash has no barcode.
- Data (same database): 8 unpaired FG have a code equal to an RM barcode. All 8 have the same unit on both sides and no other pair.
  - 7 are different goods. FG `A10M-GOR` "GORGEOUS TUBEROSE" has a 6-line recipe: `FO-GOR` 0.35, `FO-ALK` 0.65, RM `A10M-GOR` "ATOMIZER 10ML MAGNET MANDALIKA GORGEOUS TUBEROSE" 1, `PB10M-GG` 1, `SHR-10` 1, `TRANS` 1. The RM with the same code is one component of the FG. Same for `A10M-CHA`, `-HOL`, `-HOL-EX`, `-NO1`, `-ONL`, `-UNS`.
  - 1 is the same good: `PB15-HS` "BOX HEAD SPRAYER" has the same name on both sides, and the FG has no recipe.
- Practice: a backward-incompatible change runs in three phases: expand, migrate, contract. Source: Martin Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html> (read 2026-11-26). Slice 1 is the expand phase.
- Practice: one product record that can be sold, bought, or both. Source: Odoo 18 documentation, "Product type", <https://www.odoo.com/documentation/18.0/fr/applications/inventory_and_mrp/inventory/product_management/configure/type.html> (read 2026-11-26). The target keeps one type per item and adds a purchase flag on FG items instead.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Master data editor | Create, edit, import, Trash FG | `inventory:fg:*` (unchanged) | global master data | implemented |
| Master data editor | Create, edit, import, Trash RM | `inventory:rm:*` (unchanged) | global master data | implemented |

Slice 1 adds no permission key.

## Scope

In scope (slice 1):
- The item identity with its SKU and type, for every FG and RM row, Trash included.
- The backfill of existing rows, with preconditions.
- SKU rules on every FG and RM writer.
- The pair freeze: no new pair.
- The label "SKU" in every inventory screen and print, the import templates, CSV exports, and Google Sheets sync.

Out of scope (slice 1):
- Stock, issuance, PO, QC, transfer, stock opname, forecast, Prodev reads, outlet, and the Integration API wire shape. They keep their tables and behavior.
- Removal of the pair, the paired RM rows, or the pair rules. That happens in the flag slice.
- The flag "Bisa hitung rekomendasi", MOQ and price on FG, and FG items in PO and QC (target T2–T4).
- Name, unit, category, or status on the item. They stay on the FG and RM rows.
- A drop or rename of an existing table or column.

## Target (later slices, for direction only)

| ID | Target rule | Source |
|---|---|---|
| T1 | An item has exactly one type: FG or RM. | user, 2026-11-27 |
| T2 | An FG item can have the flag "Bisa hitung rekomendasi". RM Recommendation then counts it. | user, 2026-11-27 |
| T3 | An FG item has optional MOQ, lead time, price, and suppliers. | user, 2026-11-27 |
| T4 | The pair feature is removed: FG P1–P15, F1–F3, and the paired RM rows. | user, 2026-11-27 |
| T5 | PO lines, QC incoming items, and QC lots accept an FG item with the flag. | follows from T2; impact map M15–M17 |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Every FG row and every RM row, live or in Trash, belongs to exactly one item. | user, 2026-11-27 | DB | proposed |
| BR2 | An item has exactly one type: FG or RM. An FG row belongs to an FG item. An unpaired RM row belongs to an RM item. | user, 2026-11-27 (T1) | DB | proposed |
| BR3 | A paired RM belongs to the item of its FG. One pair is one FG item. The paired RM keeps its role in RM planning until the flag slice. | user, 2026-11-27 | DB + service | proposed |
| BR4 | The SKU of an FG item is the FG code. The SKU of an RM item is the RM barcode. | user, 2026-11-27; FG P3 (code = barcode) | DB + service | proposed |
| BR5 | A SKU is unique over all items, live or in Trash. Every FG and RM writer refuses a SKU that another item holds. | user, 2026-11-27 | DB unique + service | proposed |
| BR6 | After a permanent delete (Clean Trash, RM force delete, retention), the SKU is free for a new item. | user, 2026-11-27 | DB | proposed |
| BR7 | The SKU of an FG item cannot change. | `inventory/fg/fg.service.ts:374`; user, 2026-11-27 | service | proposed |
| BR8 | A barcode edit of a paired RM is refused. A barcode edit of an unpaired RM changes the SKU of its item, under BR5. | user, 2026-11-27 | service | proposed |
| BR9 | The RM barcode is required in RM create, RM edit, RM import, and RM sheet sync. | user, 2026-11-27 | contract + service | proposed |
| BR10 | No new pair can be made. "Pasangkan RM" (link mode and create mode) is not available. Existing pairs stay as they are. | user, 2026-11-27 | route + UI | proposed |
| BR11 | The backfill makes one FG item per unpaired FG, one RM item per unpaired RM, and one FG item per pair. | user, 2026-11-27 | migration | proposed |
| BR12 | An unpaired FG and an unpaired RM with FG code = RM barcode become one FG item and a pair when they are the same good: the FG has no recipe, or its recipe has only that RM at quantity 1. The new pair follows FG P6 (1:1 recipe line) and P11 (same unit, RM not `is_others`). | user, 2026-11-27 | migration | proposed |
| BR13 | Any other match of an FG code and an RM barcode stops the migration. It lists every such row and writes nothing. The user changes the RM barcode in the app first. | user, 2026-11-27 | migration | proposed |
| BR14 | An RM without a barcode, live or in Trash, gets a generated SKU in the backfill. `feature-design` proposes the format. | user, 2026-11-27 | migration | proposed |
| BR15 | Every writer that creates an FG or RM row creates or links its item in the same transaction: FG create, FG Builder, FG import, RM create, RM import, RM sheet sync, Prodev projection, seed. | Codebase findings (writer list) | DB or service (design) | proposed |
| BR16 | Every inventory screen and print says "SKU" for the FG code and the RM barcode: FG and RM list, detail, form, FG Builder, FG and RM stock, FG and RM issuance, issuance prints, import templates, CSV exports, and Google Sheets sync headers. The issuance channel code is a different value and keeps "Kode". | user, 2026-11-27 | UI + import + export + sheet | proposed |
| BR17 | FG import, RM import, and the sheet readers also accept the old headers (`CODE`, `BARCODE`). | v1 IM1b; ASSUMPTION A1 | import + sheet | proposed |
| BR18 | The Integration API keeps its wire fields (`code`, `fg_code`). | `docs/integration/README.md:73`; H06 | integration | proposed |
| BR19 | Every other module reads and writes the same tables with the same behavior as before slice 1. | user, 2026-11-27 (slice per PR) | tests of those modules | proposed |

Rules that slice 1 changes in other docs:

| Module rule | Change |
|---|---|
| FG P1–P8 (pair from Edit FG) | frozen by BR10; removed in the flag slice (T4) |
| FG P3 (matching key code = barcode) | becomes SKU equality (BR4, BR5) |
| FG code unique among FG only | unique among all items (BR5) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR11 | Given 374 FG, 452 RM, and 77 pairs, when the backfill runs, then it makes 374 + 452 − 77 = 749 items (before BR12 merges), and every FG and RM row has its item | - | migration test |
| AC2 | BR3 | Given FG `KT-01` paired with RM `KT-01`, when the backfill runs, then both rows belong to one FG item with SKU `KT-01` | - | migration test |
| AC3 | BR4, BR11 | Given an unpaired RM with barcode `FO-GOR`, when the backfill runs, then it belongs to an RM item with SKU `FO-GOR` | - | migration test |
| AC4 | BR12 | Given unpaired FG `PB15-HS` (no recipe) and unpaired RM `PB15-HS` with the same unit, when the backfill runs, then they become one FG item, the RM gets `paired_fg_id` = the FG, and the FG gets a recipe with one line: RM `PB15-HS`, quantity 1 | - | migration test |
| AC5 | BR13 | Given unpaired FG `A10M-GOR` whose 6-line recipe uses RM `A10M-GOR`, when the migration runs, then it stops, names `A10M-GOR`, and no item exists afterwards | - | migration test |
| AC6 | BR14 | Given an RM in Trash with no barcode, when the backfill runs, then its item has a generated SKU that no other item holds | - | migration test |
| AC7 | BR5 | Given RM item SKU `X-01`, when a user creates an FG with code `X-01`, then the create is refused with the duplicate message and no FG exists | `/inventory/fg` | route test |
| AC8 | BR5 | Given FG item SKU `X-02` in Trash, when a user creates an RM with barcode `X-02`, then the create is refused with "Barcode telah digunakan" | `/inventory/rm` | route test |
| AC9 | BR6 | Given RM `X-03` removed by Clean Trash, when a user creates an FG with code `X-03`, then the create succeeds | `/inventory/fg` | route test |
| AC10 | BR7 | Given FG `X-04`, when the FG update body has `code` `X-05`, then the FG code and the item SKU stay `X-04` | `/inventory/fg` | route test |
| AC11 | BR8 | Given RM `KT-01` paired with FG `KT-01`, when a user changes the RM barcode to `KT-09`, then the edit is refused and the barcode stays `KT-01` | `/inventory/rm` | route test |
| AC12 | BR8 | Given unpaired RM `FO-AAA`, when a user changes its barcode to `FO-AAB`, then the RM barcode and its item SKU are `FO-AAB` | `/inventory/rm` | route test |
| AC13 | BR9 | Given the RM create form, when the barcode is empty, then the create is refused with a field error on the barcode | `/inventory/rm` | contract test + route test |
| AC14 | BR9 | Given an RM import file with one row without a barcode, when the preview runs, then that row has a row error and the other rows continue | `/inventory/rm` | import test |
| AC15 | BR10 | Given an unpaired FG, when a user calls the pair endpoint (link or create mode), then the request is refused and no pair exists | `/inventory/fg` | route test |
| AC16 | BR10 | Given the Edit FG screen of an unpaired FG, when it opens, then it shows no "Pasangkan RM" action | `/inventory/fg` | visual + UI test |
| AC17 | BR15 | Given an open Prodev projection, when the projection creates its FG, then the new FG belongs to a new FG item with SKU = the FG code | `/prodev` | service test |
| AC18 | BR15, BR5 | Given RM item SKU `P-01`, when a Prodev projection creates an FG with code `P-01`, then the action is refused and nothing is written | `/prodev` | service test |
| AC19 | BR16 | Given the FG list and the RM list, when they open, then the code column and the barcode column are both titled "SKU" | `/inventory/fg`, `/inventory/rm` | visual |
| AC19a | BR16 | Given an FG issuance print, when it renders, then the column header is "SKU", not "KODE FG"; the issuance channel list still says "Kode" for the channel code | `/inventory/issuance` | UI test |
| AC20 | BR16 | Given an RM CSV export, when it downloads, then the barcode header is `SKU` | `/inventory/rm` | export test |
| AC21 | BR16, BR17 | Given an RM sheet with header `BARCODE`, when sheet sync reads it, then the rows import as with header `SKU` | - | sheet test |
| AC22 | BR18 | Given the integration FG catalog, when DRP reads it after slice 1, then the response equals the saved pre-slice response | - | integration baseline test |
| AC23 | BR19 | Given the API test suite of every module outside inventory FG and RM, when it runs after slice 1, then it passes without a change to those modules' code | - | full `bun run --cwd apps/api test` |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Parallel same SKU | An FG create with code `Z-01` and an RM create with barcode `Z-01` run in parallel | One succeeds; the other is refused; one item holds `Z-01` | BR5, D14 | race test | planned |
| AB2 | Pair barcode change through the API | A client sends a barcode change for a paired RM, bypassing the hidden UI field | Refused as AC11 | BR8 | route test | planned |
| AB3 | Pair through the old endpoint | A client calls `POST /api/app/inventory/fg/:slug/paired-rm` | Refused as AC15 | BR10 | route test | planned |
| AB4 | SKU collision through import | An FG import row has a code equal to an RM barcode | Row error in the preview, rechecked at execute under the row lock; other rows continue | BR5, FG P12 pattern | import test | planned |
| AB5 | Formula in SKU | An RM barcode starts with `=` | Refused, as today (`rm.schema.ts:54`) | S-rules, BR9 | contract test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Items have no own Trash state in slice 1; the FG or RM row keeps `deleted_at`. A permanent delete of the last row of an item deletes the item | BR6; slice 1 is identity only |
| D13 | The SKU uniqueness is a DB unique key | BR5 must hold under parallel writers (AB1) |
| H06 | App API paths stay. The FG pair endpoint becomes refused (breaking for the FG screen only, shipped in the same branch). Integration API: same wire shape | BR10, BR18 |
| Rollout | Each slice merges to `main` and goes to staging. Production gets the item master only after the last slice. While a slice is on `main`, production does not take `main` | user, 2026-11-27 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-27; Problem and impact |
| C2 | Actors, permissions, scope | Clear | no new key; FG and RM keys unchanged |
| C3 | Scope and non-goals | Clear | user 2026-11-27 (identity + SKU only, pair freeze, UI label) |
| C4 | Rules and examples | Clear | BR1–BR19 with AC1–AC23 |
| C5 | Data, lifecycle, delete strategy | Partial | BR6, D11; the generated SKU format (BR14) is for design |
| C6 | States and transitions | N/A | slice 1 adds no status; FG status and RM Trash stay as they are |
| C7 | UX flow and list mode | Clear | BR10, BR16 (label in every inventory screen and print); no new list screen, so no list-mode question |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5; BR13 stop |
| C9 | Integrations and background work | Clear | BR16–BR18 (sheet sync headers, Integration API unchanged) |
| C10 | Non-functional, privacy, compliance | Partial | production recount pending (Open questions) |
| C11 | Impact on modules and the contract | Clear | Codebase findings (writers, tests); [impact map](../../../plans/2026-11-26-item-master-v2-impact.md) |
| C12 | Terminology | Partial | "item", "SKU", "type" are new; `docs/product-context.md` needs them (design) |
| C13 | Completion signal | Clear | AC1–AC23 |

## Clarifications

### Session 2026-11-26

- Q: Merge main into PR #346, restart from main, or review only? → A: Restart from main; reuse the PR #346 docs as input (user).
- Q2: General items ("Barang Umum")? → A: Out; a later branch (user).

### Session 2026-11-27

- Q: Content of slice 1? → A: The end target stays the full item master. Slice 1 starts with FG and RM into `items` because the full change at once was too much (user).
- Q: Release shape? → A: One PR per slice, merged to `main`. This replaces the 2026-11-26 answer "one atomic release" (user).
- Q: What does `items` hold in slice 1? → A: Identity and SKU only. Name, unit, and category stay on FG and RM (user).
- Q: FG code = RM barcode but not paired? → A: First "merge all automatically". After the finding that 7 of 8 are different goods (the RM is a component of the FG recipe): merge only the same good, stop on the others (user). Applied: BR12, BR13.
- Q: Barcode edit of a paired RM? → A: Refused (user). Applied: BR8.
- Q: Does slice 1 change the UI? → A: Show "SKU" (user). Applied: BR16.
- Q: Production data for the recount? → A: The agent writes a read-only script; the user runs it on the server (user).
- Q: Target model? → A: The pair feature goes away. An item is only FG or only RM. A sold good that is bought becomes an FG item with "Bisa hitung rekomendasi". FG also has MOQ, lead time, and price (optional) (user). Applied: Target T1–T5; v1 dual-role dropped.
- Q: Pairs in slice 1? → A: One pair = one FG item (user). Applied: BR3.
- Q: New pairs during the slices? → A: Frozen, because production gets the item master only after the last slice; `main` stops at staging until then (user). Applied: BR10, Rollout.
- Q: SKU required? → A: Required from slice 1 (user). Applied: BR9, BR14.
- Q: SKU reuse after a permanent delete? → A: Allowed (user). Applied: BR6.
- Q: Where does the label "SKU" apply? → A: Everywhere in the FG and RM menus, sheet sync included (user). Applied: BR16.
- Q: Other inventory screens that show the same value (FG stock, FG and RM issuance, prints)? → A: All screens in slice 1 (user). Applied: BR16.
- ASSUMPTION A1: import and sheet readers accept the old headers `CODE` and `BARCODE` as aliases, so existing files and sheets keep working (v1 IM1b). Default applies unless the user says otherwise.
- ASSUMPTION A2: SKU equality is exact and case-sensitive, as the current unique keys on `finish_goods.code` and `raw_materials.barcode`. All 8 local matches are exact.

## Ready

Ready: 2026-11-27, user. Next: SA (`ui.md` requirements in `feature-design` step 6 part A).

## Open questions

- Production recount (pairs, BR12 and BR13 matches, RM without barcode) with the read-only script — owner: agent writes, user runs; blocks: the migration task, not the design.
- Main executor `claude:haiku` for the migration and backfill — the agent advised `claude:opus` or `claude:sonnet` (Haiku history, 2026-10-19). FE executor `PENDING` — owner: user, blocks: execution.
