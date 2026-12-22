> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Item

Status: implemented (plan 1 and plan 1a, PR #494; on `staging` since 2026-11-28, reverted from `main` by PR #499)
Owner modules: backend `apps/api/src/modules/application/item/` (new); contract `packages/shared/src/item/` (new); frontend `apps/web/src/features/item/` (new)
Plans: [plan 1 — foundation](../../plans/2026-11-27-item-foundation.md), [plan 1a — FG Builder](../../plans/2026-11-27-item-fg-builder.md) (approved 2026-11-27)
Slice S1b (item issuance): [issuance/README.md](issuance/README.md)
Slice S2 (item purchase data, "Rencanakan Pembelian"): [purchase/README.md](purchase/README.md)
Base paths: `/api/app/item/fg`, `/api/app/item/rm`, `/api/app/item/category` ([api.md](api.md)). Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Input: PR #346 (`origin/feature/item-master`) and the v2 draft of 2026-11-26 are history. The first slice 1 discovery of 2026-11-27 (commit 105ec35d0, "expand FG and RM into `items`") is replaced by this README: the user chose a new module (Clarifications 2026-11-27, round 3).

## Purpose

ERP stores goods in two modules: Finish Goods (FG, `finish_goods`) and Raw Material (RM, `raw_materials`). A good that is sold and also bought exists twice, with a pair link (`paired_fg_id`). The pair exists only so that RM Recommendation can plan the purchase of that good.

The target stores each good once as an **item** in a new module. An item has exactly one **type**: FG or RM. The FG and RM modules are removed at the end. Every other module moves from FG and RM to items, one slice at a time.

**Slice 1** (this branch) builds the new module: the item master for both types, one item category list, import and export CSV, and Trash. The user fills it by hand or by CSV import. No data migration runs in slice 1. FG, RM, and every other module stay as they are.

## Problem and impact

- **Problem.** One physical good can have two records, two codes, and two balances. The pair link and its rules (FG P1–P15, F1–F3) exist only to feed RM Recommendation.
- **Who has it.** Master data editors (FG and RM menus), planners (RM Recommendation), Purchase staff, QC, and warehouse staff.
- **Outcome of slice 1.** Master data editors can keep FG items and RM items in the new module, with one SKU per good, through screens with the same flow as "Daftar Produk" and "Daftar RM".
- **Outcome of the target.** One record per good; no pair; RM Recommendation counts FG items that have the flag "Bisa hitung rekomendasi"; the FG and RM modules are gone.
- **Success signal of slice 1.** An editor creates, edits, imports, exports, trashes, and restores FG items and RM items in staging. Every existing test of the other modules passes without a change.
- **Non-goals of slice 1.** See Scope → Out of scope.
- **Affected modules and data.** New: `item`. Changed: the sidebar (two new menu entries), the permission registry (new keys), and roles (grant of the new keys). No existing table changes.

## Codebase findings

Discovery on `origin/main` 93903b7bb, 2026-11-27.

- Exists: FG fields: `code` (unique, 100 chars), `slug`, `name`, `gender` (`GENDER`: WOMEN, MEN, UNISEX), `status` (`FGStatus`, 5 values), `category_id`, `size_id`, `unit_id`, `description`, `is_others` (`apps/api/prisma/schema.prisma`, model `FinishGood`). FG sizes are integers in `finish_good_sizes` (model `FinishGoodSize`).
- Exists: RM fields: `barcode` (unique, 50 chars, optional), `slug`, `name`, `min_stock`, `unit_id`, `raw_mat_categories_id`, `is_others` (`schema.prisma:949`).
- Exists: FG and RM categories have no CRUD screen. `master/fg-category` has only `GET /` (`apps/api/src/modules/application/master/fg-category/`); forms and imports create categories on the fly. The FG and RM category lists are global lookups without `requirePerm` (AGENTS.md → Backend rules, BSEC001).
- Exists: FG and RM routes use three keys each: `read`, `write`, `delete` (`inventory/fg/*.route.ts`, `inventory/rm/*.route.ts`; `packages/shared/src/rbac/permissions.ts:49-61`). Import runs under `write`, export under `read`.
- Exists: the FG and RM lists use paged mode (`apps/web/src/features/inventory/fg/components/index.tsx`, `.../rm/components/index.tsx`). ADR 0013 bounds every paged list with a 10,000-row list window (`docs/architecture/0013-list-offset-window.md`).
- Exists: the RM barcode refuses a leading `'`, `=`, `+`, `-`, `@`, tab, or CR (`packages/shared/src/inventory/rm/rm.schema.ts:54`).
- Exists: D11 requires, for a new soft-delete table, a partial index on active rows and a retention job: archive unreferenced rows after 90 days, hard-delete archive rows after 365 days (`.agents/skills/backend-dev-flow/references/rules.md:119`).
- Exists: RM import revives a trashed RM with the same barcode (`inventory/rm/import/bulk/bulk.upsert.ts:183`).
- Data (local development database, read-only, 2026-11-27; not production): 374 FG, 452 RM, 77 pairs. Every pair has FG code = RM barcode. An initial CSV import of this size fits one import file.
- Data (same database): 7 FG codes equal the barcode of a different good. Example: FG `A10M-GOR` "GORGEOUS TUBEROSE" uses RM `A10M-GOR` "ATOMIZER 10ML MAGNET …" as one of 6 recipe lines. With SKU = old code (BR3), these 7 goods cannot both get their old code. The user picks a new SKU for one side during the manual input.
- Practice: replace a legacy part with a new one beside it, move callers one by one, then remove the old part. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (known reference; not re-read in this session).
- Practice: one product record that can be sold, bought, or both. Source: Odoo 18 documentation, "Product type", <https://www.odoo.com/documentation/18.0/fr/applications/inventory_and_mrp/inventory/product_management/configure/type.html> (read 2026-11-26). The target keeps one type per item and adds a purchase flag on FG items instead.
- Recommendation: a new `item` module with one `items` table (type FG or RM, type-specific columns nullable and checked by type), one `item_categories` table, the screens copied from the FG and RM flows, and no link to `finish_goods` or `raw_materials` in slice 1. Reason: zero blast radius on existing modules; the SKU is the later mapping key (BR3).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Master data editor | See FG items, export | `item:fg:read` | global master data | proposed |
| Master data editor | Create, edit, import FG items | `item:fg:write` | global master data | proposed |
| Master data editor | Trash, restore, Clean Trash FG items | `item:fg:delete` | global master data | proposed |
| Master data editor | See RM items, export | `item:rm:read` | global master data | proposed |
| Master data editor | Create, edit, import RM items | `item:rm:write` | global master data | proposed |
| Master data editor | Trash, restore, Clean Trash RM items | `item:rm:delete` | global master data | proposed |
| Any signed-in user | List item categories (lookup) | none (global lookup, like FG and RM categories) | global | proposed — ASSUMPTION A3 |

## Scope

In scope (slice 1):
- The item master for FG items and RM items, with SKU, the common fields, and the fields per type.
- One item category list, created from the item form or by import.
- Two screens with the flow of "Daftar Produk" and "Daftar RM": list, create, edit, Trash, restore, Clean Trash, import CSV, export CSV.
- Two new sidebar menus beside the old ones.
- The permission keys `item:fg:*` and `item:rm:*`, and their grant to the roles that hold the matching old keys.
- The retention job of D11 for `items`.

Out of scope (slice 1):
- Any change to FG, RM, pairs, stock, issuance, PO, QC, warehouse, forecast, Prodev, outlet, or the Integration API.
- A data migration from FG and RM. The user enters items by hand or by CSV import.
- Forecast parameters, suppliers, prices, MOQ, lead time, and the flag "Bisa hitung rekomendasi" (later slices).
- Google Sheets sync of items.
- Removal of the old menus and the rename of the new menus (last slice).

## Target (later slices, for direction only)

| ID | Target rule | Source |
|---|---|---|
| T1 | An item has exactly one type: FG or RM. | user, 2026-11-27 |
| T2 | An FG item can have the flag "Bisa hitung rekomendasi". RM Recommendation then counts it. | user, 2026-11-27 |
| T3 | An FG item has optional MOQ, lead time, price, and suppliers. | user, 2026-11-27 |
| T4 | The pair feature is removed: FG P1–P15, F1–F3, and the paired RM rows. Delivered in S12; S5 is folded into S12 (2026-12-16). | user, 2026-11-27 |
| T5 | PO lines, QC incoming items, and QC lots accept an FG item with the flag. | follows from T2 |
| T6 | Each other module moves from `fg_id` / `rm_id` to the item. Its history maps to the item through SKU = FG code or RM barcode. | user, 2026-11-27 (BR3) |
| T7 | At the end, the FG and RM modules are removed. The new menus take the old menu names. | user, 2026-11-27 |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An item has exactly one type, FG or RM, set at create. The type cannot change. | user (T1); "cannot change": ASSUMPTION A1 | DB + service | implemented (plan 1) |
| BR2 | A SKU is unique over all items, FG and RM, live or in Trash. After Clean Trash or retention, the SKU is free again. | user, 2026-11-27 | DB unique | implemented (plan 1) |
| BR3 | For a good that exists in FG or RM, the SKU is the FG code or the RM barcode. The system does not check this; it is the input rule for editors and the mapping key of later slices. | user, 2026-11-27 | SOP (editor) | implemented (plan 1) |
| BR4 | The SKU is required, at most 100 characters, trimmed, and does not start with `'`, `=`, `+`, `-`, `@`, tab, or CR. | 100 = FG code limit (BR3); formula guard as `rm.schema.ts:54` | contract | implemented (plan 1) |
| BR5 | Every item has: SKU, name, type, unit, category, status, and an optional description. | user, 2026-11-27 | contract + DB | implemented (plan 1) |
| BR6 | An FG item also has a size and a gender. An RM item also has a min stock. Every item, FG and RM, has the Others flag (default off). An item never holds a field of the other type. | user, 2026-11-27 (Others for FG: correction during plan 1, N8) | contract + DB CHECK | implemented (plan 1) |
| BR7 | The status is ACTIVE, NEW_LAUNCHING, or DISCONTINUE. A new item starts ACTIVE. | user, 2026-11-27 (v1 IM3); ASSUMPTION A2 for RM items | contract + DB enum | implemented (plan 1) |
| BR8 | One item category list serves FG items and RM items. The item form creates a missing category; the import creates a missing category. | user, 2026-11-27 | service | implemented (plan 1) |
| BR9 | Trash moves an item to Trash (soft delete). Restore brings it back. Clean Trash deletes every item in Trash permanently. A retention job archives items in Trash after 90 days and deletes archive rows after 365 days. Update 2026-11-30 (S3a-1): an item with a recipe, or one used as a component, goes to Trash but stays there: permanent delete, Clean Trash, and retention skip it ([production/recipe/README.md](../production/recipe/README.md) BR26). The Trash of an FG item can delete its recipe too (BR36). See [api.md](api.md#s3a-1-delta-production-recipe), [ui.md](ui.md#s3a-1-delta-production-recipe), and [flow.md](flow.md#s3a-1-delta-production-recipe). | user, 2026-11-27; D11 | service + job | implemented (plan 1; S3a-1 on the branch, QA pending) |
| BR10 | Import CSV per type runs as preview, then execute in the worker. A new SKU creates an item. A SKU of a live item of the same type updates it. A SKU of a trashed item of the same type restores and updates it. A SKU of the other type is a row error. | user, 2026-11-27; RM import revive (`bulk.upsert.ts:183`); ASSUMPTION A4 | import job | implemented (plan 1) |
| BR11 | Export CSV per type uses the import columns, so an export file imports again without edits. Update 2026-11-30: the CSV holds the required import columns plus the visible ones, and no DESCRIPTION ([ui-revisions](ui-revisions/README.md) BR5, BR7). | user, 2026-11-27; export-csv skill | export | implemented (plan 1; ui-revisions) |
| BR12 | The FG item screen and the RM item screen follow the flow of "Daftar Produk" and "Daftar RM": the same actions in the same places. | user, 2026-11-27 | UI | implemented (plan 1) |
| BR13 | The sidebar shows two new menus, "Finish Goods" and "Raw Material", beside "Daftar Produk" and "Daftar RM". The old menus stay until the last slice. | user, 2026-11-27 | UI | implemented (plan 1) |
| BR14 | Each route of the FG item screen needs `item:fg:*`; each route of the RM item screen needs `item:rm:*` (read, write, delete as FG and RM today). | user, 2026-11-27 | route | implemented (plan 1) |
| BR15 | Every role that holds `inventory:fg:read`, `:write`, or `:delete` also gets `item:fg:` with the same action; the same for RM. | user ("pakai key lama, ganti `inventory` dengan `item`"); ASSUMPTION A5 | data migration | implemented (plan 1) |
| BR16 | Both lists use paged mode with the list window of ADR 0013. | codebase (FG and RM lists are paged); user: "follow the base code" | UI + API | implemented (plan 1) |
| BR17 | Every create, edit, Trash, restore, Clean Trash, and import execute writes the activity log. The log texts follow the item pattern (SKU; old → new values) and differ from the `main` FG and RM texts on create, stock, and issuance too (release Q54, intended). | AGENTS.md → Backend rules | controller | implemented (plan 1) |
| BR18 | No existing module reads or writes items in slice 1. FG, RM, and every other module keep their behavior. | user, 2026-11-27 | tests of those modules | implemented (plan 1) |
| BR19 | An FG item is created and edited only through the FG Builder, a wizard in a side panel opened from the FG list. An RM item is created and edited in a side panel form. In this slice the builder has the item steps only (identity, detail, review). | user, 2026-11-27; side panel: user, 2026-11-28 (DS-F04) | UI | implemented (plan 1a; side panel in T15) |
| BR20 | The SKU cannot change after create, for FG and RM items. An edit that sends another SKU is refused; an import row matches by SKU and never renames one. | user, 2026-11-27 (review of FG and RM behavior, N9); `inventory/fg/fg.service.ts:374` | contract + service | implemented (plan 1) |
| BR21 | Unit, category, and FG size are picked from a list or typed new in the form and the import; a new name creates the master row. Unit, category, FG size, and FG gender are required: no silent default (no PCS, no UNISEX). | user, 2026-11-27 (N9); `apps/api/src/lib/get-or-create.ts` | contract + service + form | implemented (plan 1) |
| BR22 | Bulk Others sets Others on or off for up to 500 selected items of the screen's type. | user, 2026-11-27 (N9); FG `PATCH /forecast-eligibility`, RM bulk Others | service | implemented (plan 1) |
| BR23 | Import has two modes. Update (default) creates new SKUs, updates live items of the type, and restores trashed ones. Skip creates new SKUs only and skips every existing SKU, live or trashed, without a row error. | user, 2026-11-27 (N9); FG and RM import modes | import job | implemented (plan 1) |
| BR24 | An import file that holds one SKU on two or more rows makes every such row a row error. | user, 2026-11-27 (N9) | import preview and job | implemented (plan 1) |
| BR25 | Print (PDF) of all items (with the list filters) or of the selected items, with a column picker; the CSV export has the same column picker. Print writes the activity log, as export does. | user, 2026-11-27 (N9); FG and RM `POST /report/print` | report + UI | implemented (plan 1) |
| BR26 | Row actions: "Ubah Status" for one item (the bulk status of one id), and "Hapus Permanen" for one item in Sampah (permanent delete; the SKU is free again, BR2). | user, 2026-11-27 (N9); FG row status, RM force delete | route + UI | implemented (plan 1) |
| BR27 | The list search matches SKU, name, unit name, and category name. Filters: category, status, unit, Others, and for FG also size and gender. Sort keys include category. An invalid URL search value falls back to its default. | FG and RM list behavior (N9) | API + UI | implemented (plan 1) |
| BR28 | A purchasable item (an RM item, or an FG item with Rencanakan Pembelian) has the flag "Wajib uji khusus" (`special_test_required`, default off). Turning Rencanakan Pembelian off clears it. The item CSV has the column `SPECIAL TEST REQUIRED`. A flag change writes the activity log. The rules and tests are in [qc/special-test-required](../qc/special-test-required/README.md) (BR1–BR4). | Issue #1028; user 2026-12-22 | DB + service + contract | implemented (qc/special-test-required) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR5, BR6 | Given an editor with `item:fg:write`, when they create an FG item with SKU `GOR-30`, name "GORGEOUS TUBEROSE 30ML", unit PCS, category "Parfum", size 30, gender WOMEN, then the item exists with type FG and status ACTIVE | FG item screen | route test |
| AC2 | BR6 | Given the RM item create, when the body has `size` 30, then the create is refused with a field error and no item exists | RM item screen | contract test |
| AC2a | BR6 | Given an editor with `item:fg:write`, when they create an FG item with Others on, then the item stores Others on; an RM item created without Others stores it off | FG item screen, RM item screen | route test |
| AC3 | BR1 | Given FG item `GOR-30`, when an edit body has type RM, then the type stays FG | FG item screen | route test |
| AC4 | BR2 | Given RM item `A10M-GOR` in Trash, when an editor creates an FG item with SKU `A10M-GOR`, then the create is refused with a SKU field error | FG item screen | route test |
| AC5 | BR2, BR9 | Given RM item `X-01` removed by Clean Trash, when an editor creates an FG item with SKU `X-01`, then the create succeeds | FG item screen | route test |
| AC6 | BR4 | Given the create form, when the SKU is `=SUM(A1)`, then the create is refused with a SKU field error | FG item screen | contract test |
| AC7 | BR4 | Given the create form, when the SKU has 101 characters, then the create is refused; with 100 characters it succeeds | RM item screen | contract test |
| AC8 | BR7 | Given FG item `GOR-30` ACTIVE, when an editor sets it to DISCONTINUE, then the list shows "Discontinue"; a status value PENDING is refused | FG item screen | route test |
| AC9 | BR8 | Given no category "Botol", when an editor creates an RM item with the new category "Botol", then the category and the item exist, and the FG item form also lists "Botol" | RM item screen | route test |
| AC10 | BR9 | Given FG item `GOR-30`, when an editor with `item:fg:delete` moves it to Trash and restores it, then it is live again with the same SKU | FG item screen | route test |
| AC11 | BR9 | Given RM item `FO-AAA` in Trash for 91 days, when the retention job runs, then the item moves to the archive; 365 days later the archive row is deleted | - | job test |
| AC12 | BR10 | Given an RM import with rows `FO-NEW` (new), `FO-AAA` (live RM item), and `GOR-30` (FG item), when the preview runs, then `FO-NEW` is "baru", `FO-AAA` is "update", `GOR-30` has a row error; execute writes only the first two | RM item screen | import test |
| AC13 | BR10 | Given RM item `FO-OLD` in Trash, when an RM import has a row `FO-OLD`, then execute restores and updates it | RM item screen | import test |
| AC14 | BR11 | Given 3 FG items, when an editor exports the FG item CSV and imports the same file, then the preview shows 3 "update" rows and no errors | FG item screen | export + import test |
| AC15 | BR14 | Given a user with `item:rm:read` only, when they call the FG item list, then the API answers 403 | - | route test |
| AC16 | BR14 | Given a user without a token, when they call any item route, then the API answers 401 | - | route test |
| AC17 | BR15 | Given role "Staff Gudang" with `inventory:fg:read` and `inventory:rm:write`, when the slice is deployed, then the role has `item:fg:read` and `item:rm:write`, and no other new key | - | migration test |
| AC18 | BR13 | Given a user with `item:fg:read`, when the sidebar renders, then it shows the new FG item menu beside "Daftar Produk" | sidebar | UI test |
| AC19 | BR16 | Given 30 FG items, when the list opens with 25 rows per page, then page 2 shows 5 rows | FG item screen | route test |
| AC20a | BR5 | Given FG item `GOR-30` at version 3, when one editor saves with version 3 and a second editor then saves with version 3, then the first save succeeds and the second answers 409 `STALE_VERSION` | `/item/fg` (FG Builder side panel) | route test |
| AC20 | BR17 | Given an FG item edit, when it saves, then the activity log has one row with the old and new values | - | route test |
| AC21a | BR19 | Given the FG item list, when an editor clicks Tambah, then the FG Builder side panel opens with the steps Identitas, Detail, Tinjau; on the RM item list, Tambah opens the RM side panel | `/item/fg`, `/item/rm` | UI test |
| AC22 | BR20 | Given FG item `GOR-30`, when an edit sends SKU `GOR-31`, then the edit is refused with 422 and the SKU stays `GOR-30`; the edit form shows SKU read only | `/item/fg` (FG Builder side panel), RM side panel | contract + route + UI test |
| AC23 | BR21 | Given no unit "ROLL", when an editor creates an RM item with unit "ROLL", then the unit and the item exist; a create without a category is refused with a field error | RM side panel | route test |
| AC24 | BR22 | Given 3 selected RM items, when an editor sets Others on, then all 3 store Others on and the response count is 3 | `/item/rm` | route + UI test |
| AC25 | BR23 | Given RM item `FO-AAA` live and `FO-OLD` in Trash, when an RM import in Skip mode has rows `FO-AAA`, `FO-OLD`, `FO-NEW`, then only `FO-NEW` is created and the other two are "dilewati" | `/item/rm/import` | import test |
| AC26 | BR24 | Given an import file with `FO-X` on rows 2 and 5, when the preview runs, then rows 2 and 5 are both row errors and the other rows are valid | `/item/rm/import` | import test |
| AC27 | BR25 | Given 2 selected FG items and the columns SKU and Nama, when an editor prints, then the print holds those 2 rows and those 2 columns, and one activity row is written | `/item/fg` | route + UI test |
| AC28 | BR26 | Given RM item `FO-DEL` in Sampah, when an editor with `item:rm:delete` deletes it permanently, then the row is gone and an FG item can take `FO-DEL`; the same action on a live item answers 409 | `/item/rm` | route test |
| AC29 | BR27 | Given FG items with units PCS and BOX, when the list filters unit BOX and searches the category name, then only matching items show; the URL `?page=abc` opens page 1 | `/item/fg` | route + UI test |
| AC21 | BR18 | Given the API test suite of every existing module, when it runs after slice 1, then it passes without a change to those modules' code | - | full `bun run --cwd apps/api test` |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Parallel same SKU | An FG item create and an RM item create with SKU `Z-01` run in parallel | One succeeds; the other gets the SKU error; one item holds `Z-01` | BR2, D13 | race test | implemented |
| AB2 | Type switch through the API | A client sends `type` or a field of the other type on edit | Refused or ignored as AC2 and AC3; the stored type never changes | BR1, BR6 | route test | implemented |
| AB3 | Cross-type access | A user with `item:rm:write` calls the FG item update with an FG item id | 403 | BR14 | route test | implemented |
| AB4 | Formula in CSV export | An item name starts with `=` | The export escapes it | BR11, export-csv | export test | implemented |
| AB6 | Lost update | Two editors open the same item; both save | The second save answers 409 `STALE_VERSION`; the first change stays | D12 | route test | implemented |
| AB5 | Import double execute | The same import is executed twice | One effect; the second answers the existing job result | S11 | import test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | `items`: soft delete + Trash + `items_archive` + retention job. `item_categories`: no delete path in this slice; FK Restrict protects used rows | User chose Trash; D11 rules for a new soft-delete table; no category screen (BR8) |
| D13 | SKU unique key; a CHECK keeps the type fields by type | BR2, BR6 |
| D12 | Edit sends the expected `version`; a stale one answers 409 `STALE_VERSION`. Trash and restore are conditional writes; a wrong state answers 409. Bulk status locks the rows in id order (D14) | DESIGN review r1 F2 |
| D09 | The import worker uses a fixed number of queries per batch of 500 rows, none per row | DESIGN review r1 F3 |
| S06 | Import preview: `bodyLimit` 5 MiB before parsing, at most 10,000 data rows | DESIGN review r1 F5 |
| H06 | New paths only. No existing contract changes | BR18 |
| S01 | Every item route has `requirePerm` with `item:fg:*` or `item:rm:*`. The category list is a global lookup like the FG and RM category lists | BR14; ASSUMPTION A3 |
| Rollout | Each slice merges to `main`. The product is in development; `main` deploys to staging only (user, 2026-11-27). Production gets the item module only after the last slice | user, 2026-11-27 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-27 |
| C2 | Actors, permissions, scope | Clear | BR14, BR15 (A5 to confirm) |
| C3 | Scope and non-goals | Clear | user 2026-11-27 (new module, no migration, FG and RM untouched) |
| C4 | Rules and examples | Clear | BR1–BR27 with AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | BR9, D11 |
| C6 | States and transitions | Clear | BR7; any status to any status, as FG today (ASSUMPTION A2) |
| C7 | UX flow and list mode | Clear | BR12, BR13, BR16 |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5 |
| C9 | Integrations and background work | Clear | import job (BR10), retention job (BR9); no sheet sync, no Integration API |
| C10 | Non-functional, privacy, compliance | Clear | export cap 50,000 (S18); no personal data |
| C11 | Impact on modules and the contract | Clear | new module only; permission registry and sidebar |
| C12 | Terminology | Partial | "item", "SKU", "item type" are new; `docs/product-context.md` gets them in design |
| C13 | Completion signal | Clear | AC1–AC21 |

## Clarifications

### Session 2026-11-26

- Q: Merge main into PR #346, restart from main, or review only? → A: Restart from main; reuse the PR #346 docs as input (user).
- Q2: General items ("Barang Umum")? → A: Out; a later branch (user).

### Session 2026-11-27

Rounds 1–2 (expand approach, replaced in round 3; kept as history):

- Q: Release shape? → A: One PR per slice, merged to `main`; production only after the last slice, `main` stops at staging until then (user). Still valid.
- Q: Target model? → A: The pair feature goes away. An item is only FG or only RM. A sold good that is bought becomes an FG item with "Bisa hitung rekomendasi". FG also has MOQ, lead time, and price (optional) (user). Still valid: Target T1–T5.
- Q: SKU reuse after a permanent delete? → A: Allowed (user). Still valid: BR2.
- Answers on the expand approach (pair as one item, backfill collisions, RM barcode required, pair freeze, SKU label in FG and RM screens): replaced by round 3.

Round 3 (design questions that changed the approach):

- Q: How do FG and RM writers fill the item? → A: No data migration now; the user enters items by hand or by CSV import (user).
- Q: Item id? → A: A new UUID (user).
- Q: Wire fields? → A: Everything is SKU; no `code` and no `barcode` (user).
- Q: How to close the pair paths? → A: Build a new module, because FG and RM will be deleted later (user).
- Q: FG and RM in slice 1? → A: Not touched (user). Applied: BR18.
- Q: Item fields? → A: The core fields plus fields per type; forecast, supplier, price, MOQ, and the flag come later (user). Applied: BR5, BR6.
- Q: Categories? → A: A new item category master, one list for FG and RM (user). Applied: BR8.
- Q: Status and delete? → A: ACTIVE, NEW_LAUNCHING, DISCONTINUE, and Trash (user). Applied: BR7, BR9.
- Q: Menu and permissions? → A: The UI stays split into Finish Goods and Raw Material; the new screens later replace the current ones under their names, so the user flow stays the same (user). Applied: BR12, T7.
- Q: Import and export? → A: Both in slice 1 (user). Applied: BR10, BR11.
- Q: List mode? → A: Follow the base code (user). The FG and RM lists are paged with the ADR 0013 list window. Applied: BR16.
- Q: Sidebar during the transition? → A: New menus beside the old ones (user). Applied: BR13.
- Q: Permission keys? → A: Like option 1 (old keys) but with `item` in place of `inventory` (user). Applied: BR14, BR15.
- Q: Category creation? → A: As today, from the form and the import; no own screen (user). Applied: BR8.
- Q: SKU of an existing good? → A: SKU = FG code or RM barcode (user). Applied: BR3.

Round 4 (design):

- Q: Actions on the item screens? → A: Tabs, search, filter, create and edit, Trash, restore, Clean Trash, import page, export all and selected, bulk status; create becomes one full builder (user).
- Q: Builder steps in this slice? → A: The item steps first; recipe, forecast, and supplier steps come with their slices (user).
- Q: One builder for both types? → A: Create and edit through the builder, but only for FG: RM has no builder (user). Applied: BR19.
- Q: Menu labels during the transition? → A: "Finish Goods" and "Raw Material" (user). Applied: BR13.
- Q: Where does the FG Builder go? → A: Its own plan 1a, on the same branch as plan 1 (user).
- Q (execution, user correction): "OTHERS only in RM? FG can also be is_others" → A: Others applies to FG and RM items (`finish_goods.is_others` exists, Codebase findings). The discovery option had left it out for FG: an agent error. Applied: BR6, AC2a, data.md CHECK, api.md CSV and report columns, ui.md (plan 1 N8).
- Q (review of FG and RM behavior, asked by the user after the Others miss): SKU editable? → A: No, for both types (BR20). Old screen features in slice 1? → A: Print PDF with column picker, bulk Others, import mode Skip/Update, row actions (BR22, BR23, BR25, BR26). Unit, size, category, gender? → A: creatable in the form and the import, but required, with no silent default (BR21). Duplicate SKU in one import file? → A: every such row is an error (BR24). Applied without a question (FG and RM behavior or rule-driven): search, filters, and sort of BR27; the empty states and reset of ui.md; the sidebar group "Data master"; `updated_by` in data.md (N9).
- Q (QA, user review of the UI against the SAP Fiori patterns of `frontend-design` and `docs/DESIGN.md` → Screen Patterns): the design skipped `frontend-design` (an agent error). Unsaved-changes guard on the FG Builder page (DS-O05)? → A: Yes, add it (user, 2026-11-28). It is the first guard of this module; build it with the `useBlocker` recipe of `frontend-forms`; it warns only when the form changed.
- Q (UI review): forms in a side panel, not a dialog? → A: Yes, as a global rule change of DS-F04 (DESIGN.md, design.rules.json, frontend-design, frontend-forms); in the item module the RM form, the mass-edit forms, and the FG Builder move to side panels (user, 2026-11-28). Applied: BR19, AC21a, ui.md → Screen design decisions.
- Q (execution, T15): the title "Raw Material" also names the Issuance sub-menu. Rename? → A: Keep "Finish Goods" and "Raw Material"; the sidebar test finds the Issuance link by URL (user, 2026-11-27).
- ASSUMPTION A1: the type of an item cannot change after create. A wrong type is fixed by Trash and a new item.
- ASSUMPTION A2: RM items use the same three statuses as FG items, and any status can change to any other, as FG today.
- ASSUMPTION A3: the item category list is a global lookup without `requirePerm`, like the FG and RM category lists. Accepted at Ready; this is the owner decision that adds `item/category` to `GLOBAL_LOOKUP_READ_ROUTES` (`scripts/check-security-quality.ts`, `.agents/skills/backend-dev-flow/references/rules/security.md` → S01).
- ASSUMPTION A4: an import row whose SKU belongs to a trashed item of the same type restores it, as the RM import does today.
- ASSUMPTION A5: the new keys are granted by a data migration to each role that holds the matching old key, at the same action.
- ASSUMPTION A6: SKU equality is exact and case-sensitive, as the current unique keys on FG code and RM barcode.
- ASSUMPTION A7 (replaced by BR21, 2026-11-27): units and FG sizes are master rows (`units`, `finish_good_sizes`); the form and the import may create a missing one.

### Session 2026-12-07

- Q (S3b discovery): build each later item slice as a new module beside the old one with a "(Lama)" screen, or change the existing module in place? → A: In place, for S3b, S4, S8, S9, S10, and S11 (user, 2026-12-07). The earlier "new module beside the old one" pattern was a miscommunication. Production gets the change only at the final `staging` → `main` release. Already-built item modules stay (`item`, the `production` recipe, item issuance).
- Q (S3b discovery): what happens to the old history rows keyed by FG or RM ids (RM forecasts, sign-offs, Work Orders, planning notes)? → A: The migration of each slice moves them to archive tables. Nothing is deleted, no map to items, no UI for the archive. Each migration is data-preserving and gets a rehearsal on a database clone (user, 2026-12-07). Details: [slices-todo.md → Decision 2026-12-07](slices-todo.md#decision-2026-12-07-in-place-with-archive-tables). **Replaced 2026-12-08 (user, S8 discovery):** no archive table and no new table; each table gets an `item_id` key and keeps its old rows with `fg_id` or `rm_id` ([forecast fg-items README](../forecast/fg-items/README.md) BR4).
- Q (S3b discovery): the default mode "FG Forecast aktif" plans RM from the FG forecast × BOM (`forecast/rm/internal/rm-planning.source.shared.ts` → `loadBomProjection`). Join S8 with S3b? → A: Yes, S8 and S3b move together (user, 2026-12-07).
- Q (S3b discovery): `purchase/po` reads `rm_work_orders` and `po_work_order_allocations`, and PO lines use `rm_id` until S4. Accept a gap until S4? → A: No. S4 (PO and QC) moves in the same job (user, 2026-12-07).
- Q (S3b discovery): Prodev and Forecast Discontinue read the forecast and the recipe and write Work Orders. Move them now? → A: Yes. S9 and Discontinue move in the same job (user, 2026-12-07).
- Q (S3b discovery): split of the joined job? → A: Four PRs into `staging`, in this order: P1 S8 (Forecast FG on items), P2 S3b (RM Recommendation), P3 S4 (PO and QC), P4 S9 and Forecast Discontinue. Each PR has its own discovery, design, and plan (user, 2026-12-07).
- Q (S3b discovery): the user asked for "script untuk migrasi database dari RM/FG ke items ... untuk jaga-jaga". Which script? → A: A standby script in its own job after P1–P4. It reads FG and RM (and the archive tables), creates items, and moves the data with the map FG code or RM barcode = SKU. It runs by hand only when needed, after a rehearsal on a clone. The P1–P4 migrations still move old rows to archive tables, and fresh start stays the default (user, 2026-12-07).
- Q (S3b discovery): how do we know the move has no gap? → A: Before `staging` → `main`, compare FG and RM (the `main` build) against items (the `staging` build after the migration script) on one production clone. Compare the data per SKU and the results (FG Forecast, BOM need, RM Recommendation) per SKU and month. A difference outside the "intended differences" list of each PR blocks the release. So the migration script always runs on the clone before the release (user, 2026-12-07; [slices-todo.md → Decision 2026-12-07](slices-todo.md#decision-2026-12-07-in-place-with-archive-tables) items 6, 8, 9).
- Withdrawn later on 2026-12-07 (user: "hapus saja s3b nanti kita bahas dari awal"): the S3b discovery stopped. The joined job (S8 with S3b, S4, S9, and Discontinue) and its split into four PRs are withdrawn, and the S3b draft branch was deleted. Each module move gets its own discovery again, after the item foundation (F1–F4). The in-place decision, the archive tables, the standby migration script, and the release gate stay in force. Order: [slices-todo.md → Principle and order](slices-todo.md#principle-and-order-user-2026-12-07).

## Ready

Ready: 2026-11-27, user. A1–A7 accepted as defaults. Next: SA (`ui.md` requirements in `feature-design` step 6 part A).

## Open questions

- Executor roster: Main executor `claude:haiku` (the agent advised `claude:opus` or `claude:sonnet`), FE executor `PENDING` — owner: user, blocks: execution.

## Code paths after the SOP architecture refactor (2026-12-08, implemented)

Plan: [2026-12-08-stock-module-refactor](../../plans/2026-12-08-stock-module-refactor.md) (BR13, BR14, BR15, AC21–AC24). Decision: the user, 2026-12-08 (answer 2 of the Ready record). No behavior, wire, or table changes. Gate N1 refuses a `shared/` folder, and a new `internal/` folder, under `apps/api/src/modules`. Docs in `docs/modules/` that cite a `shared/` file (with a line number) cite history: use this map to find the file.

| Before (`apps/api/src/modules/application/`) | Used by | After |
|---|---|---|
| `item/shared/item.shared.ts` (681 lines) | fg, rm, import, issuance/import | `item/item.service.ts` |
| `item/shared/item-supplier.shared.ts` | fg, rm, import | `item/item-supplier.service.ts`; `supplierAccess` takes the request user, not the Hono `Context` (rule A04) |
| `item/shared/item-log`, `item-others`, `item-status`, `item-trash`, `item-report` (`.shared.ts`) | fg, rm (and issuance/import for report) | `item/item-<topic>.service.ts` |
| `item/shared/item-recipe-usage.shared.ts` | import, `item.shared` | `item/item-recipe-usage.service.ts` |
| `item/shared/item-plan-purchase.shared.ts` | fg only | `item/fg/` (`fg-plan-purchase.service.ts`) |
| `inventory/shared/fg-group`, `pair-rm`, `prodev-member` (`.shared.ts`) | `inventory/fg` and its children | `inventory/fg/` |
| `inventory/shared/rm-write`, `supplier-resolve`, `rm-trash` (`.shared.ts`) | `inventory/rm`, `inventory/fg/builder` | `inventory/rm/` |
| `inventory/shared/pair-invariant.shared.ts` | fg and rm | `inventory/inventory-pair.service.ts` |
| `inventory/shared/write-body-limit.shared.ts` | rm and builder routes | `inventory/rm/rm-write-body-limit.utils.ts` |
| `warehouse/item-stock/shared/document-attachment.shared.ts` | condition, disposal, outlet-return | `warehouse/stock/stock-document-attachment.service.ts` |
| `warehouse/item-stock/shared/document-date.shared.ts` | condition, disposal, outlet, outlet-sales | `warehouse/stock/stock-document-date.utils.ts` |

The frontend folder `apps/web/src/features/warehouse/item-stock/shared/` goes too: its helpers move to the root of `features/warehouse/stock/`, and a helper that one sub-feature uses (for example `item-line-form.schema.ts`, used by disposal only) moves into that sub-feature. Docs that cite `rm-write.shared.ts`, `fg-group.shared.ts`, or `item-supplier.shared.ts` ([purchase](purchase/README.md), [purchase-csv](purchase-csv/README.md), [prodev](../prodev/README.md), [issuance flow](issuance/flow.md)) keep their text as history.
