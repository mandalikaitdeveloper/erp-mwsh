# Finished goods

## Purpose

Update the lifecycle status of selected finished goods (FG) from Daftar Produk. Use the status options and write permission of the existing row action.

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

## Actors and permissions

| Actor | Access | Permission | Scope | Status |
|---|---|---|---|---|
| FG editor | Set the lifecycle status of selected FG | `inventory:fg:write` | FG master data | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| FG reader | Open Daftar Produk and read FG status | `inventory:fg:read` | FG master data | implemented |

## Scope

Add the bulk status action to the current FG list in Data Master.

## Business rules

| ID | Rule | Status |
|---|---|---|
| B1 | Apply one existing lifecycle status to the selected slugs. Include selections across pages in the current selection context. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B2 | Accept 1 to 500 slug entries. Treat duplicate slugs as one FG. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B3 | Refuse the entire batch if any selected FG is missing or in Trash. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B4 | Refuse the entire batch if a status change would affect an FG protected by [Prodev BR12](../../prodev/README.md#business-rules). | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| B5 | Update the status, timestamp, and authenticated actor of changed FG. Leave FG with the target status untouched. Return the changed count. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |

## Acceptance criteria

| ID | Scenario | Expected result | Status |
|---|---|---|---|
| AC1 | Select FG on two pages and confirm one target status. | Each selected FG reaches the target status. Other FG keep their status. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC2 | Select FG and cancel the dialog. | The dialog closes. The selection stays. The web app sends no request. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC3 | Submit a batch with changed and unchanged FG. | The result counts only the changed FG. The list refreshes and shows the new status. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC4 | Select more than 500 FG across pages. | The action is disabled. The selection bar shows the limit. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AC5 | Submit a batch that contains unavailable FG or an FG protected by Prodev. | The dialog identifies the blocking FG. The user can remove only those FG from the selection. | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |

## Abuse cases

| ID | Case | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|
| AB1 | Send the write without a token or FG write permission. | Return 401 or 403. All statuses stay the same. | S01 | Route authorization | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB2 | Send an invalid status, an extra actor field, or too many slugs. | Return 422. All statuses stay the same. | H02, S10 | Shared schema and route validation | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB3 | Include an FG from Trash or a missing slug. | Return 409 with the unavailable slugs. The valid FG keeps its original status. | B3 | Service rollback and route error | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB4 | Include an FG whose status is protected by Prodev. | Return 409 with the blocked slugs. The valid FG keeps its original status. | B4, D12 | Service guard and concurrent Projection write | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB5 | Replay the same target status. | Return zero changed FG when the same target status still applies. | B5 | Service replay | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| AB6 | Exceed the JSON body limit. | Return 413 before validation or write. | S06 | Route body limit | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |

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

## Decision on 2026-11-10

The user approved the module design. The action applies only to checked FG in Daftar Produk.

Reject the batch when a selected FG cannot change. Let the user remove the blocking selections and confirm again.
