# Inventory — Item master

Status: planned (plan `docs/plans/2026-11-14-item-master.md`, not written yet)
Owner modules: backend `apps/api/src/modules/application/inventory/` (FG, RM, stock, issuance), `apps/api/src/lib/stock-ledger.ts`; contract `packages/shared/src/inventory/`; frontend `apps/web/src/features/inventory/`
Base paths: `/api/app/inventory/fg`, `/api/app/inventory/rm`, `/api/app/master/fg-category`, `/api/app/master/rm-category` (all kept)
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md) · ADR [0006](../../../architecture/0006-item-master.md) · coverage: [impact checklist](../../../plans/2026-11-14-item-master-impact-checklist.md)

## Purpose

One physical good can be sold as an FG and bought as an RM. Kertas Tester, atomizers, and the gift card are examples. Today ERP stores such a good twice: one `finish_goods` row, one `raw_materials` row, a `paired_fg_id` link, a 1:1 recipe, and a stock setting that adds the two balances. Users see two records with one name.

This design stores each good once as an **item**. An item has the **FG role**, the **RM role**, or both. Stock, issuance, and movements belong to the item, so one good has one balance.

## Codebase findings

- Exists: FG and RM are separate models with separate stock, issuance, and category tables (`apps/api/prisma/schema.prisma:385,840,1230,1252,1866,1890,376,827`).
- Exists: 27 models hold an FK column to `FinishGood` or `RawMaterial`; the list is in the [impact checklist](../../../plans/2026-11-14-item-master-impact-checklist.md) §3.1.
- Exists: the pair machinery: `raw_materials.paired_fg_id` (`schema.prisma:849`), the pair endpoint `POST /api/app/inventory/fg/:slug/paired-rm` (`inventory/fg/paired-rm/paired-rm.route.ts:16`), the pair invariant P1–P15 with a constraint trigger ([FG README](../fg/README.md#business-rules)), and the paired FG stock setting F1–F3 and PS1–PS8 ([paired FG stock](../../forecast/paired-fg-stock/README.md#business-rules)).
- Exists: a paired RM bought through a PO lands as FG stock. The QC handover posts RM −qty and FG +qty ([QC handover to FG](../../qc/handover-to-fg/README.md) BR5, BR8).
- Exists: anchor group members read the paired FG stock × the recipe multiplier ([anchor group](../../forecast/anchor-group/README.md) BR5, BR8).
- Exists: `StockMovement` is polymorphic (`entity_type` + `entity_id`) and has no FK (`schema.prisma:1274`). The ledger picks the table from a whitelist (`apps/api/src/lib/stock-ledger.ts:46-49`) and locks the item parent row at level 3 (`stock-ledger.ts:53-65,104-106`).
- Exists: FG stock is `Int`, RM stock is `Decimal(18,2)`. `fg_stocks` refuses `HOLD` and allows a negative GOOD balance; `rm_stocks` refuses any negative balance (migration CHECKs `fg_stocks_condition_check`, `fg_stocks_qty_nonnegative_check`, `rm_stocks_qty_nonnegative_check`).
- Exists: `FGStatus` has 5 values (`schema.prisma:347`). `FAVOURITE` acts like `ACTIVE` in forecast eligibility (`forecast/internal/forecast.types.shared.ts:3`). `PENDING` blocks FG issuance (`inventory/issuance/fg/issuance.service.ts:296`). RM has no status.
- Exists: the integration catalog sends the FG status and uses the FG `updated_at` for incremental sync (`apps/api/src/modules/integration/catalog/fg/fg.service.ts:7`).
- Data (copy of production as of 2026-10-26 and local `erp_v1`, read-only): 43 live FG, 75 live RM, 24 pairs, 27 FG codes equal to an RM barcode. 21 duplicated goods have stock in both tables. 4 pairs have a nonzero FG and RM balance at the same key. The [paired FG stock](../../forecast/paired-fg-stock/README.md#codebase-findings) findings counted 77 pairs on a dump of 2026-11-12, so production has more pairs than the copy. Recount before the backfill.
- Not found: any good that needs a unit conversion between its FG and RM roles (`PAIR_UNIT_MISMATCH` already forces one unit per pair, FG P2).
- Practice: one material master with views per business use (SAP material master and material type; Odoo `product.template` with "can be sold" and "can be purchased"). <!-- verify: no URL fetched in this session -->
- Recommendation: one `items` table and two role tables (`finish_good_details`, `raw_material_details`), keyed by the reused UUIDs. Keep the child FK column names and move only the FK targets. Keep every old table as frozen history (K1, K9). Reason: one balance per good removes the pair, the dummy recipe, and the stock setting, and the role tables keep the DB guarantee that a PO line is an RM and a recipe header is an FG.

## Actors and permissions

The keys stay per role (user decision Q5). No new key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| FG editor | Create an item with the FG role; edit its FG fields; add the FG role to an RM item | `inventory:fg:write` | master data, all | planned |
| RM editor | Create an item with the RM role; edit its RM fields; add the RM role to an FG item | `inventory:rm:write` | master data, all | planned |
| FG / RM deleter | Remove a role; move an item to Trash; restore; clean Trash | `inventory:fg:delete`, `inventory:rm:delete` | master data, all | planned |
| FG / RM reader | Read the FG list or the RM list (both read `items`) | `inventory:fg:read`, `inventory:rm:read` | master data, all | planned |
| Any signed-in user | List item categories (global lookup, BSEC001 allowlist, no key) | none | master data, all | planned |

Categories have no editor screen. Create and import make a category by name (`getOrCreateCategory`, `getOrCreateRMCategory` in `apps/api/src/lib/get-or-create.ts:10,34`); after P1 both make an `item_categories` row.

## Scope

In scope:
- `items`, the FG and RM role tables, `item_categories`, `item_stocks`, `item_issuances`, `stock_movements.item_id`, `ItemStatus`.
- The FG and RM menus, imports, sheet sync, Trash, and reports on `items`.
- Every module of the impact checklist §4 moves its reads and writes to the new tables, phase by phase (P1–P4).
- The backfill of FG, RM, pairs, categories, stock, issuance, and movements, with preconditions.
- The Integration API keeps its response shape through an adapter (Q4).

Out of scope:
- A drop or rename of any old table or column (K1). The old tables become frozen history (K9).
- A new Integration API version.
- One combined "Item" screen (Q6 keeps two menus).
- A unit conversion between roles.
- An organization or tenant boundary (`AGENTS.md` open decision).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| IM1 | One item = one physical good. `items.code` is unique among live items. | DB partial unique | planned |
| IM2 | An item has the FG role when its `finish_good_details` row exists, and the RM role when its `raw_material_details` row exists. An item has at least one role. | DB FK + service in the same transaction | planned |
| IM3 | `items.status` is `ACTIVE`, `NEW_LAUNCHING`, or `DISCONTINUE` for every role. | Prisma enum | planned |
| IM4 | Status effects per role: see [flow.md#status](flow.md#status). | service | planned |
| IM5 | A status change needs the write key of every role the item has. | route + service | planned |
| IM6 | Adding a role needs the write key of that role. Removing a role needs the delete key of that role. The last role cannot be removed; move the item to Trash instead. | route + service | planned |
| IM7 | A role cannot be removed while a child row references its role row. | DB FK `Restrict`, mapped to 409 | planned |
| IM8 | One balance per item, location, condition, and period (`item_stocks`). Every quantity is `Decimal(18,2)`. | DB unique | planned |
| IM9 | An item with the FG role takes whole quantities in stock and issuance postings. | ledger, under the item lock | planned |
| IM10 | Only an item with the RM role takes `HOLD`. | ledger, under the item lock | planned |
| IM11 | A negative GOOD balance is allowed only for an integration stock document posting (existing `negativeBalance: "allow"`). Every other posting refuses a negative balance. | ledger + DB CHECK | planned |
| IM12 | A role add, a role removal, and every stock posting lock the item row first (lock order level 3, [flow.md#locks](flow.md#locks)). | service | planned |
| IM13 | A dual-role item needs no recipe. Its RM need = its own gross FG forecast + the BOM need of other FG recipes that use it. Its stock = its one balance, counted once. | forecast RM planning | planned |
| IM14 | A recipe item cannot be the recipe's own FG item. | service | planned |
| IM15 | A new PO line refuses a `DISCONTINUE` item. An open PO keeps its lines. | service | planned |
| IM16 | After the cutover of a phase, no code writes the old tables of that phase (K9). | arch test + grep gate | planned |
| IM17 | The backfill stops with an error when a precondition fails ([data.md#backfill](data.md#backfill)). | migration SQL | planned |

Rules that this design replaces in other modules (their docs change in the plan):

| Module rule | Change |
|---|---|
| FG P1–P15 (pair, pair invariant, trigger) | removed: one item replaces the pair |
| FG F1–F3, forecast PS1–PS8 (paired FG stock setting) | removed: one balance per item (IM8, IM13) |
| Anchor group BR5, BR8 | changed: a member is an item with both roles; member stock = its item balance |
| QC handover to FG BR2, BR5, BR7, BR8 | changed: the handover moves the same item from the QC warehouse to the FG warehouse; no pair read |
| FG status values `PENDING`, `FAVOURITE` | removed: `PENDING` → `ACTIVE`, `FAVOURITE` → `ACTIVE` |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an FG editor with `inventory:fg:write` and `inventory:rm:write`, when they create an item with both roles, then one `items` row and both role rows exist, and the item shows in the FG list and the RM list. | route test + UI test |
| AC2 | Given a user with `inventory:rm:write` only, when they add the FG role, then 403 and nothing changes. | route test |
| AC3 | Given a dual-role item with a forecast of 100 and a stock of 40, when the RM Recommendation runs, then its need uses 100 and its stock is 40, counted once. | service test |
| AC4 | Given a dual-role item bought through a PO to an FG warehouse, when the QC handover is received, then the item balance moves from the QC warehouse to the FG warehouse, and no other item changes. | service test |
| AC5 | Given an FG-only item, when a posting sends `HOLD` or a quantity of 2.5, then 422 and nothing is posted. | service test |
| AC6 | Given a role removal and a `HOLD` posting for the same item at the same time, then one of them waits on the item lock, and no `HOLD` balance exists on an item without the RM role. | race test (T07) |
| AC7 | Given the backfill on a copy of production, then the reconciliation queries of the impact checklist §6 return the expected values, and the old tables keep their row counts. | migration test + run log |
| AC8 | Given an integration client, when it reads the FG catalog after P1, then the response equals the saved baseline fixture. | route test |
| AC9 | Given a `DISCONTINUE` item, when a user adds it to a new PO, then 422; an open PO with that item is unchanged. | route test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Role escalation | An RM editor sends the FG fields in an RM create or update body | 422 `VALIDATION_ERROR` (strict schema); no FG role row | S10, IM6 | route test | planned |
| AB2 | Double submit | The same create sent twice or in parallel | One item; the second gets 409 on the code | D13, S11 | race test | planned |
| AB3 | HOLD after role removal | Parallel role removal and `HOLD` posting | One waits on the item lock; no `HOLD` on an item without the RM role | D14, IM10, IM12 | race test (T07) | planned |
| AB4 | Cross-scope read | n/a: items are global master data with no warehouse or outlet scope (S05) | — | S09 | n/a | — |
| AB5 | Write to a frozen table | New code writes `finish_goods`, `raw_materials`, `fg_stocks`, or `rm_stocks` after the cutover | The arch test fails | IM16 | arch test | planned |
| AB6 | Import adds a role without the key | An FG import row matches an RM-only item by code | The row gets a row error unless the actor has `inventory:fg:write`; other rows continue | IM6 | import test | planned |
| AB7 | Status change by one role | An RM editor sets `DISCONTINUE` on a dual-role item | 403; the status is unchanged | IM5 | route test | planned |
| AB8 | Fractional FG quantity | A stock import sends 2.5 for an item with the FG role | Row error; nothing posted for that row | IM9 | import test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D07 | Every quantity is `Decimal(18,2)`; the whole-number rule for FG moves to the ledger (IM9). The rule text of D07 changes | One stock table for both roles (user decision D2) |
| D11 | `items`: soft delete with `items_archive` and a retention job. Role tables: hard delete with FK `Restrict`. `item_categories`: hard delete, P2003 → 409. Old tables: frozen, never deleted | `items` is a new soft-delete table (D11 rules 5–7); K1 |
| D13 | `HOLD`, whole-number, and role-dependent rules live in the ledger under the item lock, not in a CHECK | A CHECK cannot read the role table |
| D14 | Lock order level 3 = the `items` row for every posting, role add, and role removal | One lock per good; it removes the two-table lock of a pair |
| H06 | FG and RM endpoints keep their paths. Breaking changes: status values, pair fields, and the pair endpoint. The frontend ships in the same branch. The Integration API keeps its shape (adapter) | Q4; no external client of the app API |
| schema-design §1 | 1:1 role tables are allowed: different permission keys and read paths per role | schema-design §1 "split a 1:1 model only when…" |
| S05 | No scope: items are global master data | Same as FG and RM today |

## Open questions

- The count of pairs and conflicts in current production — owner: agent (read-only recount), blocks: the backfill run, not the design.
- The status transitions allowed outside Prodev: the design keeps today's FG status rules and the bulk status rules B1–B5 ([FG README](../fg/README.md)) <!-- verify in the plan -->.
