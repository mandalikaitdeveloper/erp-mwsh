# Finished goods

## Purpose

Update the lifecycle status of selected finished goods (FG) from Daftar Produk. Use the status options and write permission of the existing row action.

Move an FG to Trash and back together with its paired RM (`raw_materials.paired_fg_id`), so a trashed FG leaves no live RM in the RM list, the RM forecast, or the purchase recommendation.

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
- **Trash and the paired RM.** The codebase findings of that change are in its [plan](../../../plans/2026-11-11-fg-trash-paired-rm.md#codebase-findings).

## Actors and permissions

| Actor | Access | Permission | Scope | Status |
|---|---|---|---|---|
| FG editor | Set the lifecycle status of selected FG | `inventory:fg:write` | FG master data | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| FG reader | Open Daftar Produk and read FG status | `inventory:fg:read` | FG master data | implemented |
| FG deleter | Move an FG and its live paired RM to Trash (T1) | `inventory:fg:delete` | FG master data and its paired RM | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| FG editor | Restore an FG and its trashed paired RM (T4) | `inventory:fg:write` | FG master data and its paired RM | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |

## Scope

Add the bulk status action to the current FG list in Data Master.

Move the paired RM with an FG soft delete and an FG restore. Out of scope: RM delete (it does not trash the FG), FG and RM purge, RM `forceDelete`, bulk delete, and the FG import revive path (follow-up [#255](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/255)).

## Business rules

| ID | Rule | Status |
|---|---|---|
| B1 | Apply one existing lifecycle status to the selected slugs. Include selections across pages in the current selection context. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B2 | Accept 1 to 500 slug entries. Treat duplicate slugs as one FG. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B3 | Refuse the entire batch if any selected FG is missing or in Trash. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B4 | Refuse the entire batch if a status change would affect an FG protected by [Prodev BR12](../../prodev/README.md#business-rules). | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B5 | Update the status, timestamp, and authenticated actor of changed FG. Leave FG with the target status untouched. Return the changed count. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| T1 | An FG soft delete also soft deletes its live paired RM in the same transaction. `inventory:fg:delete` is enough. The activity log names the RM. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T2 | Refuse the delete with 409 `FG_PAIRED_RM_IN_USE` when another live FG has the paired RM in its recipe. List the first 20 FG codes. Write nothing. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T3 | When the paired RM is already in Trash, delete only the FG. The response has `paired_rm: null`. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T4 | An FG restore also restores its trashed paired RM in the same transaction, whoever trashed it. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T5 | The trashed paired RM leaves its anchor group, the same as a direct RM delete ([anchor group BR18](../../forecast/anchor-group/README.md)). A restore does not put it back. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| T6 | A paired RM with stock or an open PO goes to Trash with its FG. A direct RM delete has no stock or PO guard either. Accepted risk. | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |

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

## Decision on 2026-11-10

The user approved the module design. The action applies only to checked FG in Daftar Produk.

Reject the batch when a selected FG cannot change. Let the user remove the blocking selections and confirm again.
