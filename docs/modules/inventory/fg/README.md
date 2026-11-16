# Finished goods

> Item master (2026-11): an FG is an item with an active FG role. `finish_goods` and `fg_stocks` are frozen; the menu reads `items`, `finish_good_details`, and `item_stocks`. The pair, `paired_fg_id`, the paired RM endpoints, the paired stock setting, and the FG statuses `PENDING` and `FAVOURITE` are removed ([item master](../item-master/README.md): IM1, IM2, IM3, IM8). Text below that names them describes the state before the release.

## Purpose

Update the lifecycle status of selected finished goods (FG) from Daftar Produk. Use the status options and write permission of the existing row action.

Move an FG to Trash and back together with its paired RM (`raw_materials.paired_fg_id`), so a trashed FG leaves no live RM in the RM list, the RM forecast, or the purchase recommendation.

Set, per FG, the setting that counts its FG stock as stock of the paired RM in the RM Recommendation, in Create FG, FG Builder, and Edit FG (F1–F3; the planning rules are in [forecast paired FG stock](../../forecast/paired-fg-stock/README.md)).

Pair an existing FG that has no paired RM from the Edit FG dialog. Link an existing unpaired RM, or create the RM from the FG data when no RM exists. Before this change only the FG builder created a pair, at FG create; now the FG builder (at create) and the Edit FG dialog (for an existing FG) both create one.

Pair at create in **Tambah Produk** too, in the same transaction as the FG (PC1–PC3). Let the FG delete keep the paired RM: **Hapus RM pasangan juga** (default on) trashes it; off releases the pair and keeps the RM live (TD1–TD4).

## Codebase findings

- **Exists.** The row action uses the shared lifecycle enum and sends one slug to the API (`apps/web/src/features/inventory/fg/components/table/columns.tsx:259`, `apps/api/src/modules/application/inventory/fg/fg.route.ts:89`).
- **Exists.** The selection retains slugs across pages and resets when the actor or filters change (`apps/web/src/hooks/use-table-report-selection.ts:6`, `apps/web/src/lib/table-report-selection.ts:22`).
- **Exists.** The Others actions send selected slugs from the current page (`apps/web/src/features/inventory/fg/components/index.tsx:78`).
- **Reuse.** Follow the row lock order and batch Prodev check of the Others action (`apps/api/src/modules/application/inventory/fg/fg.service.ts:435`).
- **Reuse.** Share the status labels with the existing row action and mutation (`apps/web/src/features/inventory/fg/components/table/columns.tsx:95`, `apps/web/src/features/inventory/fg/use.fg.ts:94`).
- **Affected.** Prodev create and edit depend on the FG row lock. The bulk action must follow the same protocol (`docs/modules/prodev/README.md:192`).
- **Affected.** The integration catalog sends status and uses the FG update timestamp for incremental sync (`apps/api/src/modules/integration/catalog/fg/fg.service.ts:7`).
- **Not found.** The FG router has no bulk lifecycle status endpoint (`apps/api/src/modules/application/inventory/fg/fg.route.ts:89`).
- **Practice.** Acquire row locks in a consistent order to reduce deadlock risk. [PostgreSQL 14 explicit locking](https://www.postgresql.org/docs/14/explicit-locking.html#LOCKING-DEADLOCKS).
- **Recommendation.** Send the selected slugs in one request. Validate and write them in one transaction.
- **Trash and the paired RM.** The codebase findings of that change are in its [plan](../../../plans/2026-11-11-fg-trash-paired-rm.md#codebase-findings-docsconventionsdiscoverymd-5).

### Paired RM link

- **Exists.** The relation `FGPairedRM` with the unique `raw_materials.paired_fg_id` (`apps/api/prisma/schema.prisma:846`). One FG has at most one paired RM. No migration is needed.
- **Exists.** Only the FG builder writes `paired_fg_id`. It creates the RM with the FG name, the FG unit, barcode = FG code, and `is_others = false` (`apps/api/src/modules/application/inventory/fg/builder/builder.service.ts:122`).
- **Exists.** The builder adds the paired RM to the FG recipe with `paired_rm_quantity`, default 1 (`builder.service.ts:194`). The RM forecast reads the member stock through the pair and the recipe multiplier ([anchor group BR8](../../forecast/anchor-group/README.md)).
- **Reuse.** `createRMWithParams` creates the RM and its forecast parameter (`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:175`).
- **Reuse.** The recipe save locks the FG row, refuses an open Prodev member, and locks the RM rows (`apps/api/src/modules/application/forecast/recipe/recipe.service.ts:166`, `inventory/shared/prodev-member.shared.ts:25`).
- **Reuse.** The builder checks `inventory:rm:write` and `forecast:recipe:write` after validation (`builder/builder.controller.ts:15`).
- **Reuse.** `RmPicker` lists RM through the RM list query (`apps/web/src/features/inventory/rm/components/rm-picker.tsx`).
- **Affected.** A PO of paired RM only may go to an FG warehouse. The QC handover then posts RM −qty and FG +qty of the paired FG, one to one ([QC handover to FG](../../qc/handover-to-fg/README.md#scope)). A pair with different units books wrong FG stock.
- **Affected.** PO submit and approve lock RM rows, then the paired FG rows (`apps/api/src/modules/application/purchase/po/po.service.ts:1160`). That is the reverse of the FG → RM order.
- **Affected.** Four writers can change a unit or `is_others` after a pair: FG edit (`apps/api/src/modules/application/inventory/fg/fg.service.ts:380`), RM edit (`apps/api/src/modules/application/inventory/rm/rm.service.ts:192`), RM import (`apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:147`), and FG import (`apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:100`). Builder pairs have this gap today.
- **Affected.** Both imports mark a bad row in the preview with a row error and skip it at execute (`apps/api/src/modules/application/inventory/rm/import/import.service.ts:220`).
- **Affected.** The RM Others bulk action (`setForecastEligibility`) sets `is_others` on many RM and locks the RM rows first (`apps/api/src/modules/application/inventory/rm/rm.service.ts:264`). Prodev creates FG with a unit but no paired RM (`prodev/projection/projection.service.ts:326`); no other FG update writes `unit_id`.
- **Affected.** FG edit locks only the FG row (`fg.service.ts:354`); RM edit locks only the RM row (`rm.service.ts:208`). Two parallel edits can each pass a guard and still leave different units.
- **Reuse.** A constraint trigger that raises `check_violation` already guards PO charges (`apps/api/prisma/migrations/20261111050000_po_discount_constraints/migration.sql:73`). Prisma does not read triggers, so the schema does not drift.
- **Affected.** `apps/api/scripts/backfill-paired-rm.ts` pairs FG and RM in bulk by FG code = RM barcode, run by hand per deployment ([anchor group](../../forecast/anchor-group/README.md)). It does not check units (found in T2, plan amendment 2026-11-12).
- **Constraint.** The FG code allows 100 characters (`packages/shared/src/inventory/fg/fg.schema.ts:7`). The RM barcode allows 50 (`packages/shared/src/inventory/rm/rm.schema.ts:45`).
- **Exists.** `POST /inventory/fg` (`fg.service.ts:247`) creates an FG without a pair; an absent unit falls back to PCS. `RequestFGSchema` also feeds the FG update route (`.omit(...).partial()`, `fg.route.ts`) and the builder `fg` body.
- **Exists.** `DELETE /inventory/fg/:slug` has no body or query and always trashes a live paired RM (T1, `fg.service.ts:594`).
- **Affected.** A released RM without `paired_fg_id` breaks its anchor group (BR5, BR6a); QC handover already refuses a trashed FG (`qc/handover/handover.service.ts:293`), so a release adds no handover risk.
- **Not found.** No endpoint or screen pairs an existing FG with an RM. `rm.service.update` does not write `paired_fg_id`. The RM list query has no pair filter (`packages/shared/src/inventory/rm/rm.schema.ts:93`).
- **Recommendation.** Add one FG endpoint that links or creates the paired RM and adds it to the recipe in one transaction. Call it from a new section in the Edit FG dialog. Reuse the builder rules so a link and a builder pair look the same.

## Actors and permissions

| Actor | Access | Permission | Scope | Status |
|---|---|---|---|---|
| FG editor | Set the lifecycle status of selected FG | `inventory:fg:write` | FG master data | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| FG reader | Open Daftar Produk and read FG status | `inventory:fg:read` | FG master data | implemented |
| FG deleter | Move an FG and its live paired RM to Trash (T1) | `inventory:fg:delete` | FG master data and its paired RM | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| FG editor | Restore an FG and its trashed paired RM (T4) | `inventory:fg:write` | FG master data and its paired RM | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| FG creator with pair | Create an FG with its paired RM in **Tambah Produk** (PC1–PC3) | `inventory:fg:write` and `inventory:rm:write` and `forecast:recipe:write`; mode `EXISTING` also `inventory:rm:read` | FG master data, its paired RM, and its recipe | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| FG pair editor | Link or create the paired RM of an FG (P1–P15) | `inventory:fg:write` and `inventory:rm:write` and `forecast:recipe:write`; link mode and the picker also `inventory:rm:read` | FG master data, its paired RM, and its recipe | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| FG editor | Set the paired FG stock setting in Create FG, FG Builder, and Edit FG (F1–F3) | `inventory:fg:write` | FG master data | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |

## Scope

Add the bulk status action to the current FG list in Data Master.

Move the paired RM with an FG soft delete and an FG restore. Out of scope: RM delete (it does not trash the FG), FG and RM purge, RM `forceDelete`, and bulk delete. An FG import that revives a trashed FG also restores its trashed paired RM (T7, [#255](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/255)).

Pair one FG at a time from the Edit FG dialog or at create in **Tambah Produk**. The FG delete asks whether the paired RM goes to Trash too. Keep every pair, also a builder pair, consistent in FG edit, RM edit, FG import, and RM import (P11, P12). Out of scope: unpair or replace outside the FG delete (TD2), a bulk or automatic pair run, pairing from the RM dialog, suppliers for the new RM, and a quantity other than 1.

## Business rules

| ID | Rule | Status |
|---|---|---|
| B1 | Apply one existing lifecycle status to the selected slugs. Include selections across pages in the current selection context. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B2 | Accept 1 to 500 slug entries. Treat duplicate slugs as one FG. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B3 | Refuse the entire batch if any selected FG is missing or in Trash. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B4 | Refuse the entire batch if a status change would affect an FG protected by [Prodev BR12](../../prodev/README.md#business-rules). | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B5 | Update the status, timestamp, and authenticated actor of changed FG. Leave FG with the target status untouched. Return the changed count. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| T1 | An FG soft delete also soft deletes its live paired RM in the same transaction when **Hapus RM pasangan juga** is on (TD1). `inventory:fg:delete` is enough. The activity log names the RM. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T2 | Refuse the delete with 409 `FG_PAIRED_RM_IN_USE` when another live FG has the paired RM in its recipe. List the first 20 FG codes. Write nothing. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T3 | When the paired RM is already in Trash, delete only the FG. The response has `paired_rm: null`. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T4 | An FG restore also restores its trashed paired RM in the same transaction, whoever trashed it. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T5 | The trashed paired RM leaves its anchor group, the same as a direct RM delete ([anchor group BR18](../../forecast/anchor-group/README.md)). A restore does not put it back. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T6 | A paired RM with stock or an open PO goes to Trash with its FG. A direct RM delete has no stock or PO guard either. Accepted risk. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T7 | An FG import in `update` mode that revives a trashed FG also restores its trashed paired RM in the same chunk transaction, whoever trashed it (as T4). An FG that was live before the import keeps its trashed RM in Trash (T3). `skip` mode revives nothing. The job result warns `RM <barcode> dipulihkan bersama FG <code>`. | implemented ([plan](../../../plans/2026-11-12-fg-import-revive-paired-rm.md)) |
| P1 | Pair only a live FG that has no paired RM, live or in Trash. Else refuse with 409 `FG_ALREADY_PAIRED`. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P2 | Link mode: the RM is live, not `is_others`, has no paired FG, and has the same unit as the FG. Else refuse: 404 for a missing or trashed RM, 422 for an `is_others` RM, 409 `RM_ALREADY_PAIRED` for a paired RM, 422 `PAIR_UNIT_MISMATCH` when a unit differs or is empty. The QC handover moves RM to FG one to one. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P3 | The matching key is FG code = RM barcode. The dialog proposes that RM first. The user can pick another unpaired RM; the server does not compare the barcode. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P4 | Create mode: create the RM the same way as the builder: FG name, FG unit, barcode = FG code, `is_others = false`, default forecast parameter, no supplier. Refuse with 422 when the FG has no unit, or when the FG code has more than 50 characters (the RM barcode limit). | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P5 | Create mode: when an RM already has the FG code as barcode, live or in Trash, refuse with 409 `RM_BARCODE_TAKEN` and name that RM. Do not create a second RM. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P6 | When the FG recipe has no item for the paired RM, add one item with quantity 1 and no size calculation. Create the recipe when the FG has none. Do not change an existing item. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P7 | When P6 adds an item and the FG is an open Prodev member, refuse the whole action with the recipe save error ([Prodev BR12](../../prodev/README.md#business-rules)). | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P8 | Write the pair, the new RM, and the recipe item in one transaction. Lock the FG row first, then the RM row (D14). | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P9 | No unpair and no replace, except the release of TD2. A paired FG shows its RM read only. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P10 | A deadlock or serialization failure answers 409 `Data sedang diproses. Coba lagi.` Nothing partial is written (D14, as AB9). | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P11 | Pair invariant: a paired FG and its paired RM keep the same unit, and the paired RM stays not `is_others`. It applies to every pair, also a builder pair, live or in Trash. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P12 | FG edit and RM edit refuse a change that breaks P11 with 422 `PAIR_UNIT_LOCKED`. FG import and RM import mark that row with a row error in the preview, and check it again at execute under the row lock; the other rows continue. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P13 | Lock protocol for every writer of P11 (pair, FG edit, RM edit, FG import, RM import, RM Others bulk action, the paired RM backfill script): lock the FG row, then its paired RM row, then check. RM edit and RM import read `paired_fg_id` first, lock that FG, lock the RM, and check that the pair did not change. Imports lock the FG rows in id order, then the RM rows in id order. The RM Others bulk action keeps its RM lock and refuses the whole batch with 422 `PAIR_UNIT_LOCKED` when it would set Others on a paired RM; it never takes an FG lock. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| P14 | A database constraint trigger also enforces P11 on `raw_materials` and `finish_goods`. For a unit change it reads the other row of the pair with a share lock, so a parallel edit waits and then fails. The Others check and an unpaired row take no other lock. The service maps its `check_violation` to 422 `PAIR_UNIT_LOCKED`. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| F1 | The paired FG stock setting is a boolean on the FG, default off. Create FG, FG Builder, and Edit FG set it. FG import does not read or change it: a new FG from import starts off, an imported update keeps the value. | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| F2 | The setting can be on for an FG without a paired RM. It takes effect only while the FG has a live paired RM ([forecast PS1](../../forecast/paired-fg-stock/README.md#business-rules)). The form shows the hint when the FG has no paired RM. | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| F3 | The activity log names the setting value: on create (Create FG and FG Builder) the value, on edit the old and new value when it changes. An edit with the same value adds nothing for the setting. | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| P15 | P11 is in force from the migration on. The migration refuses to apply while any pair breaks P11 and reports the count. Fix each pair first in the edit dialogs: a save that makes the pair consistent passes P12 and P14. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| PC1 | **Tambah Produk** may send a pair: none (default), mode `EXISTING` with an RM slug, or mode `NEW`. The FG and the pair save in one transaction; a refused pair creates no FG. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| PC2 | The pair at create follows P2 and P4–P8, P10, with the unit and code of the new FG (an FG without a unit gets PCS). P1 always holds for a new FG. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| PC3 | The FG update and the builder `fg` body do not accept the pair field (422 for an extra field). | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| TD1 | `DELETE /inventory/fg/:slug` takes `trash_paired_rm` (default true). True keeps T1–T3 and T5 as they are. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| TD2 | False: only the FG goes to Trash. The live or trashed paired RM keeps its `deleted_at`, loses `paired_fg_id` (pair released), and leaves its anchor group, as T5 does. T2 does not apply. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| TD3 | A restore of an FG whose pair was released restores only the FG. The user can pair it again (P1–P10). | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| TD4 | The response names the trashed RM (`paired_rm`) or the released RM (`released_rm`); the activity log names it by id and barcode. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |

## Acceptance criteria

| ID | Scenario | Expected result | Status |
|---|---|---|---|
| AC1 | Select FG on two pages and confirm one target status. | Each selected FG reaches the target status. Other FG keep their status. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC2 | Select FG and cancel the dialog. | The dialog closes. The selection stays. The web app sends no request. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC3 | Submit a batch with changed and unchanged FG. | The result counts only the changed FG. The list refreshes and shows the new status. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC4 | Select more than 500 FG across pages. | The action is disabled. The selection bar shows the limit. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC5 | Submit a batch that contains unavailable FG or an FG protected by Prodev. | The dialog identifies the blocking FG. The user can remove only those FG from the selection. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC6 | Delete an FG with a live paired RM. | The confirm dialog names the RM. After the delete, the FG and the RM are in Trash, and the FG and RM lists refresh. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| AC7 | Restore an FG whose paired RM is in Trash. | The confirm dialog names the RM. After the restore, both are live again. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| AC8 | Open Edit FG for an unpaired FG when an unpaired RM has the FG code as barcode. Confirm **Hubungkan**. | The section proposes that RM. After the link, the section shows the RM read only, and the RM is in the FG recipe with quantity 1. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC9 | Open Edit FG for an unpaired FG when no RM has the FG code as barcode. Confirm **Buat RM dari FG**. | A new RM exists with the FG name, unit, and code as barcode. It is paired and in the FG recipe. The RM list shows it. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC10 | Pick another unpaired RM in the picker and confirm. | That RM is paired. Paired, trashed, and `is_others` RM are not in the picker. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC11 | Open Edit FG for a paired FG. | The section shows the RM name and barcode read only, with **Di Trash** when the RM is in Trash. No pair action shows. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC12 | Open Edit FG without one of the three write permissions. Then open it with them but without `inventory:rm:read`. | First: the pair actions do not show. Second: only **Buat RM dari FG** shows. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC13 | Open Edit FG for an FG whose code has more than 50 characters, or for an FG without a unit. | **Buat RM dari FG** is disabled with its hint, and a long code asks for no proposal. An RM with another unit is never proposed (AC16) and the server refuses it with 422 `PAIR_UNIT_MISMATCH`. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC14 | Change the unit of a paired FG or RM in its edit dialog. Then set a paired RM to Others. | First: the save fails with **Unit tidak bisa diubah: produk ini punya pasangan FG/RM**. Second: the save fails with **RM pasangan FG tidak bisa dijadikan Others**. Nothing changes. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC15 | Import an FG or RM file that changes the unit of a paired row. | The preview shows a row error on that row. The other rows import. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC16 | Open Edit FG for an unpaired FG when the RM with the FG code as barcode is paired, in Trash, Others, or has another unit. | The section names that RM and the reason. **Buat RM dari FG** does not show. The picker stays. | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AC17 | In **Tambah Produk**, choose **Buat RM dari FG** and save. | One request creates the FG and its RM (FG name, unit, code as barcode), paired and in the recipe with quantity 1. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AC18 | In **Tambah Produk**, link an RM of another unit, or an RM that another FG holds. | The save fails with the server message; no FG is created. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AC19 | Delete an FG with a live paired RM and keep **Hapus RM pasangan juga** on. | Same as AC6. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AC20 | Delete an FG with a live paired RM and turn the option off. | The FG goes to Trash; the RM stays live, unpaired, and out of its anchor group; the toast names the released RM. A restore brings back only the FG. | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AC21 | Open Edit FG for a paired FG, turn on **Hitung stok FG di Rekomendasi RM**, and click **Update Produk**. | The FG saves with the setting on. Reopen: the switch is on. The RM Recommendation counts the FG stock ([forecast AC1](../../forecast/paired-fg-stock/README.md#acceptance-criteria)). | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| AC22 | As a user with `inventory:fg:write` and without `inventory:fg:forecast:write`, create an `ACTIVE` FG in Create FG with the switch on and **Tanpa RM pasangan**; then one with the switch on and **Buat RM dari FG**. Then create an `ACTIVE` FG in FG Builder with the switch on and **Buat RM pasangan** checked; its paired RM is in no anchor group. | Both FG save with the setting on. The first shows the hint **Berlaku setelah FG punya RM pasangan** and has no effect in the RM Recommendation; the second hides the hint and counts its FG stock at once. The second counts its FG stock at once. After the first FG is paired in Edit FG, its FG stock counts too. | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |
| AC23 | Import an FG file in `update` mode with the code of an FG in Trash whose paired RM is in Trash. | After the import, the FG and the RM are live. The result names the RM. The RM list shows it. | implemented ([plan](../../../plans/2026-11-12-fg-import-revive-paired-rm.md)) |

## Abuse cases

| ID | Case | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|
| AB1 | Send the write without a token or FG write permission. | Return 401 or 403. All statuses stay the same. | S01 | Route authorization | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB2 | Send an invalid status, an extra actor field, or too many slugs. | Return 422. All statuses stay the same. | H02, S10 | Shared schema and route validation | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB3 | Include an FG from Trash or a missing slug. | Return 409 with the unavailable slugs. The valid FG keeps its original status. | B3 | Service rollback and route error | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB4 | Include an FG whose status is protected by Prodev. | Return 409 with the blocked slugs. The valid FG keeps its original status. | B4, D12 | Service guard and concurrent Projection write | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB5 | Replay the same target status. | Return zero changed FG when the same target status still applies. | B5 | Service replay | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB6 | Exceed the JSON body limit. | Return 413 before validation or write. | S06 | Route body limit | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB7 | Delete without `inventory:fg:delete`, or restore without `inventory:fg:write`. | Return 401 or 403. The FG and the RM stay as they were. | S01, T1, T4 | Route authorization | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| AB8 | Delete an FG whose paired RM another live FG uses in its recipe, also while that recipe is being saved. | Return 409 `FG_PAIRED_RM_IN_USE`. Nothing is written. | T2, D14 | Service 409 and held-lock race test | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| AB9 | Delete or restore while a PO submit or approve locks the same RM. | A deadlock answers 409 `Data sedang diproses. Coba lagi.`, not 500. Nothing partial is written. | D14 | Service deadlock mapping | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| AB10 | Pair without a token or without a required permission (README actor row). | Return 401 or 403. Nothing is written. | S01 | Route authorization, one 403 per missing key | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB11 | Send an unknown mode, an extra field, or an RM slug in create mode. | Return 422. Nothing is written. | H02, S10 | Shared schema and route validation | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB12 | Two requests pair one RM to two FG at the same time. | One succeeds. The other returns 409 `RM_ALREADY_PAIRED`. | P2, D14 | Parallel race test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB13 | Double submit, or two create requests for one FG. | One pair and one RM exist. The repeat returns 409 `FG_ALREADY_PAIRED`. | P1, P5 | Replay and parallel race test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB14 | Link a trashed or `is_others` RM through a direct API call. | Return 404 or 422. Nothing is written. | P2 | Service test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB15 | Pair while a PO submit or approve locks the same RM and FG. | A deadlock answers 409, not 500. Nothing partial is written. | P10, D14 | Service deadlock mapping test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB16 | Link an RM with another unit through a direct API call, to book QC handover stock in the wrong unit. | Return 422 `PAIR_UNIT_MISMATCH`. Nothing is written. | P2 | Service test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB17 | Change the unit of a paired row between the import preview and execute. | Execute skips that row with a row error. The pair keeps one unit. | P12, D13 | Import execute test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB18 | Create mode without `inventory:rm:read` when an RM has the FG code as barcode. | Return 409 `RM_BARCODE_TAKEN` without the RM identity. | P5, H04 | Route test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB19 | Put CR or LF in an FG code or RM barcode, then pair. | The activity log entry has no control character. | S26 | Service test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB20 | Change the FG unit and the paired RM unit in two parallel edits, or in a parallel edit and import. | One write succeeds. The other returns 422 `PAIR_UNIT_LOCKED`, or 409 on a deadlock. The pair keeps one unit. | P13, P14, D13, D14 | Held-lock race test and a direct SQL update test against the trigger | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB21 | Set Others on a paired RM through the RM Others bulk action. | Return 422 `PAIR_UNIT_LOCKED`. No RM in the batch changes. | P11, P13 | Service test | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB22 | Run the migration on a database with a pair that breaks P11. | The migration stops with the count. Nothing is applied. | P15 | Migration test (`test:migration`) | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |
| AB23 | Create an FG with a pair without `inventory:rm:write` or `forecast:recipe:write` (or `inventory:rm:read` in mode `EXISTING`). | Return 403; no FG is created. | S01, PC1 | Route test | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AB24 | Send the pair field in the FG update or in the builder `fg` body. | Return 422. Nothing is written. | PC3, H02 | Route test | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AB25 | Send `trash_paired_rm=false` for an FG whose paired RM another live FG uses in its recipe. | Only the FG goes to Trash; the RM stays live and is released. No 409. | TD2 | Service test | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AB26 | Send `trash_paired_rm` with a value that is not a boolean. | Return 422. Nothing is written. | TD1, H02 | Route test | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| AB27 | Set the paired FG stock setting through create, builder, or edit without a token or without `inventory:fg:write`; or send a non-boolean value. | Return 401, 403, or 422. Nothing is written. A caller with `inventory:fg:write` and without `inventory:fg:forecast:write` can set it. | S01, H02 | Route test (create, builder, edit) | implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D03, D09, D14 | Lock selected FG in ID order. Check membership in one query. Update changed rows in one statement. | Preserve the Prodev lock protocol and atomic batch behavior. |
| H06 | Add a dedicated endpoint and shared contract. | Preserve the single-row status contract. |
| S01, FS01 | Reuse FG write permission in the API and the selection bar. | The same FG master data scope applies. |
| S06 | Limit the batch and the JSON body. | Bound input size before work starts. |
| FD04 | Reuse the current pagination and full checked selection for status. | The status dialog states that checked FG can span pages. |
| C01 | Run the bounded write in the request. | The caller needs the immediate result of the transaction. |
| S02 | Use one bounded activity entry after success. | The existing operational log stores up to 255 characters. |
| S11 | Scope is FG master data. | B5 makes a repeated assignment a no-op when the target status still applies. |
| T07 | Verify the outcome of a concurrent Prodev write. | A batch must respect the same invariant as the row action. |
| D14, L061 | Trash and restore lock the FG row first, then the paired RM row. Map a deadlock or serialization failure to 409. | Recipe save, recipe import, and Prodev lock FG → RM. PO submit and approve lock RM → FG; no single order avoids every pair. |
| A02 | Share the RM trash and restore rows through `inventory/shared/rm-trash.shared.ts`. | The FG service never imports the RM service. |
| S02 | Log the FG by code and the RM by id and barcode first. | The activity log cuts after 252 characters; an RM slug can have 255. |
| H06 | Pair: a new FG endpoint, additive optional `paired` and exact `barcode` filters on the RM list query, and a new 422 code on FG and RM edit and import. | No existing response changes shape; `paired_rm` is already on `ResponseFGSchema`. |
| S01, FS01 | Pair: require `inventory:fg:write` on the route; check `inventory:rm:write` and `forecast:recipe:write` after validation, and `inventory:rm:read` in link mode, as the builder does. Gate the actions and the picker with the same keys. | The action writes FG, RM, and recipe rows. |
| D14, D03 | Pair: lock the FG row, then the RM row. Map P2002 on `paired_fg_id` or `barcode` to 409, and a deadlock or serialization failure to 409. | The same order as recipe save and FG trash. PO submit locks RM → FG; no single order avoids every pair (L061). The unique index closes the race. |
| C01 | Pair: run in the request. Enqueue the RM sheet sync after commit. | One bounded write; the user needs the result. |
| D13 | Pair invariant (P11–P15): the service guard in the seven writers (the backfill script skips a unit mismatch), plus a constraint trigger in the migration SQL. No column changes. | A check at pair time alone breaks after a later edit or import. A cross-table rule cannot be a `CHECK` or a unique index. |
| D14 | Pair invariant writers lock FG → RM (P13). | The same order as pair, recipe save, and FG trash. PO submit locks RM → FG; a deadlock answers 409 (P10). |
| S26 | Pair log: remove control characters from the FG code and RM barcode before the activity log. | The FG code and RM barcode allow control characters inside the value. |
| H04 | `RM_BARCODE_TAKEN` names the RM only for a caller with `inventory:rm:read`. | Create mode does not need that key. |
| H06 | Create pair: an optional `paired_rm` in the create body only; delete option: an optional query key with the old default, and an additive `released_rm` in the delete response. | Old clients keep their behavior. |
| A02, D03 | Create pair: the FG create and the pair share one transaction through a shared pair helper in `inventory/shared/`, used by the create and by `POST /:slug/paired-rm`. | One code path for P2–P10; no partial FG. |
| D14 | Delete with release: lock the FG row, then the paired RM row, as T1 does. | The pair lock order (P13). |
| A02 | Pair: reuse `createRMWithParams` and `assertNotOpenProdevMember` from `inventory/shared/`. | The FG service never imports the RM or recipe service. |

| H06, D11 | Paired FG stock setting: one boolean column with default false; an optional field on `RequestFGSchema` (Create FG, the `fg` part of the FG Builder request, Edit FG) and on `ResponseFGSchema`. | Additive; no delete strategy change. |
| S02 | Paired FG stock setting: the create, builder, and edit activity logs name the setting value (F3). | The setting changes the purchase recommendation, so a change must be traceable (forecast AB1). |

## Decision on 2026-11-12

The user chose: pair at create in one transaction; a delete option **Hapus RM pasangan juga** (default on); off releases the pair and keeps the RM live; a released anchor group member leaves its group; the 409 of T2 stays when the option is on. Roster: inline, no doc review, code review by codex:gpt-6-luna.

The user chose a per-FG setting in Create FG, FG Builder, and Edit FG, default off, set with `inventory:fg:write`. It can be on before the FG has a paired RM and takes effect once it has one. It counts the paired FG stock in the RM Recommendation ([forecast paired FG stock](../../forecast/paired-fg-stock/README.md)).

## Decision on 2026-11-11

The user chose the pair design: one FG at a time in the Edit FG dialog, FG code = RM barcode as the matching key, add the RM to the recipe with quantity 1 when it is missing, and no unpair or replace.

## Decision on 2026-11-10

The user approved the module design. The action applies only to checked FG in Daftar Produk.

Reject the batch when a selected FG cannot change. Let the user remove the blocking selections and confirm again.
