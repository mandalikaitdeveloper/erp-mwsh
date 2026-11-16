# Inventory — Item master

Status: implemented ([2026-11-15-item-master](../../../plans/2026-11-15-item-master.md))
Owner modules: backend `apps/api/src/modules/application/inventory/` (FG, RM, stock, issuance), `apps/api/src/lib/stock-ledger.ts`; contract `packages/shared/src/inventory/`; frontend `apps/web/src/features/inventory/`
Base paths: `/api/app/inventory/fg`, `/api/app/inventory/rm`, `/api/app/master/fg-category`, `/api/app/master/rm-category` (all kept)
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md) · ADR [0007](../../../architecture/0007-item-master.md) · coverage: [impact checklist](../../../plans/2026-11-14-item-master-impact-checklist.md) · reviews: `docs/reviews/2026-11-14-item-master-design-r*.md`

## Purpose

One physical good can be sold as an FG and bought as an RM. Kertas Tester, atomizers, and the gift card are examples. Before this design, ERP stored such a good twice. It had one `finish_goods` row, one `raw_materials` row, and a `paired_fg_id` link. It also had a 1:1 recipe and a stock setting that added the two balances. Users saw two records with one name.

This design stores each good once as an **item**. An item has the **FG role**, the **RM role**, or both. A **general item** has no role. Examples are a machine, a tool, or office supplies (user decision 2026-11-15). Purchase buys a general item, but nobody forecasts, produces, or sells it. Stock, issuance, and movements belong to the item, so one good has one balance.

## Codebase findings

- Exists: FG and RM are separate models with separate stock, issuance, and category tables (`apps/api/prisma/schema.prisma:385,840,1230,1252,1866,1890,376,827`).
- Exists: 27 models reference `FinishGood` or `RawMaterial`. Some references are composite FKs that carry `rm_id` or `fg_id` along a chain: PO item → QC incoming item → QC lot (`schema.prisma:2407,2447`), and Prodev member → Prodev forecast and sales copy (`schema.prisma:1064,1089`). The full graph is in [data.md#fk-graph](data.md#fk-graph).
- Exists: several incoming FKs use `Cascade` today: forecast, recipe header, forecast params (`schema.prisma:445,481,620,1922`).
- Exists: the pair machinery: `raw_materials.paired_fg_id` (`schema.prisma:849`), `POST /api/app/inventory/fg/:slug/paired-rm` (`inventory/fg/paired-rm/paired-rm.route.ts:16`), pair rules P1–P15 with a constraint trigger ([FG README](../fg/README.md#business-rules)), and the paired FG stock setting F1–F3 and PS1–PS8 ([paired FG stock](../../forecast/paired-fg-stock/README.md#business-rules)).
- Exists: a paired RM bought through a PO lands as FG stock; the QC handover posts RM −qty and FG +qty, stores the posted `fg_id`, and its reverse uses that stored id (`qc/handover/handover.service.ts:802-804`, [QC handover to FG](../../qc/handover-to-fg/README.md) BR5, BR8).
- Exists: anchor group members read the paired FG stock × the recipe multiplier ([anchor group](../../forecast/anchor-group/README.md) BR5, BR7, BR8, BR14).
- Exists: `StockMovement` and `StockConditionDocument` are polymorphic (`entity_type` + `entity_id`, no FK; `schema.prisma:1274,1324`). The condition document reader resolves the item through `entity_id` (`inventory/stock-condition/stock-condition.service.ts:31,50`). RM force delete exists (`inventory/rm/rm.service.ts:340`), so orphan movements are possible.
- Exists: the ledger picks the stock table from a whitelist and locks the item parent row at level 3 (`apps/api/src/lib/stock-ledger.ts:46-49,53-65,104-106`). Issuance writers do not use the ledger; they upsert directly (`inventory/issuance/fg/issuance.service.ts:340`). The recipe save locks the FG, then each material (`forecast/recipe/recipe.service.ts:167,177`).
- Exists: FG stock is `Int`, RM stock is `Decimal(18,2)`. CHECKs: `fg_stocks_condition_check`, `fg_stocks_qty_nonnegative_check`, `rm_stocks_qty_nonnegative_check`.
- Exists: `FGStatus` has 5 values (`schema.prisma:347`); every FG status endpoint accepts all of them (`packages/shared/src/inventory/fg/fg.schema.ts:36,179`). `FAVOURITE` acts like `ACTIVE` in forecast eligibility (`forecast/internal/forecast.types.shared.ts:3`). `PENDING` blocks FG issuance (`inventory/issuance/fg/issuance.service.ts:296`). RM has no status.
- Exists: Prodev BR12 guards FG writes (`inventory/fg/fg.service.ts:398`). RM writers have no Prodev guard (`inventory/rm/rm.service.ts:236,298,310`).
- Exists: RM reads filter supplier and price fields by access, and fragrance material edits are limited (`inventory/rm/rm.service.ts:44-74`).
- Exists: FG restore uses `inventory:fg:write` (`inventory/fg/fg.route.ts:121`). RM import revives a trashed RM (`inventory/rm/import/bulk/bulk.upsert.ts:183`).
- Exists: the FG and RM web caches use separate query roots (`apps/web/src/features/inventory/fg/fg.queries.ts:5`, `.../rm/rm.queries.ts:8`); an FG update invalidates FG and forecast only (`use.fg.ts:75`) and enqueues the FG sheet only (`inventory/fg/fg.service.ts:500`).
- Exists: the integration catalog sends the FG status, uses the FG `updated_at` for incremental sync (`apps/api/src/modules/integration/catalog/fg/fg.service.ts:7`), and sends a tombstone through `deleted_at` (`apps/api/src/lib/integration-catalog.ts:38`).
- Exists: the integration stock document resolves an FG by `code`, Trash included (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:118-126`); the catalog filter searches `code` and `name` (`apps/api/src/lib/integration-catalog.ts:27-31`).
- Exists: PO amend changes the quantity of an open PO line (`purchase/po/amend/amend.service.ts:97-126,234`); a QC settlement reversal reopens a loan without a stock posting (`qc/issue/issue.service.ts:609-631`).
- Exists: issuance channels are shared by FG and RM (`IssuanceChannel` relations `fg_issuances`, `rm_issuances`).
- Data (copy of production as of 2026-10-26 and local `erp_v1`, read-only): 43 live FG, 75 live RM, 24 pairs, 27 FG codes equal to an RM barcode, 21 duplicated goods with stock in both tables, 4 pair keys with a nonzero FG and RM balance. A dump of 2026-11-12 had 77 pairs ([paired FG stock findings](../../forecast/paired-fg-stock/README.md#codebase-findings)). Recount before the release.
- Not found: a good that needs a unit conversion between its roles (FG P2 already forces one unit per pair).
- ASSUMPTION (not verified with a source in this session): large ERPs keep one material master with views per use (SAP material master, Odoo product "can be sold" / "can be purchased").
- Recommendation: one `items` table, two role tables with soft removal, a legacy identity table, reused UUIDs, kept child column names, and one atomic release. Reason: one balance per good removes the pair, the dummy recipe, and the stock setting; role tables keep the DB guarantee that a recipe header is an FG and planning rows are RM; the legacy table keeps every old reference resolvable.

## Actors and permissions

The keys stay per role (user decision Q5). General items get the new keys `inventory:item:*` (user decision 2026-11-15). The full matrix per operation is in [api.md#permission-matrix](api.md#permission-matrix).

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| FG editor | Create an FG item; edit FG fields; add the FG role to an RM item | `inventory:fg:write` | master data, all | implemented |
| RM editor | Create an RM item; edit RM fields; add the RM role to an FG item | `inventory:rm:write` | master data, all | implemented |
| FG / RM deleter | Remove a role; Trash, restore, clean Trash (every role of the item) | `inventory:fg:delete`, `inventory:rm:delete` | master data, all | implemented |
| FG / RM reader | Read the FG list or the RM list | `inventory:fg:read`, `inventory:rm:read` | master data, all | implemented |
| Purchase staff | Create, edit, read, and Trash general items in the Purchase menu | `inventory:item:read`, `inventory:item:write`, `inventory:item:delete` (new keys) | master data, all | implemented |
| Any signed-in user | List item categories (global lookup, BSEC001 allowlist) | none | master data, all | implemented |

Categories have no editor screen. Create and import make a category by name (`apps/api/src/lib/get-or-create.ts:10,34`); after the release both make an `item_categories` row.

## Scope

In scope:
- `items`, the role tables, `item_categories`, `item_stocks`, `item_issuances`, `item_legacy_refs`, `stock_movements.item_id`, `stock_condition_documents.item_id`, `ItemStatus`.
- The FG and RM menus, imports, sheet sync, Trash, and reports on `items`.
- Every module of the impact checklist §4 moves to the new tables.
- The backfill with preconditions and reconciliation, in one atomic release ([flow.md#release](flow.md#release)).
- The Integration API keeps its wire shape through an adapter (Q4).

Out of scope:
- A drop or rename of any old table or column (K1). The old tables become frozen history (K9).
- A staged deployment per phase. P1–P4 are implementation slices only (user decision, review r1 F1).
- A new Integration API version; one combined "Item" screen (Q6); a unit conversion between roles; an organization boundary.
- A Purchase Request module. General items (IM24) are in scope; a request and approval flow before the PO is not.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| IM1 | One item = one physical good. Its identity is the **SKU** (`items.sku`); it replaces `finish_goods.code` and `raw_materials.barcode`. Every SKU ever used is reserved in `item_sku_registry` (PK `sku`), also after clean Trash and retention, so a SKU is never reused. Create, import, and SKU edit insert the registry row in the same transaction; a PK violation answers 409. | DB primary key + unique | implemented |
| IM1a | `items.sku` cannot change once the item has a `finish_good_details` row, active or removed: it is the integration SKU (`docs/integration/README.md:73`; FG update ignores `code` today, `inventory/fg/fg.service.ts:373`). An item that never had the FG role keeps today's RM barcode edit, as a SKU edit. |
| IM1b | One term everywhere: column `sku`, wire field `sku` in the FG and RM app API, UI label "SKU" in both menus, import and export header "SKU". Import accepts the old headers (FG code, RM barcode) as aliases. The Integration API keeps `code` and `fg_code` on the wire (Q4); the adapter maps them to `sku`. | service | implemented |
| IM2 | An item has a role while its role row exists with `removed_at IS NULL`. An item is either a **role item** (at least one active role) or a **general item** (no role row ever). A general item never gets a role, and a role item never becomes general (user decision 2026-11-15). | service under the item lock (IM4) | implemented |
| IM3 | `items.status` is `ACTIVE`, `NEW_LAUNCHING`, or `DISCONTINUE`. Effects and transitions: [flow.md#status](flow.md#status). | Prisma enum + service | implemented |
| IM4 | Every write that reads roles or permissions locks the item rows first, in item id order, then reads the roles and checks permissions and guards ([flow.md#locks](flow.md#locks)). | service | implemented |
| IM5 | Status change, Trash, restore, clean Trash, and import revival need the key of every active role of the item; for a general item, the `inventory:item:*` key of the operation ([api.md#permission-matrix](api.md#permission-matrix)). | service after IM4 | implemented |
| IM6 | Adding a role needs that role's write key; removing a role needs that role's delete key. The last active role cannot be removed; use Trash. | route + service after IM4 | implemented |
| IM7 | Role removal is soft (`removed_at`). Re-adding the role clears `removed_at`. Guards: [flow.md#roles](flow.md#roles). | service after IM4 | implemented |
| IM8 | One balance per item, location, condition, and period. Every quantity is `Decimal(18,2)`. | DB unique | implemented |
| IM9 | An item with the FG role takes whole quantities in every stock posting, issuance write, PO line write (create, amend, cancel), and QC quantity. Adding the FG role is refused while the item has a fractional obligation ([flow.md#fractional-obligation](flow.md#fractional-obligation)). | ledger, issuance, PO, and QC writers after IM4 | implemented |
| IM10 | `HOLD` is allowed for an item with the RM role, and for any role item while it is in a `QC_INCOMING` warehouse (an FG-only item bought through a PO waits in QC). Outside a QC warehouse an item without the RM role refuses `HOLD`. Removing the RM role is refused while a `HOLD` balance or an open QC lot exists; removing the FG role is refused while an open QC lot exists. | ledger and role service after IM4 | implemented |
| IM11 | A negative GOOD balance is allowed only for an integration stock document posting. | ledger + DB CHECK | implemented |
| IM12 | Prodev BR12 protects a member item on every writer of a protected field: FG and RM edit, status, bulk status, Others bulk action, Trash, imports, role removal. A Prodev member stays FG-only: adding the RM role to an open member is refused, and Prodev adopts only items without an active RM role. | service after IM4 | implemented |
| IM13 | Demand and stock of a dual-role item: [flow.md#rm-planning](flow.md#rm-planning). Its stock counts once. | forecast RM planning | implemented |
| IM14 | A recipe item cannot be the recipe's own FG item. | service | implemented |
| IM15 | A PO line references `items` directly: a role item (RM, FG, or both) or a general item. A new PO line refuses a `DISCONTINUE` item. An open PO keeps its lines. RM Recommendation, Work Orders, and anchor groups stay on the RM role. | DB FK + service | implemented |
| IM16 | After the release, no code writes the old tables (K9). | arch test + grep gate | implemented |
| IM17 | The backfill stops with an error when a precondition BF-P1..BF-P12 fails ([data.md#backfill](data.md#backfill)). BF-P12 stops on a category slug collision after the suffixing of duplicates. | migration SQL | implemented |
| IM18 | Every old FG or RM id and slug resolves to its item through `item_legacy_refs`. Old documents keep their posted identity. | DB + service | implemented |
| IM19 | The supplier and price read filters of `rm.service.ts:44-74` stay on every read, report, and export. The fragrance write guard (`rm.service.ts:44-49,209-215`) applies to every writer of a shared field of an item that has a stored fragrance supplier link, whatever the state of its RM role: FG edit, bulk actions, imports, RM role removal, and RM role re-activation. The FG view exposes no RM-only field. | service after IM4 | implemented |
| IM20 | A mutation refreshes both views: both web query roots, and a sheet job per role from the roles before and after the mutation (upsert for an active role, delete for a removed role). | web hooks + service | implemented |
| IM21 | A canonical item slug never equals a legacy slug of another item. Slug lookup tries the canonical slug first, then the legacy slug of the menu's source (`FG` or `RM`). | backfill precondition + create and edit service | implemented |
| IM22 | The integration catalog keeps a tombstone for every FG that leaves the catalog, also after clean Trash, retention, and for FG `KA-0.4MM`. The tombstone stores the full catalog snapshot of the FG at that moment, so the response keeps the wire shape ([api.md#integration-api-apiintegrationv1](api.md#integration-api-apiintegrationv1)). | `item_catalog_tombstones` | implemented |
| IM23 | An integration stock document accepts an item that still exists and ever had the FG role: an active or removed `finish_good_details` row, or a trashed item. Catalog eligibility (active FG role) is separate. A SKU of an item removed by clean Trash is refused with 422, as today (`stock-document.service.ts:118-126`); clean Trash removes only items without posted history (`inventory/fg/fg.service.ts:715-759`). User decision on review r6 F37. | integration stock document service | implemented |
| IM24 | A general item is created, edited, and trashed only in the Purchase menu screen "Barang Umum", with `inventory:item:*`. It has a SKU, name, unit, category, and status. It never enters FG forecast, RM planning, recipes, Prodev, sales, or the integration catalog. | route + service | implemented |
| IM25 | A PO line of a general item is received without QC Incoming and without a stock posting: the receipt marks the line received. A PO line of a role item keeps the QC Incoming path (`QC_RECEIPT_REQUIRED`) and posts `item_stocks`. | purchase receipt service | implemented |
| IM26 | Supplier prices (`supplier_materials`) belong to the item: an RM, FG, or general item can have suppliers and prices for a PO. RM items keep the supplier section of the RM form. FG-only items and general items get a "Supplier & Harga" row action in their screen, with the write key of that screen. The fragrance guard (IM19) and the partial unique `supplier_materials_one_preferred_per_rm` apply per item, on the same column. | DB FK + service | implemented |
| IM27 | A general item has status `ACTIVE` or `DISCONTINUE` (default `ACTIVE`), never `NEW_LAUNCHING`. General endpoints accept only general items, and role endpoints only role items; the other kind answers 404. FG and RM imports refuse a row whose SKU belongs to a general item. | route + service | implemented |

Rules that this design replaces in other modules (their docs change in the plan):

| Module rule | Change |
|---|---|
| FG P1–P15 (pair, pair invariant, trigger) | removed: one item replaces the pair |
| FG F1–F3, forecast PS1–PS8 (paired FG stock setting) | removed: one balance (IM8, IM13) |
| Anchor group BR5, BR7, BR8, BR14 | changed: a member is an item with both roles; its line multiplier is 1; member stock = its item balance |
| QC handover to FG BR2, BR5, BR7 | changed: the handover moves the same item between warehouses; no pair read |
| QC handover to FG BR8 | kept for handovers received before the release, through IM18 |
| FG status values `PENDING`, `FAVOURITE` | removed: both map to `ACTIVE` |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an FG item, when an RM editor adds the RM role, then the item shows in the FG list and the RM list as one row with the badge "FG + RM". | route test + UI test |
| AC2 | Given a user with `inventory:rm:write` only, when they add the FG role, then 403 and nothing changes. | route test |
| AC3 | Given a dual-role item with a forecast of 100 and a stock of 40 in `FG_BOM` mode, then its RM need uses 100 and its stock is 40, counted once. | service test |
| AC4 | Given a dual-role item bought through a PO to an FG warehouse, when the QC handover is received, then the item balance moves from the QC warehouse to the FG warehouse. | service test |
| AC5 | Given an FG-only item outside a QC warehouse, when a posting sends `HOLD` or 2.5, then 422 and nothing is posted. Given the same item in a QC warehouse after a PO receipt, `HOLD` is accepted (IM10). | service test |
| AC6 | Given a role removal and a `HOLD` posting for the same item at the same time, then one waits on the item lock, and no `HOLD` balance exists on an item without the RM role outside a `QC_INCOMING` warehouse (IM10). | race test (T07) |
| AC7 | Given the backfill on a copy of production, then the reconciliation formulas of [data.md#reconciliation](data.md#reconciliation) hold, and the old tables keep their row counts. | migration test + run log |
| AC8 | Given an integration client after the release, then each catalog response matches the saved baseline shape, and each value equals the baseline or the approved value map. | route test |
| AC9 | Given a `DISCONTINUE` item, when a user adds it to a new PO, then 422; an open PO is unchanged. | route test |
| AC10 | Given a handover received before the release for an old pair, when it is reversed after the release, then the reverse posts the item mapped from the stored `fg_id`. | service test |
| AC11 | Given an FG role removed from a dual-role item, or an FG item cleaned from Trash, when the integration client runs an incremental sync from an old watermark, then it receives a tombstone for that FG. | route test |
| AC12 | Given pair F/R with slugs `bar`/`foo` and pair G/S with slugs `foo`/`baz`, then the backfill stops at BF-P9 and names both items. | migration test |
| AC14 | Given FG A with SKU X in Trash, when a user creates an item with SKU X, then 409; when an offline stock document arrives with `fg_code = X`, then it posts to A. | route test |
| AC16 | Given FG A with SKU X cleaned from Trash, when a user creates an item with SKU X, then 409 (registry); when a stock document with `fg_code = X` arrives, then 422 "FG code tidak dikenal", as today. Given a dual-role item whose FG role was removed, when an offline sale with its SKU arrives, then the document posts to that item. | route test |
| AC18 | Given a purchase staff member with `inventory:item:write`, when they create a general item and add it to a PO, then the PO line saves; when the PO is received, then the line is received without a QC Incoming and no `item_stocks` row changes. | route test |
| AC19 | Given an FG-only item, when purchase adds it to a PO with an FG warehouse destination, then the line saves, QC Incoming receives it as `HOLD` in the QC warehouse, the decision sets `GOOD`, and the handover posts it to the FG warehouse in `item_stocks`. | route + service test |
| AC20 | Given a general item, when an editor tries to add an FG or RM role, then 409. | route test |
| AC21 | Given a general item, then it is absent from the FG and RM lists, FG forecast, RM planning, recipe pickers, Prodev, and the integration catalog. | service test |
| AC22 | Given a general item with a PO line or a supplier price, when Trash then clean runs, then clean refuses it (Restrict); restore works; after a clean of an unreferenced general item its SKU stays in the registry. | route test |
| AC23 | Given a PO with one RM line and one general line: a partial general receipt of 3 of 10, then a second of 7, receives the line in full; a replay with the same idempotency key returns the first result; a parallel receipt over the remaining quantity is refused; the RM line still waits for QC; the PO status counts both lines. Reversing a general receipt needs a reason, changes no stock, and a replayed reversal returns the first result; a second reversal of the same receipt answers 409. | route + race test |
| AC24 | Given an FG-only item and a general item: an editor without fragrance access who saves a fragrance supplier gets 403; a reader without supplier or fragrance access gets the price rows filtered as on RM (IM19); two parallel preferred-supplier saves on each kind leave one preferred row. | route + race test |
| AC17 | Given a pending RM stock import job created before the release, when the release runs, then the job is drained by the old worker before the backup, or discarded; no old job runs on the new build. | release runbook check on the copy of production |
| AC15 | Given an RM-only item with an open QC lot of 10, when an editor adds the FG role, then the role is added; with an open lot of 2.5, then 409. | service test |
| AC13 | Given a dual-role item with a `HOLD` balance, when the FG stock view opens, then `HOLD` shows in its own column and not as REJECT. | service test + UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Role escalation by body | An RM editor sends FG fields in an RM body | 422 `VALIDATION_ERROR` (strict schema) | S10, IM6 | route test | implemented |
| AB2 | Double submit | The same create sent twice or in parallel | One item; the second gets 409 on the SKU | D13, S11 | race test | implemented |
| AB3 | HOLD after role removal | Parallel role removal and `HOLD` posting | One waits; no `HOLD` outside a QC warehouse for an item without the RM role | D14, IM10 | race test (T07) | implemented |
| AB4 | Cross-scope read | n/a: items are global master data with no scope (S05) | — | S09 | n/a | — |
| AB5 | Write to a frozen table | New code writes an old table | The arch test fails | IM16 | arch test | implemented |
| AB6 | Role added by import | An FG import row matches an RM-only item by SKU | Row error unless the actor has `inventory:fg:write`; other rows continue | IM6 | import test | implemented |
| AB7 | Status change by one role | An RM editor sets `DISCONTINUE` on a dual-role item | 403 | IM5 | route test | implemented |
| AB8 | Fractional FG quantity | A stock or issuance import sends 2.5 for an FG item | Row error | IM9 | import test | implemented |
| AB9 | Stale role check | An FG editor changes status while another user adds the RM role | The status write sees the new role after the lock and returns 403 | IM4, IM5 | race test (T07) | implemented |
| AB10 | Restore bypass | An RM deleter restores a trashed dual-role item, or an RM import revives it | 403, or a row error | IM5 | route + import test | implemented |
| AB11 | Prodev bypass through RM | An RM editor trashes or edits a Prodev member item | 409 Prodev guard | IM12 | route test | implemented |
| AB12 | RM field leak through FG | An FG reader requests a dual-role item | No supplier, price, or RM-only field in the response | IM19 | route test | implemented |
| AB13 | Fragrance guard bypass through FG | An actor with both write keys but no fragrance access renames a fragrance item through FG edit, bulk action, or import | 403, or a row error | IM19 | route + import test | implemented |
| AB15 | Fragrance guard bypass through role removal | An actor with FG write, RM write, and RM delete but no fragrance access removes the RM role, renames the item through FG, and re-activates the RM role | 403 at the removal (IM19) | IM19 | route test | implemented |
| AB16 | Stock-free receipt abuse | A user adds a role item to a PO as if it were general to skip QC | The receipt follows the item's kind, read under the item lock, not a client flag | IM25, S10 | route test | implemented |
| AB17 | Wrong item kind on an endpoint | A token with `inventory:item:*` calls a general endpoint with a role item slug, or an FG token calls an FG endpoint with a general slug | 404; no change | IM27, S05 | route test | implemented |
| AB18 | Import converts a general item | An FG or RM import row uses the SKU of a general item | Row error; the general item keeps no role | IM2, IM27 | import test | implemented |
| AB14 | Prodev finish on a dual-role item | An RM role is added to an open Prodev member, then finish changes its status | The RM add is refused (409 Prodev guard) | IM12 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D07 | Every quantity is `Decimal(18,2)`; FG whole numbers move to the ledger and issuance writers (IM9). The D07 text changes | One stock table (user decision D2) |
| D11 | `items`: soft delete + `items_archive` + retention job. Role rows: soft removal, archived with their item. `item_categories`: hard delete, P2003 → 409. Old tables: frozen | New soft-delete table (D11 rules 5–7); K1; tombstones (F17) |
| D13 | Role-dependent rules live in the services under the item lock, not in a CHECK | A CHECK cannot read the role table |
| D14 | Global item lock order: item ids ascending, before any balance row | Recipes, Prodev, PO, and imports lock several items |
| H06 | Endpoint paths stay. Breaking: status values, pair fields, the pair endpoint. Frontend ships in the same branch. Integration API: same wire shape | Q4 |
| Deploy | One atomic release with API and worker stopped during the backfill | User decision on review r1 F1 |
| schema-design §1 | 1:1 role tables: different keys and read paths per role | schema-design §1 |
| S05 | No scope: global master data | Same as FG and RM today |
| DS-F04 | The create dialog keeps one role; the second role comes from a row action. The design adds no field to it | User decision on review r1 F23. The current FG create dialog already holds 9 fields plus planning and grouping (`fg-form-fields.tsx:37-115`, `create.tsx:83-96`, since 2026-10-09): existing debt, out of scope (AGENTS.md coding guideline 6) |

## Open questions

- The count of pairs and conflicts in current production — owner: agent (read-only recount), blocks: the release run, not the design.
- The FG create dialog exceeds DS-F04 today (9 fields, more than one group). Fixing it is a separate frontend task — owner: user, blocks: nothing in this design.
