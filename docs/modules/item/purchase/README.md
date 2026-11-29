# Item purchase data

Status: planned ([plan](../../../plans/2026-11-29-item-purchase-data.md), approved 2026-11-29), slice S2 of the item master, branch `feature/item-fg-purchase` (from `origin/staging` cbafcb160)
Owner modules: backend `apps/api/src/modules/application/item/` (extends slice 1); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Parent: [item module README](../README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../slices-todo.md) → S2 and S2B (rewritten by this discovery, see Clarifications)
Design: [ui.md](ui.md) (SA), [api.md](api.md), [data.md](data.md), [flow.md](flow.md) (ARC), 2026-11-29

## Purpose

An item has no purchase data today. Slice S2 adds the supplier rows of an item (supplier, unit price, currency, MOQ, lead time, preferred) for RM items and for FG items, and the FG item setting "Rencanakan Pembelian". The setting marks an FG item that is bought from a supplier, so that RM Recommendation can count it in slice S3 (parent T2, T3).

S2 stores and shows this data. No other module reads it yet. Import and export of the purchase columns come in slice S2B.

## Problem and impact

- **Problem.** The `items` table has no supplier, price, MOQ, lead time, or purchase setting (`apps/api/prisma/schema.prisma:3772-3809`). Slice S3 (RM Recommendation reads items) and S4 (PO accepts items) need this data for RM items and for bought FG items. Today it exists only for RM, in `supplier_materials`, keyed by `raw_material_id`.
- **Who has it.** Master data editors (FG and RM item screens); later, planners (RM Recommendation, S3) and Purchase staff (PO, S4).
- **Outcome.** An editor keeps up to 5 supplier rows on each RM item and on each FG item with "Rencanakan Pembelian" on, and turns the setting on or off for one FG item or a selection.
- **Success signal.** In staging, an editor enters the suppliers of an RM item and of a bought FG item through the item screens, finds the items with the supplier filter, and sees the same rows on the detail. Every existing test of the other modules passes without a change.
- **Non-goals.** See Scope → Out of scope.
- **Affected modules and data.** Changed: `item` (schema, contract, API, screens). Read only: `suppliers` (the supplier master, its trash, and its permissions). No other module changes.

## Codebase findings

Discovery on `origin/staging` cbafcb160, 2026-11-29.

- Exists: `Item` has `type`, `sku`, the common fields, the FG fields `size_id` and `gender`, the RM field `min_stock`, `is_others`, and `version` (`apps/api/prisma/schema.prisma:3772-3809`). It has no purchase data and no relation to `suppliers`.
- Exists: RM purchase data lives in `SupplierMaterial` (`supplier_materials`): `supplier_id`, `raw_material_id`, `unit_price Decimal(20,4)`, `currency` (required), `min_buy Decimal(18,2)?` (MOQ), `lead_time Int?`, `is_preferred`; unique `(supplier_id, raw_material_id)`; partial unique index "one preferred per RM"; FK to the RM `onDelete: Cascade`, FK to the supplier `onDelete: Restrict` (`schema.prisma:1763-1785`).
- Exists: the RM request contract `RequestSupplierMaterialSchema`: `supplier_slug` or an inline `supplier` (name, country, source, currency), `unit_price` (`UnitPriceSchema`: 0 to 1,000,000,000, at most 4 decimals, `packages/shared/src/lib/unit-price.ts:8`), `currency`, `min_buy` ≥ 0, `lead_time` whole number > 0, `is_preferred` (`packages/shared/src/inventory/rm/rm.schema.ts:16-38`).
- Exists: at most 5 suppliers per RM and at most one preferred (`rm.schema.ts:41-48`). An RM that already has more than 5 stays editable but cannot grow (`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:98-114`). Items are new, so no item has more than 5.
- Exists: a supplier sent twice in one RM request keeps its last row without an error (`rm-write.shared.ts:83`).
- Exists: a supplier in Trash is refused: "Supplier sudah dihapus, restore dulu via halaman Supplier" (`rm-write.shared.ts:42-45`). A new supplier is created inline, one call per new supplier (`rm-write.shared.ts:69-80`). The RM form does this under `inventory:rm:write`, without `supplier:create`.
- Exists: supplier access on RM. A supplier row is visible only with `supplier:read` (general supplier) or `supplier:fragrance:read` (fragrance supplier) (`apps/api/src/modules/application/inventory/rm/rm.controller.ts:13`, `rm.service.ts:42,62`). Without fragrance access, any edit of an RM with a fragrance link, or one that adds a fragrance supplier, is refused with 403 (`rm.service.ts:43-49`, called on every update at `rm.service.ts:208,214`). S2 narrows the refusal to supplier changes (BR8): the item fields are not supplier data, and an edit that omits `suppliers` keeps the rows (DESIGN r1 A1). The response field `can_edit` tells the screen (`rm.service.ts:61`).
- Exists: the RM list filters by `supplier_slug` and its search also matches the supplier name, both under the same access rule (`rm.service.ts:91,98`).
- Exists: lock order for supplier links: supplier rows `FOR KEY SHARE` first, then the RM row, then the links (`rm-write.shared.ts:55-58`, D14). PO submit locks the supplier before the RM.
- Exists: the supplier module soft-deletes a supplier without a link check; Clean Trash runs `deleteMany` on trashed suppliers (`apps/api/src/modules/application/suppliers/supplier.service.ts:190-229`). The `Restrict` FK of `supplier_materials` blocks the delete of a linked supplier.
- Exists: bulk Others on items locks the selected rows in id order, refuses the whole batch with 409 `CONFLICT` and the SKUs when one row is missing or in Trash, and updates in one statement (`apps/api/src/modules/application/item/shared/item-others.shared.ts:20-45`).
- Exists: the FG setting `count_fg_stock_in_rm_planning` (F1–F3) and the planning rules PS1–PS6 count the stock of a paired FG in RM Recommendation (`schema.prisma:480`, `docs/modules/forecast/paired-fg-stock/README.md`). It belongs to the pair, which S5 removes. Its successor for items is a planning rule of S3 (D8, D14).
- Exists: the FG Builder of slice 1 has the item steps only; "recipe, forecast, and supplier steps come with their slices" (parent Clarifications 2026-11-27).
- Exists: the item import and export CSV use the same columns, so an export file imports again (parent BR11). The RM import has the columns `MOQ`, `LEAD TIME`, `SUPPLIER` (supplier code), and `PRICE` (`packages/shared/src/inventory/rm/import/import.schema.ts:12-16`).
- Data (local development database `flamboyan`, read-only, 2026-11-29; not production): 539 `supplier_materials` rows; 446 of 451 live RM have at least one supplier; at most 2 suppliers per RM; all 77 live paired RM have suppliers; 511 rows have a lead time and 519 an MOQ; currencies IDR 333, CNY 147, USD 59. 5 live FG have `count_fg_stock_in_rm_planning` on. The development database has no `items` table yet (it is behind `staging`).
- Practice: a product keeps one vendor line per supplier with its own price, minimum quantity, and delivery lead time. Source: Odoo 18 documentation, "Requests for quotation" → vendor pricelist columns Quantity, Unit Price, Delivery Lead Time, <https://odoo.com/documentation/18.0/applications/inventory_and_mrp/purchase/manage_deals/rfq.html> (search result, 2026-11-29).
- Practice: a purchasing info record holds the terms of one material and one vendor: net price, planned delivery time, standard quantity, and minimum quantity. Source: SAP Help, "Purchasing Info Record", <https://help.sap.com/saphelp_afs65/helpdata/en/e3/b8fd38a8ab913de10000000a114084/content.htm> (search result, 2026-11-29). Sources disagree on whether the minimum quantity is enforced; ERP keeps MOQ as information, as `min_buy` today.
- Recommendation: a new item supplier table beside `items`, with the shape of `supplier_materials` and the RM rules above, keyed by the item. Reason: S3 and S4 then read one source for RM items and bought FG items, and the rules that users know from the RM form stay the same.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Master data editor | See the supplier rows and the setting of FG items | `item:fg:read` (exists) + `supplier:read` / `supplier:fragrance:read` per row | global master data | planned (2026-11-29-item-purchase-data) |
| Master data editor | Change the setting, bulk set it, and change the supplier rows of FG items | `item:fg:write` (exists) | global master data | planned (2026-11-29-item-purchase-data) |
| Master data editor | See the supplier rows of RM items | `item:rm:read` (exists) + `supplier:read` / `supplier:fragrance:read` per row | global master data | planned (2026-11-29-item-purchase-data) |
| Master data editor | Change the supplier rows of RM items | `item:rm:write` (exists) | global master data | planned (2026-11-29-item-purchase-data) |
| Master data editor | Add or edit a fragrance supplier row, or edit an item that has one | the write key above + `supplier:fragrance:read` | global master data | planned (2026-11-29-item-purchase-data) |

No new permission key (D10, user 2026-11-29). A system position passes every permission check.

## Scope

In scope (S2):
- The FG item setting "Rencanakan Pembelian": form, FG Builder, detail, list column, list filter, bulk set.
- Supplier rows on RM items and on FG items with the setting on: create, edit, detail, the supplier filter and the supplier name search on both item lists.
- The FG Builder purchase step and the supplier section of the RM side panel form.

Out of scope:
- Import and export CSV and print of the purchase columns and the setting: slice S2B (user, 2026-11-29). Until then, import, export, and print keep the slice 1 columns.
- Any reader of the setting or the supplier rows: RM Recommendation (S3), PO and QC (S4), recipe materials, Prodev. Each keeps reading `supplier_materials` and FG/RM.
- The planning meaning of the setting: usage source (D8), stock counting, and the fate of `count_fg_stock_in_rm_planning` (D14). They belong to S3.
- A backfill from `supplier_materials` or the paired RM. Items have no link to FG or RM (parent BR18); editors enter rows by hand now, or by CSV after S2B.
- Price history and price validity dates. Today `supplier_materials` keeps only the current price.
- A rule that the MOQ limits a PO quantity. MOQ stays information, as `min_buy` today.
- A change to the old RM, FG, or supplier screens.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Every FG item has the setting "Rencanakan Pembelian", off by default. An RM item never has it; a request that sends it for an RM item is refused. | user, 2026-11-29 (T2, label); parent BR6 pattern | contract + DB CHECK | planned (2026-11-29-item-purchase-data) |
| BR2 | An RM item can have supplier rows. An FG item can have supplier rows only while "Rencanakan Pembelian" is on. | user, 2026-11-29 (Q1, Q3) | contract + service | planned (2026-11-29-item-purchase-data) |
| BR3 | A supplier row holds: supplier, unit price, currency, MOQ (optional), lead time in days (optional), and preferred. | user, 2026-11-29 (Q2); `rm.schema.ts:26-34` | contract + DB | planned (2026-11-29-item-purchase-data) |
| BR4 | An item has at most 5 supplier rows and at most one preferred row. A supplier appears at most once per item. | `rm.schema.ts:41-48`; user, 2026-11-29 (Q2); "at most once" refusal: ASSUMPTION A2 | contract + DB unique | planned (2026-11-29-item-purchase-data) |
| BR5 | The unit price is 0 to 1,000,000,000 with at most 4 decimals. The currency is required. The MOQ is 0 or more with at most 2 decimals. The lead time is a whole number of days, 1 or more. | `unit-price.ts:8`; `rm.schema.ts:29-34`; `schema.prisma:1767-1774` | contract + DB | planned (2026-11-29-item-purchase-data) |
| BR6 | An edit that turns "Rencanakan Pembelian" off is refused while the FG item keeps supplier rows. The same edit may remove every row and turn the setting off together. A create or edit that sends supplier rows with the setting off is refused. | user, 2026-11-29 (Q3) | contract + service | planned (2026-11-29-item-purchase-data) |
| BR7 | A supplier row picks a live supplier from the supplier master, or creates a new supplier inline (name, country, source, currency). A supplier in Trash is refused with "Supplier sudah dihapus, restore dulu via halaman Supplier". | user, 2026-11-29; `rm-write.shared.ts:42-45,69-80` | service | planned (2026-11-29-item-purchase-data) |
| BR8 | An actor sees a supplier row only with `supplier:read` for a general supplier or `supplier:fragrance:read` for a fragrance supplier. Without `supplier:fragrance:read`, an edit that adds a fragrance supplier, or that changes the supplier rows of an item with a fragrance row, is refused with 403. | `rm.controller.ts:13`; `rm.service.ts:42-49,61-62` | service + controller | planned (2026-11-29-item-purchase-data) |
| BR9 | The setting and the supplier rows of an FG item change with `item:fg:write`; the supplier rows of an RM item change with `item:rm:write`. They are visible with `item:fg:read` / `item:rm:read`, under BR8. | user, 2026-11-29 (D10) | route | planned (2026-11-29-item-purchase-data) |
| BR10 | Bulk "Rencanakan Pembelian" sets the setting on or off for 1 to 500 selected FG items, all or nothing. Bulk off refuses the whole batch when a selected item has supplier rows, and the reply lists their SKUs. | user, 2026-11-29; bulk Others (`item-others.shared.ts:20-45`, parent BR22) | service | planned (2026-11-29-item-purchase-data) |
| BR11 | The FG item list shows the column "Rencanakan Pembelian" (Ya / Tidak) and a filter for it. | user, 2026-11-29 | API + UI | planned (2026-11-29-item-purchase-data) |
| BR12 | The FG item list and the RM item list filter by one supplier, and the list search also matches the supplier name. Both obey BR8: a supplier the actor cannot see never matches. | user, 2026-11-29; `rm.service.ts:91,98` | API + UI | planned (2026-11-29-item-purchase-data) |
| BR13 | The FG Builder shows a purchase step while "Rencanakan Pembelian" is on. The RM side panel form has a supplier section. A supplier edit sends the item `version`; a stale one is refused with 409 `STALE_VERSION`. | parent Clarifications 2026-11-27 (builder steps per slice); parent D12 | UI + service | planned (2026-11-29-item-purchase-data) |
| BR14 | Trash keeps the supplier rows and restore brings them back. A permanent delete of the item (Hapus Permanen, Clean Trash, retention) deletes its supplier rows. A supplier with item supplier rows cannot be deleted permanently from the supplier Trash. | `schema.prisma:1777-1778` (Cascade item side, Restrict supplier side), parent BR9 | DB FK | planned (2026-11-29-item-purchase-data) |
| BR15 | Every change of the setting or the supplier rows writes the activity log with the values before and after. | parent BR17; AGENTS.md → Backend rules | controller | planned (2026-11-29-item-purchase-data) |
| BR16 | Import CSV, export CSV, and print keep the slice 1 columns in S2. Slice S2B adds the purchase columns and the setting to all three together. | user, 2026-11-29; parent BR11 | contract | planned (2026-11-29-item-purchase-data) |
| BR17 | No other module reads the setting or the item supplier rows in S2. RM Recommendation, PO, QC, recipe materials, Prodev, and the old FG, RM, and supplier screens keep their behavior. | parent BR18; slices S3, S4 | tests of those modules | planned (2026-11-29-item-purchase-data) |

## Acceptance criteria

Examples use FG item `GOR-30` "GORGEOUS TUBEROSE 30ML", RM item `BTL-30` "Botol 30ML", general supplier "PT Kaca Jaya" (IDR), and fragrance supplier "Aroma Prima" (USD).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a new FG item `GOR-30` created without the setting, when the editor opens its detail, then "Rencanakan Pembelian" shows "Tidak" | FG item detail | route test |
| AC2 | BR1 | Given RM item `BTL-30`, when a request sends "Rencanakan Pembelian" = true for it, then the request is refused with a field error and the item does not change | - | route test |
| AC3 | BR2, BR3 | Given RM item `BTL-30` without supplier rows, when an editor with `item:rm:write` and `supplier:read` saves one row: PT Kaca Jaya, unit price 2500.5, IDR, MOQ 1000, lead time 14, preferred, then the detail lists that row with the same values | RM item form | route test |
| AC4 | BR2, BR6 | Given FG item `GOR-30` with the setting off, when an edit sends one supplier row and keeps the setting off, then the edit is refused with a field error on the supplier rows | FG Builder | route test |
| AC5 | BR2 | Given FG item `GOR-30`, when an editor turns the setting on and adds PT Kaca Jaya, unit price 85000, IDR, in one edit, then the detail shows "Rencanakan Pembelian: Ya" and one supplier row | FG Builder | route test |
| AC6 | BR4 | Given RM item `BTL-30`, when an edit sends 6 supplier rows, then it is refused with "Maksimal 5 supplier per item" | RM item form | contract test |
| AC7 | BR4 | Given RM item `BTL-30`, when an edit sends 2 rows with preferred on, then it is refused with "Hanya satu supplier yang boleh preferred" | RM item form | contract test |
| AC8 | BR4 | Given RM item `BTL-30`, when an edit sends PT Kaca Jaya on 2 rows, then it is refused with a field error on the second row | RM item form | contract test |
| AC9 | BR5 | Given RM item `BTL-30`, when a row has unit price 12.34567, then it is refused with "Maksimal 4 angka desimal"; a row with lead time 0, or without a currency, is refused with a field error | RM item form | contract test |
| AC10 | BR6 | Given FG item `GOR-30` with the setting on and 1 supplier row, when an edit turns the setting off and keeps the row, then the edit is refused and the item keeps the setting and the row | FG Builder | route test |
| AC11 | BR6 | Given FG item `GOR-30` with the setting on and 1 supplier row, when one edit removes the row and turns the setting off, then the item has the setting off and 0 supplier rows | FG Builder | route test |
| AC12 | BR7 | Given no supplier "CV Botol Baru", when an editor adds a row with a new supplier "CV Botol Baru", Indonesia, LOCAL, IDR, then the supplier exists in the supplier master and the row links to it | RM item form | route test |
| AC13 | BR7 | Given supplier PT Kaca Jaya in the supplier Trash, when an edit sends it on a row, then the edit is refused with "Supplier sudah dihapus, restore dulu via halaman Supplier" | RM item form | route test |
| AC14 | BR8 | Given RM item `BTL-30` with rows PT Kaca Jaya and Aroma Prima, when an actor with `item:rm:read` and `supplier:read` but without `supplier:fragrance:read` opens the detail, then only the PT Kaca Jaya row shows | RM item detail | route test |
| AC15 | BR8 | Given the same item and actor with `item:rm:write`, when the actor edits any supplier row of `BTL-30`, then the edit is refused with 403 | RM item form | route test |
| AC16 | BR8 | Given RM item `BTL-30` without fragrance rows, when an actor without `supplier:fragrance:read` adds Aroma Prima, then the edit is refused with 403 | RM item form | route test |
| AC17 | BR9 | Given an actor with `item:fg:read` only, when the actor turns the setting on for `GOR-30`, then the request is refused with 403; without a token, it is refused with 401 | - | route test |
| AC18 | BR10 | Given 3 live FG items with the setting off, when an editor runs bulk "Rencanakan Pembelian" on for the 3, then all 3 have the setting on | FG item list | route test |
| AC19 | BR10 | Given `GOR-30` (setting on, 1 supplier row) and 2 other FG items (setting on, 0 rows), when an editor runs bulk off for the 3, then the batch is refused, the reply lists `GOR-30`, and all 3 keep the setting on | FG item list | route test |
| AC20 | BR10 | Given 501 selected FG items, when bulk runs, then it is refused with a field error | - | contract test |
| AC21 | BR11 | Given `GOR-30` with the setting on and 1 FG item with it off, when the list filter "Rencanakan Pembelian: Ya" applies, then only `GOR-30` shows, with "Ya" in the column | FG item list | route test |
| AC22 | BR12 | Given `BTL-30` with PT Kaca Jaya, when the RM item list filters by PT Kaca Jaya, or searches "kaca", then `BTL-30` shows | RM item list | route test |
| AC23 | BR12 | Given `BTL-30` with Aroma Prima only, when an actor without `supplier:fragrance:read` searches "aroma", then `BTL-30` does not show | RM item list | route test |
| AC24 | BR13 | Given two editors open `GOR-30` at version 3, when both save supplier edits, then the first save succeeds and the second is refused with 409 `STALE_VERSION` | FG Builder | route test |
| AC25 | BR14 | Given `BTL-30` with 2 supplier rows, when it goes to Trash and is restored, then it still has the 2 rows; when it is deleted permanently, then its rows are gone | RM item list | route test |
| AC26 | BR14 | Given supplier "CV Botol Baru" in the supplier Trash with 1 item supplier row, when Clean Trash runs in the supplier module, then the supplier stays and the row stays | Supplier | route test |
| AC27 | BR15 | Given `GOR-30` with 1 supplier row, when the unit price changes from 85000 to 87500, then the activity log row holds the row before and after | - | route test |
| AC28 | BR16 | Given FG items with supplier rows, when an editor exports the FG item CSV, then the columns equal the slice 1 columns, and the file imports again without a row error | FG item list | route test |
| AC29 | BR17 | Given item supplier rows exist, when the existing suites of RM Recommendation, PO, QC, recipe materials, and supplier run, then they pass without a change | - | existing suites |

QA scope: report needed: black box AC1–AC29, white box BR1–BR17.

## Abuse cases

The slice touches prices (money) and permissions.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hidden fragrance supplier | An actor without `supplier:fragrance:read` sends the slug of a fragrance supplier, or edits an item with a fragrance row through the API | 403; no row changes (AC15, AC16) | S10, BR8 | route test | planned (2026-11-29-item-purchase-data) |
| AB2 | Concurrent supplier edits | Two saves of the same item in parallel | One succeeds; the other gets 409 `STALE_VERSION`; never two preferred rows (DB partial unique) | D12, D14, BR4, BR13 | route test (parallel) | planned (2026-11-29-item-purchase-data) |
| AB3 | Setting off against a new row | Bulk off and an edit that adds a supplier row run in parallel on `GOR-30` | Never an FG item with the setting off and supplier rows; one of the two is refused | D14, BR6, BR10 | route test (held-lock race) | planned (2026-11-29-item-purchase-data) |
| AB4 | Cross-type id | An RM item id is sent to an FG item route (detail, edit, bulk), or the reverse | 404 or the bulk refusal of BR10; the item of the other type does not change | S09 (type scope), parent BR14 | route test | planned (2026-11-29-item-purchase-data) |
| AB5 | Formula in a supplier name | An inline new supplier name starts with `=`, `+`, `-`, or `@` | Stored as typed: the supplier name has no formula guard today (`rm.schema.ts:17`). S2 has no CSV output. S2B neutralizes the cell in the export (`export-csv`) | S06 | S2B export test | proposed (S2B) |
| AB6 | Tampered setting on an RM item | A request sends the setting, or an FG-only field, for an RM item | Refused (AC2) | BR1, parent BR6 | route test | planned (2026-11-29-item-purchase-data) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Supplier rows are hard-deleted with their item; no own Trash | They are part of the item record, as `supplier_materials` today (Cascade) |
| D12 | Supplier edits use the item `version` (409 `STALE_VERSION`) | Parent D12; one item record, one version |
| D14 | Lock order: supplier rows, then the item row, then its supplier rows | Same order as the RM writer and PO submit (`rm-write.shared.ts:55-58`) |
| D13 | Unique `(item_id, supplier_id)`, partial unique on the preferred row, CHECKs on price, MOQ, lead time, and `plan_purchase` | The database holds each one-table invariant ([data.md](data.md)) |
| H06 | Additive contract: new optional request fields, new response fields, one new route | Slice 1 clients keep working |
| BR6 | Setting off with rows is a service check under the item row lock, not a DB constraint | The rule spans two tables ([data.md](data.md) → Invariants) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; user, 2026-11-29 |
| C2 | Actors, permissions, scope | Clear | user D10; BR8 from `rm.service.ts:42-49`; global master data, no organization scope (S09) |
| C3 | Scope and non-goals | Clear | user: S2B for import, export, print; S3 for the planning meaning |
| C4 | Rules and examples | Clear | BR1–BR17, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | BR14, D11; delete follows the item |
| C6 | States and transitions | Clear | The setting is on or off; any change by `item:fg:write`, limited by BR6; item statuses unchanged (parent BR7) |
| C7 | UX flow and list mode | Clear | BR11–BR13; lists stay paged (parent BR16); screens detailed in `ui.md` by `feature-design` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; BR6 race in AB3 |
| C9 | Integrations and background work | N/A | No job, sheet, storage, or integration API change in S2 (import is S2B) |
| C10 | Non-functional, privacy, compliance | Clear | Price precision BR5; audit BR15; at most 5 rows per item, 500 items per bulk; no personal data |
| C11 | Impact on modules and the contract | Clear | `item` schema, `@erp/shared/item`, item routes and screens; readers unchanged (BR17) |
| C12 | Terminology | Clear | "Rencanakan Pembelian" approved by the user, 2026-11-29; supplier, MOQ, lead time exist on the RM screens |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-11-29

- Q: Which item types get purchase data in S2? → A: RM items and FG items (user). Reason: S3 reads both; the old S2 text assumed RM already had it. Applied: BR2, Scope.
- Q: Shape of the purchase data? → A: Per supplier row: supplier, price + currency, MOQ, lead time, preferred; at most 5, one preferred, as RM today (user). Applied: BR3, BR4, BR5.
- Q: FG item supplier rows only while the setting is on? → A: Yes; turning the setting off is refused while rows exist (user). Applied: BR2, BR6.
- Q: Purchase columns in import CSV? → A: Yes, but in slice S2B, not S2 (user). Q: Export too? → A: Export goes with S2B, so parent BR11 stays true (user). Applied: BR16, Scope, `slices-todo.md` → S2B.
- Q: Permission for the setting and the supplier rows (D10)? → A: `item:fg:write` / `item:rm:write`, no new key (user). Applied: BR9.
- Q: Supplier source in the form? → A: Pick from the supplier master or create inline, as the RM form (user). Applied: BR7.
- Q: The setting on the FG item list? → A: Column, filter, and bulk set; rename the label to readable text that says its purpose (user). Label rounds: "Dibeli dari supplier", "Ikut Rekomendasi RM", "Produk beli jadi" refused; then "Rencanakan Pembelian" chosen over "Sumber Pengadaan", "Hitung Kebutuhan Beli", "Diadakan lewat PO" (user). Applied: BR1, BR10, BR11.
- Q: Supplier filter and supplier name search on the item lists? → A: Yes, on both lists, with the fragrance access rule (user). Applied: BR12.
- Applied without a question (old RM behavior, L327): fragrance access BR8, trashed supplier refusal BR7, field limits BR5, delete behavior BR14, bulk all-or-nothing BR10 (bulk Others pattern).
- DESIGN r1 A1 (2026-11-29): BR8 refuses only supplier changes; the other item fields of an item with a fragrance row stay editable. The old RM refused the whole edit. Applied: ui.md, api.md; BR8 text unchanged.
- ASSUMPTION A1: the planning meaning of the setting (usage source D8, stock counting, `count_fg_stock_in_rm_planning` D14) is decided in S3; S2 only stores and shows the setting.
- ASSUMPTION A2: a supplier sent twice in one item request is refused (AC8). The RM writer keeps the last row silently (`rm-write.shared.ts:83`); a refusal makes the input error visible.
- ASSUMPTION A3: no backfill. Editors enter supplier rows by hand in S2, or by CSV after S2B (parent BR18: items have no link to FG or RM).

### Session 2026-11-29 (design, SA)

- Q: Where do the setting and the supplier rows go in the FG Builder? → A: A new step "Pembelian" between Detail and Tinjau (user). Applied: ui.md.
- Q: Supplier row editor in the side panel? → A: One card per supplier row (user). Applied: ui.md.
- Q: Turning the setting off with rows in the form? → A: A confirm dialog, then the rows are cleared in the form and removed on save (user). Applied: ui.md, BR6 unchanged.
- Applied without a question (old RM screens, L327): list column "Supplier" with hover card (`inventory/rm/components/table/columns.tsx:107-128`), the "≈ Rp" hint for a foreign currency (`rm-supplier-table.tsx:141,207`; removed by CODE review r1 F1a-2: FA10), and the read-only state for an item with an unreadable supplier row (`inventory/rm/components/form/edit.tsx:98`).

## Ready

Ready: 2026-11-29, user (SA = Mikael). A1–A3 accepted as defaults. Next: SA (`ui.md` requirements in `feature-design` step 6 part A).

SA hand-off (2026-11-29, Mikael): `ui.md` written. Self-review part A: pass. Every user answer is in the docs; no invented rule (A1–A3 are ASSUMPTION rows); every AC is a route, contract, or suite test or a QA case; every screen has a flow entry and an Elements table; the permission matrix has no empty cell; the Screen design decisions table comes before the Elements tables. SA executor: orchestrator (claude:opus-5-5). Open questions for ARC: the name of the setting column (ui.md uses `plan_purchase`); the supplier lookup endpoint for the picker; the shape of `can_edit_suppliers`; whether `PUT` without `suppliers` keeps the rows. Next: ARC.

## Open questions

None.
