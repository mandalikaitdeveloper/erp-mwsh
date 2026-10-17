# Inventory Stock Condition — Frontend Integration

Shared contract: `@erp/shared/inventory/stock-condition/stock-condition.schema`. There is no local wire mirror.
Enums: `@erp/shared/enums`. Permissions: `PERMISSIONS.inventory.*` from `@erp/shared/rbac/permissions`.

FE source status in this document: FE worktree branch `feature/qc-incoming-po-fe`, commit `7caee011`.
The FE track is under review. If the FE code changes, check this document again.

| Export | Use |
| --- | --- |
| `ResponseStockConditionSchema`, `ResponseStockConditionDTO` | One condition document (RM or FG union on `entity_type`) |
| `QueryStockConditionSchema`, `QueryStockConditionDTO`, `STOCK_CONDITION_SORT_KEYS` | List query |
| `ParamStockConditionSchema`, `ParamStockConditionDTO` | `:slug` of the detail request |
| `RMStockQuantitySchema`, `FGStockQuantitySchema`, `RMStockNonnegativeQuantitySchema`, `FGStockNonnegativeQuantitySchema` | Qty rules of a command or an import row (cap 1,000,000,000) |
| `RMStockBalanceQuantitySchema`, `FGStockBalanceQuantitySchema` | Response balance rules (no command cap, maximum `Number.MAX_SAFE_INTEGER`) |
| `StockBusinessDateSchema`, `StockReasonSchema`, `StockNotesSchema`, `StockSlugSchema` | Shared field rules |
| `StockConditionLocationSchema`, `StockConditionDocumentReferenceSchema` | Nested objects |

Field rules and data rules are in [README.md](./README.md) §3 and §7.

## Endpoints

| API | Permission | Status codes | FE consumer at `7caee011` |
| --- | --- | --- | --- |
| `GET /inventory/stock-condition` | `inventory:stock-condition:read` | 200, 401, 403, 422 | None |
| `GET /inventory/stock-condition/:slug` | `inventory:stock-condition:read` | 200, 401, 403, 404, 422 | None |

The FE has no service, query, hook, or route for these two endpoints. The FG reject screens use the reject endpoints (see [../fg/stock/reject/frontend-integration.md](../fg/stock/reject/frontend-integration.md)).
`permission-scopes.ts` classifies `inventory:stock-condition:read` in the permission dialog.

## Changed endpoints that the FE consumes

| API | FE service function | Query key | Shared response schema |
| --- | --- | --- | --- |
| `GET /inventory/rm/stock` | `features/inventory/rm/stock/stock.service.ts` `list` | `["inventory.rm.stock", params]` | `ResponseRMStockListSchema` |
| `GET /inventory/rm/stock/summary` | `summary` | `["inventory.rm.stock.summary", params]` | `ResponseRMStockSummaryListSchema` |
| `POST /inventory/rm/stock/adjust` | `adjust` | mutation | `ResponseRMStockAdjustSchema` |
| `GET /inventory/fg/stock` | `features/inventory/fg/stock/stock.service.ts` `list` | `["inventory.fg.stock", params]` | `ResponseFGStockListSchema` |
| `GET /inventory/fg/stock/summary` | `summary` | `["inventory.fg.stock.summary", params]` | `ResponseFGStockSummaryListSchema` |
| `POST /inventory/fg/stock/adjust` | `adjust` | mutation | `ResponseFGStockAdjustSchema` |
| `POST /inventory/{rm,fg}/stock/import/*` | `features/inventory/{rm,fg}/stock/import/import.service.ts` | import hooks | `Response{RM,FG}StockImportSchema` (preview counts) |
| `/warehouse` (`stock_role`) | `features/warehouse/warehouse.service.ts` | warehouse queries | `ResponseWarehouseSchema` |

### Stock lists and summaries

- Both stock tables show the columns `GOOD`, `HOLD` (RM only), `REJECT`, `TERSEDIA` (`available_qty`), and `TOTAL` (`total`, the physical total).
- A location column shows `locations[].qty`, which is the physical total of that location.
- The summary tables show `Fisik` (`total_qty`), `Avail` (`available_qty`), and the per-condition values `G`, `H` (RM only), and `R`.
- The filter dialog sends `stock_condition`. RM has `GOOD`, `HOLD`, `REJECT`. FG has `GOOD` and `REJECT` only.
- Hooks: `useRMStockList`, `useRMStockSummary`, `useRMStockTableState`, `useRMStockQuery`, `useRMStockSummaryTableState`, `useRMStockSummaryQuery`. The FG hooks have the same names with `FG`.

### Adjust idempotency

`useFormRMStockAdjust(open)` and `useFormFGStockAdjust(open)`:

- The hook makes a new `idempotency_key` (`crypto.randomUUID()`) each time the dialog opens.
- A retry of the same payload sends the same key. The API then returns 200 with `replayed: true`.
- A changed payload gets a new key before the request. This prevents 409 `IDEMPOTENCY_CONFLICT` from a changed form.
- After success, the hook makes a new key and invalidates the stock caches.

Cache invalidation after a stock write:

- RM: `invalidateAllRMStockCaches` invalidates `inventory.rm.stock`, `inventory.rm.stock.summary`, `["inventory", "rm", "stock", "summary"]`, `inventory-rm-stock`, outlet stock, and the forecast roots.
- FG: `invalidateAllFGStockCaches` (in `reject/use.reject.ts`) invalidates the reject root, the FG stock roots, outlet stock, and the forecast roots. The FG adjust also invalidates the recipe BOM cache.

### Import

- The upload step text is `Format wajib: BARCODE, LOCATION, CONDITION, QTY.` (RM) or `Format wajib: CODE, LOCATION, CONDITION, QTY.` (FG).
- The CONDITION hint is `GOOD, HOLD, atau REJECT` (RM) or `GOOD atau REJECT` (FG).
- The API refuses an old-format file with 400. The preview shows a row error for a `QC_INCOMING` location, a duplicate row, or a wrong condition.

### Warehouse `stock_role`

- The form dialog has a role choice from `WAREHOUSE_STOCK_ROLE_OPTIONS` (`STANDARD`, `QC Incoming`). The default is `STANDARD`.
- The detail page shows the role label from `WAREHOUSE_STOCK_ROLE_LABELS`.
- The list table state keeps a `stock_role` filter in the URL search.
- The API returns 400 `WAREHOUSE_STOCK_ROLE_INVALID` or `WAREHOUSE_STOCK_ROLE_LOCKED` without field details. The form shows the API message in the error toast (`errorAtom`).

## Flows

```mermaid
sequenceDiagram
    participant UI as Adjust dialog
    participant H as useForm{RM,FG}StockAdjust
    participant API as POST /inventory/{rm,fg}/stock/adjust
    UI->>H: open dialog
    H->>H: new idempotency_key
    UI->>H: submit payload
    H->>API: payload + idempotency_key
    API-->>H: 201 replayed=false
    Note over H,API: Network retry with the same payload and key
    H->>API: same payload + same key
    API-->>H: 200 replayed=true (first result)
    H->>H: new key, invalidate stock caches
```

## Edge cases

- `total` and `qty` are physical totals. Use `available_qty` for "available" text. Do not add `hold_qty` or `reject_qty` to `total`.
- RM `available_qty` excludes `GOOD` in `QC_INCOMING` warehouses. Thus `good_qty` can be more than `available_qty`.
- `stock_condition` with `HOLD` on the FG list returns 422.
- An adjust without `idempotency_key` returns 422. An adjust with `stock_condition` also returns 422.
- The import writes the target month only. A later month keeps its own snapshot.

## UIT

Manual and browser checks: [inventory stock condition FE UIT](../../../../../../docs/testing/inventory-stock-condition-fe-uit.md).
