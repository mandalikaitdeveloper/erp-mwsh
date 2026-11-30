# Item issuance

Status: implemented on `feature/item-issuance` (2026-11-27); QA next, slice S1b of the item master, branch `feature/item-issuance` (from `origin/main` c91971fc8)
Owner modules: backend `apps/api/src/modules/application/item/` (extends slice 1); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Parent: [item module README](../README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../slices-todo.md) → S1b (superseded by this README, see Clarifications)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md) (2026-11-27)

## Purpose

Issuance is the monthly quantity of a good that leaves through each issuance channel. It is the demand history that the forecasts read. Today it exists twice: FG issuance (`fg_issuances`, key `fg_id`) and RM issuance (`rm_issuances`, key `rm_id`).

Slice S1b adds issuance to the `item` module: FG item issuance and RM item issuance, keyed by the item. It copies the flow of the current issuance screens. The current issuance screens and tables stay unchanged. History moves by CSV: the user exports from the current screens and imports into the new ones.

## Problem and impact

- **Problem.** The item module of slice 1 has no issuance. Later slices (RM Recommendation S3, Forecast FG S8, Prodev S9, Integration S11) must read issuance by item, but issuance exists only by `fg_id` and `rm_id`. Items have no link to FG or RM; the only mapping key is the SKU (parent BR3, T6).
- **Who has it.** Staff who enter or import issuance (FG and RM issuance menus); planners who read the forecasts later.
- **Outcome.** Staff can enter, import, lock, export, and print issuance for FG items and RM items, with the same flow as the current FG and RM issuance screens.
- **Success signal.** In staging, a user imports the FG rekap CSV of each month from the current FG issuance screen into FG item issuance without editing the file, and the item issuance rekap shows the same quantities per SKU and channel. This holds while every channel of the master is active: the current export lists every channel, and the import refuses a file with an inactive channel column (BR8, review r1 F1).
- **Non-goals.** See Scope → Out of scope.
- **Affected modules and data.** New: item issuance (inside `item`). Changed: the permission registry and roles (new keys), the permission editor scopes (`apps/web/src/features/rbac/permission/permission-scopes.ts`: two new prefixes), the sidebar group "Issuance" (two new menus), item permanent delete, Clean Trash, and the item retention job (they skip items with issuance). Read only: the issuance channel master `issuance_channels`. No change to the current FG and RM issuance tables, screens, or their readers.

## Codebase findings

Discovery on `origin/main` c91971fc8, 2026-11-27.

- Exists: `FGIssuance` (`fg_issuances`): `fg_id`, `channel_id`, `year`, `month`, `qty Int`, `locked_at`, `locked_by`; unique `(fg_id, channel_id, year, month)`; FK to `finish_goods` with `onDelete: Cascade`; FK to `issuance_channels` with `onDelete: Restrict` (`apps/api/prisma/schema.prisma:2418-2440`).
- Exists: `RMIssuance` (`rm_issuances`): the same shape with `qty Decimal(18,2)` (`schema.prisma:2442-2464`).
- Exists: `Item` has no link to `finish_goods` or `raw_materials`, and no slug (`schema.prisma:3743-3777`). The slice 1 FG and RM tables have no `item_id` (parent BR18). So the S1b text of `slices-todo.md` ("backfill from `finish_goods.item_id`") cannot run, and its decisions D1 and D2 do not apply. D2 is answered: a new UUID (parent Clarifications, round 3).
- Exists: the current wire contract uses `fg_slug` / `fg_code` and `rm_slug` / `rm_barcode` (`apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts:35-45`). Items have no slug, so item issuance needs its own contract.
- Exists: eligibility. FG: live and status not `PENDING` (`fg/issuance.service.ts:175-176,295`). RM: live and `is_others = TRUE` (`rm/issuance.service.ts:109,264`). Items have no `PENDING` status (parent BR7).
- Exists: period rule. A save, lock, or import accepts only a closed period: up to the month before the current Asia/Jakarta month (`inventory/issuance/internal/issuance-period.shared.ts:6-13`; user decision 2026-11-12). The default list window is 7 months that end at the latest closed period (same file, line 16).
- Exists: quantity. FG: whole number, 0 or more (`packages/shared/src/inventory/issuance/fg/issuance.schema.ts:8`). RM: 0 or more, at most 2 decimals (`packages/shared/src/inventory/issuance/rm/quantity.schema.ts:11-14`).
- Exists: save. One request saves one good for one period and 1–100 channels. An inactive channel is refused (`CHANNEL_INACTIVE`), a duplicate channel is refused, and a locked record answers 409 `ISSUANCE_LOCKED` (`fg/issuance.service.ts:266-367`).
- Exists: lock. Lock and unlock work per good and period, for all channels or one channel (`fg/issuance.service.ts:369-395`), behind `inventory:fg-issuance:lock` / `inventory:rm-issuance:lock`.
- Exists: import. Preview, then execute in a BullMQ worker for one chosen period. FG has two modes: single (`CODE,QTY` plus one chosen channel) and multi (`SKU` plus one column per channel code) (`fg/import/import.service.ts:47-50`). RM has single mode only (`BARCODE,QTY`) (`packages/shared/src/inventory/issuance/rm/import/import.schema.ts:5`). Execute skips a locked record with a warning and skips a 0 that writes over nothing (`fg/import/bulk/bulk.upsert.ts:51-62`). A code twice in one file is a row error (`fg/import/import.service.ts:94`). Limits: 10 MB, 5,000 rows, 50,000 entries (lines 22-25).
- Exists: FG rekap CSV export (one month) has the columns `SKU` and one column per channel code of the whole channel master (`fg/issuance.service.ts:526,544-549`). The SKU column holds the FG code. It is the FG multi import format with one exception: the master holds the seeded channel `ALL` "Semua Channel" (`apps/api/prisma/seed.ts:475`), and the multi import refuses an `ALL` column (`fg/import/import.service.ts:71`). So the current rekap file does not import again today. A single import without a channel writes to `ALL` (line 159).
- Data (local development database, read-only, 2026-11-27): channel `ALL` holds 369 FG issuance rows in 3 periods; the other 8 channels are active and hold 47–1,585 rows each.
- Exists: RM rekap CSV export has the columns `rm_barcode`, `rm_name`, `rm_unit`, one column per channel **name**, `Total`, `Locked` (`rm/issuance.service.ts:548-549,572`). It is not an import format. The RM list CSV export has the columns `barcode,qty` (`rm/issuance.service.ts:562-571`).
- Exists: list search matches only the good's name (`fg/issuance.service.ts:158-160`).
- Exists: every save, lock, import preview, import execute, print, and CSV export writes the activity log (`fg/issuance.controller.ts:29,37,56,62,69,75`; `fg/import/import.controller.ts:18,36`).
- Exists: a channel with issuance cannot be deleted: the FK error maps to 409 `CHANNEL_HAS_ISSUANCES` (`inventory/issuance/channel/channel.service.ts:100-113`).
- Exists: permission keys per type: `read`, `write`, `lock`, `export`, `import` (`packages/shared/src/rbac/permissions.ts:66-76`). The channel screen uses `inventory:issuance-channel:manage`.
- Exists: the sidebar group "Issuance" holds "Finished Good", "Raw Material", and "Channel" (`apps/web/src/components/layout/sidebar.config.ts:470-499`). The item menus "Finish Goods" and "Raw Material" are in the group "Data master" (same file, lines 102-125).
- Exists: the item retention job archives items in Trash after 90 days with no reference check (`apps/api/src/modules/application/item/retention/item-retention.service.ts:17-46`). Rule D11 says "archive **unreferenced** rows" (`.agents/skills/backend-dev-flow/references/rules.md:119`).
- Readers of the current issuance tables (unchanged in S1b): `forecast/internal/forecast.{db,mutation,read,run}.shared.ts`, `forecast/recipe/recipe-bom.shared.ts`, `forecast/rm/internal/rm-forecast.{bom,db,issuance,read}.shared.ts`, `forecast/rm/internal/rm-planning.scope.shared.ts`, `forecast/sales-analytics/sales-analytics.service.ts`, `prodev/options/options.service.ts`, `prodev/projection/projection.service.ts`, `integration/forecast-group/forecast-group.service.ts`, `prisma/seed.ts`. 47 API test files touch the tables.
- Data (local development database `flamboyan`, read-only, 2026-11-27; not production): `fg_issuances` 10,376 rows for 251 FG, periods 2026-01 to 2026-10, 7 rows locked; `rm_issuances` 0 rows; 9 channels. The production counts are unknown.
- Data (parent README, Codebase findings): 7 FG codes equal the barcode of a different good. For these goods one side gets a new SKU. An import row with the old code then hits an item of the other type, or no item.
- Practice: a product that has stock moves cannot be deleted; the system tells the user to archive it instead. Source: Odoo forum, "Unable to delete product due to stock move constraints", <https://www.odoo.com/forum/help-1/unable-to-delete-product-due-to-stock-move-constraints-in-odoo-281285> (search result summary, 2026-11-27; page not read in full).
- Practice: replace a legacy part with a new one beside it, move callers one by one, then remove the old part. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (as parent README).
- Recommendation: item issuance inside the `item` module, beside the current issuance; same flow, same channel master, history by CSV import, no reader moves in S1b. Reason: the pattern of slice 1 (parent BR18); zero blast radius on the forecasts.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Issuance staff | See FG item issuance (list, rekap, print) | `item:fg-issuance:read` | global | implemented |
| Issuance staff | Save FG item issuance | `item:fg-issuance:write` | global | implemented |
| Issuance staff | Lock and unlock FG item issuance | `item:fg-issuance:lock` | global | implemented |
| Issuance staff | Export FG item issuance CSV | `item:fg-issuance:export` | global | implemented |
| Issuance staff | Import FG item issuance CSV | `item:fg-issuance:import` | global | implemented |
| Issuance staff | The same five actions for RM item issuance | `item:rm-issuance:{read,write,lock,export,import}` | global | implemented |
| Channel admin | Manage channels (unchanged) | `inventory:issuance-channel:manage` | global | exists |

## Scope

In scope (S1b):
- FG item issuance and RM item issuance: list over a period range, rekap per month, save, lock and unlock, import (single and multi), CSV export, print.
- Use of the current channel master for both.
- The permission keys `item:fg-issuance:*` and `item:rm-issuance:*`, and their grant to the roles that hold the matching current keys.
- Two new menus in the sidebar group "Issuance".
- Item permanent delete, Clean Trash, and retention keep items that have issuance.

Out of scope (S1b):
- Any change to the current FG and RM issuance tables, screens, imports, exports, and contract.
- Any reader move: forecasts, RM Recommendation, sales analytics, Prodev, and the Integration API keep reading the current tables (S3, S8, S9, S11).
- A copy job or script from the current tables. History moves by CSV export and import, done by the user.
- A new channel master or channel screen.
- Removal of the current issuance menus and their final rename (last slice, T7). S1b adds only the transition label "(Lama)" (BR16).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Item issuance holds one quantity per item, channel, year, and month. A second save of the same key replaces the quantity. | current tables (unique key); user, 2026-11-27 (approach) | DB unique + service | implemented (S1b plan) |
| BR2 | FG item issuance accepts only FG items; RM item issuance accepts only RM items. | parent BR1; user, 2026-11-27 | service + import | implemented (S1b plan) |
| BR3 | An FG item gets issuance when it is live, in any status (ACTIVE, NEW_LAUNCHING, DISCONTINUE). An RM item gets issuance only when it is live and Others is on. An item in Trash, or an RM item with Others off, takes no new entry and does not show in the lists. | user, 2026-11-27 (same as current); `fg/issuance.service.ts:295`, `rm/issuance.service.ts:109` | service + import | implemented (S1b plan) RM part changes in [issuance-mode](../issuance-mode/README.md) BR1–BR3 (planned): Others no longer gates RM item issuance. |
| BR4 | Save, lock, unlock, and import accept only a closed period: up to the month before the current Asia/Jakarta month. | user decision 2026-11-12 (`issuance-period.shared.ts`); user, 2026-11-27 | service | implemented (S1b plan) |
| BR5 | The FG quantity is a whole number, 0 or more. The RM quantity is 0 or more with at most 2 decimals. | current contract; user, 2026-11-27 | contract + DB | implemented (S1b plan) |
| BR6 | Item issuance uses the current channel master. An inactive channel is refused. A channel that has item issuance cannot be deleted. | user, 2026-11-27; `channel.service.ts:100-113` | service + DB FK | implemented (S1b plan) |
| BR7 | A locked record cannot change through save or import. Lock and unlock work per item and period, for all channels or one channel. | current behavior; user, 2026-11-27 | service | implemented (S1b plan) |
| BR8 | Import per type runs as preview, then execute in the worker, for one chosen period. Single mode: columns `SKU,QTY` and one chosen channel. Multi mode: column `SKU` and one column per channel code; the channel `ALL` is a valid column like any other channel. Both modes exist for FG and RM. The key column is `SKU` only; `CODE` and `BARCODE` are refused. | user, 2026-11-27 (rounds 2, 3, 4) | contract + import | implemented (S1b plan) |
| BR9 | An import row is an error when its SKU is unknown, belongs to the other type, belongs to an item that BR3 excludes, appears twice in the file, or has an invalid quantity. Execute skips a locked record with a warning, and skips a 0 that writes over no record. | current import behavior; parent BR24 | import | implemented (S1b plan) |
| BR10 | Item issuance has the screens and actions of the current issuance: list over a period range (default 7 months to the latest closed period), rekap of one month, save, lock, import, CSV export, and print with a column picker. | user, 2026-11-27 ("alur sama") | UI + API | implemented (S1b plan) |
| BR11 | The rekap CSV export of item issuance has the columns `SKU` and one column per channel code, for FG and RM, so the file imports again in multi mode without edits. | parent BR11 (export uses the import columns); FG rekap CSV today; ASSUMPTION A1 for RM | export | implemented (S1b plan) |
| BR12 | The list search matches the SKU and the item name. The filters are the period range and the channel, as today. | user, 2026-11-27 | API + UI | implemented (S1b plan) |
| BR13 | An item that has issuance cannot be deleted permanently. "Hapus Permanen" answers 409. Clean Trash deletes the other items in Trash and reports how many it skipped. The retention job does not archive it. | user, 2026-11-27; D11 "unreferenced rows" | service + job + DB FK | implemented (S1b plan) |
| BR14 | Each route of FG item issuance needs `item:fg-issuance:*`; each route of RM item issuance needs `item:rm-issuance:*`, with the actions read, write, lock, export, import as today. | user, 2026-11-27 | route | implemented (S1b plan) |
| BR15 | Every role that holds `inventory:fg-issuance:<action>` also gets `item:fg-issuance:<action>`; the same for RM. | user, 2026-11-27 (as parent BR15) | data migration | implemented (S1b plan) |
| BR20 | The item issuance lists (period list and rekap, FG and RM) use paged mode with the list window of ADR 0013, as the current issuance lists. | user, 2026-11-27 (list mode); `apps/web/src/features/inventory/issuance/fg/components/index.tsx:239-246` | UI + API | implemented (S1b plan) |
| BR16 | The sidebar group "Issuance" shows two new menus, "Finish Goods" and "Raw Material". The current menus stay until the last slice, relabeled "Finished Good (Lama)" and "Raw Material (Lama)". | user, 2026-11-27 (as parent BR13; labels: design session) | UI | implemented (S1b plan) |
| BR17 | Every save, lock, unlock, import preview, import execute, print, and CSV export writes the activity log. | current controllers; AGENTS.md → Backend rules | controller | implemented (S1b plan) |
| BR18 | No existing module reads or writes item issuance in S1b. The current issuance and every reader keep their behavior. | user, 2026-11-27 (as parent BR18) | tests of those modules | implemented (S1b plan) |
| BR19 | The current issuance screens stay the data source for the forecasts until each reader slice. The user fills item issuance by import from the current exports: in staging to test, in production at the release. A current export with a column of an inactive channel is refused as a whole; the user removes that column first. | user, 2026-11-27 (review r1 F1: whole file refused) | SOP (Rollout note) | implemented (S1b plan) |

## Acceptance criteria

Examples use the current month 2026-11, so the latest closed period is 2026-10.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR10 | Given FG item `GOR-30` and active channels `SHOPEE` and `TOKOPEDIA`, when a user with `item:fg-issuance:write` saves 2026-10 with `SHOPEE` 12 and `TOKOPEDIA` 5, then the list shows 17 for `GOR-30` in 2026-10; a second save with `SHOPEE` 20 makes it 25 | `/item/issuance/fg` | route test |
| AC2 | BR2 | Given RM item `FO-AAA`, when a user saves FG item issuance for `FO-AAA`, then the save is refused and no record exists | `/item/issuance/fg` | route test |
| AC3 | BR3 | Superseded by [issuance-mode](../issuance-mode/README.md) AC4 (2026-11-30): an RM item with Others off accepts a save while FG Forecast is inactive. Original: given RM item `FO-AAA` with Others off, when a user saves RM item issuance for it, then the save is refused; after Others is set on, the same save succeeds | `/item/issuance/rm/catat` | route test |
| AC4 | BR3 | Given FG item `GOR-30` with status DISCONTINUE, when a user saves 2026-10, then the save succeeds | `/item/issuance/fg` | route test |
| AC5 | BR3 | Given FG item `GOR-30` with issuance in 2026-10, when it moves to Trash, then the list no longer shows it; after restore the list shows the same quantities | `/item/issuance/fg` | route test |
| AC6 | BR4 | Given the current month 2026-11, when a user saves 2026-11, then the save is refused with `PERIOD_NOT_CLOSED`; 2026-10 succeeds | `/item/issuance/fg` | route test |
| AC7 | BR5 | Given FG item `GOR-30`, when the quantity is 1.5, then the save is refused; given RM item `FO-AAA` (Others on), 1.25 succeeds and 1.255 is refused | `/item/issuance/{fg,rm}/catat` | contract test |
| AC8 | BR6 | Given channel `OFFLINE` inactive, when a user saves `OFFLINE` for 2026-10, then the save is refused with `CHANNEL_INACTIVE` | `/item/issuance/fg` | route test |
| AC9 | BR6 | Given channel `SHOPEE` used only by item issuance, when a channel admin deletes `SHOPEE`, then the API answers 409 `CHANNEL_HAS_ISSUANCES` | `/inventory/issuance/channels` | route test |
| AC10 | BR7 | Given `GOR-30` 2026-10 `SHOPEE` locked, when a user saves `SHOPEE` 20 for 2026-10, then the API answers 409 `ISSUANCE_LOCKED` and the quantity stays; after unlock the save succeeds | `/item/issuance/fg` | route test |
| AC11 | BR8 | Given an FG import file `SKU,QTY` with row `GOR-30,7` for 2026-10 and channel `SHOPEE`, when the user executes it, then `GOR-30` 2026-10 `SHOPEE` is 7 | `/item/issuance/fg/import` | import test |
| AC12 | BR8 | Given an RM import file `SKU,SHOPEE,TOKOPEDIA` with row `FO-AAA,1.5,2` for 2026-10, when the user executes it, then `FO-AAA` has 1.5 on `SHOPEE` and 2 on `TOKOPEDIA` | `/item/issuance/rm/import` | import test |
| AC13 | BR8 | Given an FG import file with header `CODE,QTY`, when the preview runs, then the whole file is refused with a header error | `/item/issuance/fg/import` | import test |
| AC14 | BR9 | Given FG items `GOR-30` and `A10M-GOR-FG`, RM item `A10M-GOR`, and an FG import with rows `GOR-30`, `A10M-GOR`, `NEW-01`, `GOR-30`, when the preview runs, then both `GOR-30` rows are errors (duplicate), `A10M-GOR` is an error (other type), and `NEW-01` is an error (unknown) | `/item/issuance/fg/import` | import test |
| AC15 | BR9 | Given `GOR-30` 2026-10 `SHOPEE` locked at 12, when an import for 2026-10 has `GOR-30` with `SHOPEE` 30, then execute keeps 12 and the result lists 1 skipped with a warning | `/item/issuance/fg/import` | import test |
| AC16 | BR8, BR11, BR19 | Given the current FG issuance rekap CSV of 2026-10 (columns `SKU` and channel codes, every channel active), and FG items whose SKUs equal those FG codes, when a user imports the file into FG item issuance for 2026-10 in multi mode, then the preview has no header error and the item rekap of 2026-10 equals the current rekap per SKU and channel | `/item/issuance/fg/import` | import test + QA black box |
| AC16b | BR6, BR8, BR19 | Given channel `LAMA` inactive and a current FG rekap CSV of 2026-10 with a `LAMA` column of zeros, when the user previews it in FG item issuance, then the whole file is refused with a header error that names `LAMA`; after the user removes the column, the preview has no header error | `/item/issuance/fg/import` | import test |
| AC16a | BR8 | Given an FG import file `SKU,ALL,ONLINE` with row `GOR-30,4,6` for 2026-10, when the user executes it in multi mode, then `GOR-30` 2026-10 has 4 on `ALL` and 6 on `ONLINE` | `/item/issuance/fg/import` | import test |
| AC17 | BR11 | Given RM item issuance in 2026-10, when a user exports the rekap CSV and imports the same file for 2026-10, then the preview shows no errors and execute changes no quantity | `/item/issuance/rm/rekap` | export + import test |
| AC18 | BR12 | Given FG items `GOR-30` "GORGEOUS TUBEROSE 30ML" and `MYS-50` "MYSTIC 50ML" with issuance, when the list searches `GOR-3`, then only `GOR-30` shows; a search of `MYSTIC` shows only `MYS-50` | `/item/issuance/fg` | route test |
| AC19 | BR13 | Given FG item `GOR-30` in Trash with issuance, when a user with `item:fg:delete` deletes it permanently, then the API answers 409 and the item stays in Trash | `/item/fg` (tab Sampah) | route test |
| AC20 | BR13 | Given FG items `GOR-30` (with issuance) and `OLD-01` (no issuance) in Trash, when a user runs Clean Trash, then `OLD-01` is gone, `GOR-30` stays, and the result reports 1 skipped | `/item/fg` (tab Sampah) | route test |
| AC21 | BR13 | Given FG item `GOR-30` in Trash for 91 days with issuance, when the retention job runs, then `GOR-30` stays in `items` | - | job test |
| AC22 | BR14 | Given a user with `item:rm-issuance:read` only, when they call the FG item issuance list, then the API answers 403; without a token, every item issuance route answers 401 | - | route test |
| AC23 | BR14 | Given a user with `item:fg-issuance:read` and `item:fg-issuance:write` but not `:lock`, when they lock `GOR-30` 2026-10, then the API answers 403 | - | route test |
| AC24 | BR15 | Given role "Staff Gudang" with `inventory:fg-issuance:read` and `inventory:rm-issuance:import`, when the slice is deployed, then the role has `item:fg-issuance:read` and `item:rm-issuance:import`, and no other new key | - | migration test |
| AC25 | BR16 | Given a user with `item:fg-issuance:read`, when the sidebar renders, then the group "Issuance" shows "Finish Goods" (`/item/issuance/fg`) and the current menu as "Finished Good (Lama)" | sidebar | UI test |
| AC26 | BR17 | Given one successful save, lock, unlock, import preview, import execute, print, and CSV export of FG item issuance, when each finishes, then the activity log has exactly one row per action | - | route test |
| AC28 | BR20 | Given 30 FG items with issuance in 2026-10, when the rekap of 2026-10 opens with 25 rows per page, then page 2 shows 5 rows; the URL `?page=abc` opens page 1 | `/item/issuance/fg/rekap` | route + UI test |
| AC27 | BR18 | Given the API test suite of every existing module, when it runs after S1b, then it passes without a change to those modules' code | - | full `bun run --cwd apps/api test` |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-type write | A user with `item:fg-issuance:write` sends an RM item id to the FG save | Refused; no record | BR2, BR14 | route test | implemented (S1b plan) |
| AB2 | Open period | A client sends the current month or a future month | 400 `PERIOD_NOT_CLOSED` | BR4 | route test | implemented (S1b plan) |
| AB3 | Locked record change | A client saves or imports over a locked record | Save 409; import skips with a warning | BR7, BR9 | route + import test | implemented (S1b plan) |
| AB4 | Parallel saves | Two saves of the same item, channel, and period run in parallel | Both end with one record; no duplicate; a conflict answers 409 | BR1 | race test | implemented (S1b plan) |
| AB5 | Import double execute | The same import is executed twice | One effect; the second answers the running or finished job | S11 | import test | implemented (S1b plan) |
| AB6 | Formula in CSV export | An item name starts with `=` | The export escapes it | BR10, export-csv | export test | implemented (S1b plan) |
| AB7 | History loss | A user deletes an item with issuance permanently, or retention runs on it | Refused or skipped; the issuance stays | BR13 | route + job test | implemented (S1b plan) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Item issuance records have no delete path. An item with issuance has no permanent delete | BR13; issuance is demand history |
| S01 | Every item issuance route has `requirePerm` with `item:fg-issuance:*` or `item:rm-issuance:*` | BR14 |
| H06 | New paths only. No current issuance contract changes | BR18 |
| D9 | One table `item_issuances`; composite FK `(item_id, item_type)` → `items(id, type)`; `qty Decimal(18,2)` with a CHECK for whole FG quantities | design session 2026-11-27 (user); BR2, BR5 |
| D14 | Save locks the item row `FOR SHARE` and upserts with `WHERE locked_at IS NULL` in one statement; import batches lock items and records in key order | flow.md → Save, Import |
| Rollout | The current issuance screens stay the source for the forecasts. Item issuance gets its history by user import from the current exports, in staging to test and in production at the release | BR19 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-27 (approach: new issuance in `item`) |
| C2 | Actors, permissions, scope | Clear | BR14, BR15 (user 2026-11-27) |
| C3 | Scope and non-goals | Clear | user 2026-11-27 (no reader move, no copy job) |
| C4 | Rules and examples | Clear | BR1–BR20 with AC1–AC28, AC16a, AC16b |
| C5 | Data, lifecycle, delete strategy | Clear | BR13 (user 2026-11-27), D11 |
| C6 | States and transitions | Clear | lock and unlock (BR7); item live, Trash, Others (BR3) |
| C7 | UX flow and list mode | Clear | BR10, BR16, BR20 (paged, user 2026-11-27); menu labels and layout come in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7, AC13–AC15 |
| C9 | Integrations and background work | Clear | import worker (BR8); retention job change (BR13); no Integration API |
| C10 | Non-functional, privacy, compliance | Clear | import limits as today (10 MB, 5,000 rows, 50,000 entries); export cap 50,000; no personal data |
| C11 | Impact on modules and the contract | Clear | new item issuance paths; item delete paths; permission registry; sidebar; channel delete reads a new FK |
| C12 | Terminology | Clear | "issuance", "channel", "rekap", "SKU" as in the current screens and the parent README |
| C13 | Completion signal | Clear | AC16 (history import), AC27 |

## Clarifications

### Session 2026-11-27

Context: the S1b text of `slices-todo.md` (rev 2) used the expand approach (`item_id` on `fg_issuances` and `rm_issuances`, backfill from `finish_goods.item_id`). Slice 1 replaced that approach with a new module and SKU as the mapping key (parent BR3, T6). The user asked to review S1b, D1, D2, and D9 again. D1 and D2 no longer apply (Codebase findings). D9 (two tables or one) is a design choice for `feature-design`.

Round 1:
- Q: Shape of S1b: new issuance in the item module, `item_id` on the current tables, or no change? → A: New issuance in the item module, beside the current menus, same flow; current tables untouched (user).
- Q: How does the history of the current issuance reach item issuance: a copy action per SKU, a manual CSV import, or no copy? → A: The user imports CSV by hand (user). Applied: BR8, BR19, AC16.
- Q: Which items can have issuance? → A: Same as today: FG items that are live; RM items that are live with Others on (user). Applied: BR3.
- Q: Channel master and period rules? → A: The same channel master; the period, quantity, and lock rules stay (user). Applied: BR4–BR7.

Round 2:
- Q: Import format? → A: Single and multi mode for FG and RM (user). Applied: BR8.
- Q: Permanent delete of an item with issuance? → A: Refuse; keep the history (user). Applied: BR13.
- Q: Permission keys? → A: `item:fg-issuance:*` and `item:rm-issuance:*` with the five current actions, granted from the current keys (user). Applied: BR14, BR15.
- Q: Sidebar? → A: In the group "Issuance", beside the current menus (user). Applied: BR16.

Round 3:
- Q: Accept `CODE` and `BARCODE` as names of the SKU column? → A: No, `SKU` only (user). Applied: BR8, AC13. Effect: the current single-mode files and the RM list export need a header edit before import; the FG rekap CSV needs none (AC16).
- Q: Clean Trash with items that have issuance? → A: Skip them and report the count (user). Applied: BR13, AC20.
- Q: Search? → A: SKU and name (user). Applied: BR12.
- Q: Transition SOP? → A: The current screens stay the source; item issuance is filled by import from the current exports (user). Applied: BR19.

Round 4:
- Q: The current FG rekap CSV always has an `ALL` column, and the current multi import refuses it. Accept `ALL` in the item multi import? → A: Yes, `ALL` is a column like any other channel (user). Applied: BR8, AC16a. This differs from the current import rule.

Ready stop:
- Q: List mode of the item issuance screens? → A: Paged, as the current issuance lists (user). Applied: BR20, AC28.

Design session (2026-11-27, `feature-design`):
- Q: Catat form: page or side panel? → A: Page (user). DS-F04: the channel quantities are line items. Applied: ui.md → Catat page.
- Q: Rekap: two tabs on one screen, or a separate page as today? → A: Two tabs, "Per Periode" and "Rekap Bulanan", each a route (user). Applied: ui.md.
- Q: D9, one table or two? → A: One table `item_issuances` with `item_type` and a composite FK to `items(id, type)` (user). Applied: data.md.
- Q: Labels of the new menus? → A: "Finish Goods" and "Raw Material" (user). Follow-up: the group already holds a current menu "Raw Material" (`sidebar.config.ts:487`); the user chose to relabel the current menus "Finished Good (Lama)" and "Raw Material (Lama)" during the transition. Applied: BR16, AC25, ui.md → Sidebar.
- Design defaults without a question (technical, ARC): wire key `item_id` (as the item module); base path `/api/app/item/issuance/{type}`; an eligible-item lookup under `:write`; period and channel chosen at preview, not at execute; single-mode channel required (no silent `ALL` default, as parent BR21); default CSV columns = active channel codes; the channel lookup accepts the new read keys.

DESIGN review r1 (2026-11-27):
- Q (finding F1): the current FG rekap CSV lists every channel of the master, also inactive ones; the item import refuses a file with an inactive channel column. Ignore an all-zero inactive column, or keep refusing the whole file? → A: Keep refusing the whole file (user). Applied: BR19, success signal, AC16, AC16b.

Assumptions:
- ASSUMPTION A1: the RM item issuance rekap CSV uses the same import format as FG (`SKU` plus channel codes), by parent BR11. The current RM rekap CSV uses channel names and extra columns.
- ASSUMPTION A2: the lock state does not move with the history import. The user locks the periods again after import.
- ASSUMPTION A3: an RM item that turns Others off keeps its issuance records; the records are hidden and take no new entry, as today (`rm/issuance.service.ts:109`).
- ASSUMPTION A4: the 7 known FG code and RM barcode collisions (parent Codebase findings) give row errors on history import for the side with a new SKU. The user fixes those rows by hand.

## Ready

Ready: 2026-11-27, user. A1–A4 accepted as defaults. Next: SA (`ui.md` requirements in `feature-design` step 6 part A).

## Open questions

- Executor `fe`: `PENDING` — owner: user, asked in `feature-plan`; blocks: execution.
