# RM Stock — Frontend Integration Contract

Backend scope: [`README.md`](./README.md). Condition rules: [`../../stock-condition/README.md`](../../stock-condition/README.md).

## Shared schema (single source, no FE mirror)

| Import | Use |
| --- | --- |
| `@erp/shared/inventory/rm/stock/stock.schema` | `QueryRMStockDTO`, `QueryRMStockSummaryDTO`, `RequestAdjustRMStockDTO`, `ResponseRMStockListDTO`, `ResponseRMStockSummaryListDTO`, `ResponseRMStockAdjustDTO` |
| `@erp/shared/inventory/rm/stock/import/import.schema` | `ResponseRMStockImportDTO`, `ResponseRMStockImportPreviewDTO`, `RequestExecuteRMStockImportDTO`, `ResponseEnqueueRMStockImportDTO`, `ResponseRMStockImportStatusDTO` |
| `@erp/shared/enums` | `RMStockConditionDTO` (`GOOD`, `HOLD`, `REJECT`) |

Each item, each `locations[]` entry, and each `months[]` entry has `good_qty`, `hold_qty`, `reject_qty`, `physical_qty`, and `available_qty`.
`total`, `locations[].qty`, and `months[].total_qty` are the physical total (`GOOD + HOLD + REJECT`).

## Endpoint table

| Method | Path | Permission | Status | Service function |
| --- | --- | --- | --- | --- |
| `GET` | `/inventory/rm/stock` | `inventory:rm-stock:read` | 200, 401, 403, 422 | `list(params)` |
| `GET` | `/inventory/rm/stock/summary` | `inventory:rm-stock:read` | 200, 401, 403, 422 | `summary(params)` |
| `POST` | `/inventory/rm/stock/adjust` | `inventory:rm-stock:write` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `adjust(body)` |
| `POST` | `/inventory/rm/stock/import/preview` | `inventory:rm-stock:write` | 201, 400, 401, 403, 413 | `preview(file)` |
| `GET` | `/inventory/rm/stock/import/preview/:import_id` | `inventory:rm-stock:read` | 200, 401, 403, 404, 422 | `getPreview(importId)` |
| `POST` | `/inventory/rm/stock/import/execute` | `inventory:rm-stock:write` | 202, 400, 401, 403, 409, 422 | `execute(body)` |
| `GET` | `/inventory/rm/stock/import/status/:import_id` | `inventory:rm-stock:read` | 200, 401, 403, 404, 422 | `getStatus(importId)` |

## Service (`stock.service.ts`)

```ts
// apps/web/src/features/inventory/rm/stock/stock.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockListDTO,
    QueryRMStockSummaryDTO,
    ResponseRMStockSummaryListDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";

const toParams = (q: QueryRMStockDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    if (q.location_slug) p.location_slug = q.location_slug;
    if (q.period_month) p.period_month = q.period_month;
    if (q.stock_condition) p.stock_condition = q.stock_condition;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "updated_at") as string;
    p.sortOrder = (q.sortOrder ?? "desc") as string;
    return p;
};

const toSummaryParams = (q: QueryRMStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "barcode") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (params: QueryRMStockSummaryDTO): Promise<ResponseRMStockSummaryListDTO> =>
    apiFetch(`${BASE}/summary`, { searchParams: toSummaryParams(params) });

export const adjust = (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- `toSummaryParams` does not send `period_month` or `period_month_to`. The API ignores them on the summary.
- The service does not parse the response with Zod.

## queryOptions factory (`stock.queries.ts`)

```ts
// apps/web/src/features/inventory/rm/stock/stock.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO, QueryRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryRMStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
```

## Hooks (`use.stock.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useRMStockList(params)` | READ | `useQuery(stockQueries.list(params))` |
| `useRMStockSummary(params)` | READ | `useQuery(stockQueries.summary(params))` |
| `useFormRMStockAdjust(open?)` | WRITE | `useMutation<ResponseRMStockAdjustDTO, ApiClientError, RequestAdjustRMStockDTO>`, mutation key `["inventory.rm.stock", "adjust"]`. Returns the mutation, `idempotencyKey`, and `resetIdempotencyKey`. |
| `useRMStockTableState()` | TableState | URL search state of `/inventory/rm/stock/`: search (debounce 500 ms), sort, page, `location_slug`, `period_month`, `stock_condition`. |
| `useRMStockSummaryTableState()` | TableState | URL search state of `/inventory/rm/stock/summary/`. |
| `useRMStockQuery(params)` | QueryWrapper | `{ data: items, meta, isLoading, isFetching, isError, refetch }` |
| `useRMStockSummaryQuery(params)` | QueryWrapper | Same shape for the summary. |
| `useRMStockLocationOptions()` | Options | `RAW_MATERIAL` warehouses (`warehouseQueries.list({ type: "RAW_MATERIAL", take: 100 })`). Value is the slug. |
| `useRMStockPickerOptions()` | Options | RM list (`inventoryRmQueries.list({ take: 500 })`) for the RM select of the adjust dialog. |

Adjust idempotency key:

1. The hook makes a new UUID when the dialog opens (`open` changes to `true`).
2. A retry with the same payload sends the same key. The API then returns 200 with `replayed: true`.
3. If the payload changes, the hook makes a new key before it sends the request.
4. After a success, the hook makes a new key for the next adjust.

Cache invalidation after a successful adjust: `invalidateAllRMStockCaches` invalidates `inventory.rm.stock`, `inventory.rm.stock.summary`, `["inventory", "rm", "stock", "summary"]`, `inventory-rm-stock`, the outlet stock root, and the forecast roots. The hook also calls `invalidateRecipeBom`.

## RBAC wiring (FE)

| Gate | Location | Key |
| --- | --- | --- |
| Route guard (list, summary) | `app/(application)/inventory/rm/stock/index.tsx`, `.../summary/index.tsx` | `inventory:rm-stock:read` |
| Route guard (import) | `app/(application)/inventory/rm/stock/import/index.tsx` | `inventory:rm-stock:write` |
| Adjust action | `components/table/columns.tsx` → `<Can perm={PERMISSIONS.inventory.rmStockWrite}>` | `inventory:rm-stock:write` |
| Sidebar | `components/layout/sidebar.config.ts` | read entries `inventory:rm-stock:read`, import entry `inventory:rm-stock:write` |

The API `requirePerm` is the security boundary. The FE gates are UX only.

## Adjust flow

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Open the adjust dialog, select month, mode, qty, reason
    FE->>BE: POST /inventory/rm/stock/adjust (idempotency_key)
    alt first request
        BE-->>FE: 201 { rm_name, location_code, period_month, qty, qty_before, movement_id, replayed: false }
    else identical retry
        BE-->>FE: 200 { ..., replayed: true }
    end
    FE->>FE: invalidate the stock caches
    FE-->>User: Toast "Stok berhasil diadjust"
```

## BE edge cases

| Case | API behavior | FE behavior |
| --- | --- | --- |
| Past month selected | The delta also changes `GOOD` of every later month. | The dialog shows `Koreksi bulan lalu ikut memperbarui saldo GOOD bulan-bulan sesudahnya.` |
| OUT more than `GOOD` now or in a later month | 400 `STOCK_INSUFFICIENT` | The dialog passes the error to `handleApiFormError`. |
| Month outside the correction window | 400 `BAD_REQUEST` | The month select offers the current month and the 6 months before it (`last7MonthOptions`). |
| `QC_INCOMING` warehouse | 400 `WAREHOUSE_STOCK_ROLE_INVALID` | Show the API message. |
| Same key, other payload | 409 `IDEMPOTENCY_CONFLICT` | The hook makes a new key when the payload changes. |
| `stock_condition` in the adjust body | 422 | The form does not send it. The adjust always targets `GOOD`. |
| Outlet code as `location_slug` | 404 `NOT_FOUND` `Lokasi tidak ditemukan`. RM has no outlet location. | The location select shows `RAW_MATERIAL` warehouses only. |
| `barcode` is `null` | The response has `barcode: null`. | The table shows `—`. |
| `qty` with more than 2 decimals | 422 `VALIDATION_ERROR` | The qty input has a step of `0.01`. |

## Import wizard contract

### Service (`import/import.service.ts`)

```ts
// apps/web/src/features/inventory/rm/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseRMStockImportDTO,
  ResponseRMStockImportPreviewDTO,
  ResponseEnqueueRMStockImportDTO,
  ResponseRMStockImportStatusDTO,
  RequestExecuteRMStockImportDTO,
} from "@erp/shared/inventory/rm/stock/import/import.schema";

const BASE = "/inventory/rm/stock/import";

export const preview = (file: File): Promise<ResponseRMStockImportDTO> => {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (
  importId: string,
): Promise<ResponseRMStockImportPreviewDTO> =>
  apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
  body: RequestExecuteRMStockImportDTO,
): Promise<ResponseEnqueueRMStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: body,
  });

export const getStatus = (
  importId: string,
): Promise<ResponseRMStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
```

### queryOptions factory (`import/import.queries.ts`)

```ts
// apps/web/src/features/inventory/rm/stock/import/import.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as rmStockImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const rmStockImportQueries = {
  preview: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.rm.stock.import", "preview", importId],
      queryFn: () => rmStockImportService.getPreview(importId),
      enabled: !!importId,
    }),
  status: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.rm.stock.import", "status", importId],
      queryFn: () => rmStockImportService.getStatus(importId),
      enabled: !!importId,
      refetchInterval: (q) =>
        q.state.data && TERMINAL.has(q.state.data.state) ? false : 700,
    }),
};
```

The status query polls every 700 ms until the state is `completed` or `failed`.

### Hooks (`import/use.import.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useRMStockImportActions()` | ACTION | `preview` (mutation key `["inventory.rm.stock.import", "preview"]`) and `execute` (`["inventory.rm.stock.import", "execute"]`). A 413 on preview shows `Gagal: File melebihi batas maksimum baris (5000 baris).` Returns `invalidateRMStock()`. |
| `useRMStockImportPreview(importId)` | READ | `useQuery(rmStockImportQueries.preview(importId))` |
| `useRMStockImportStatus(importId)` | READ | Status query plus `done`, `failed`, `progress`, and `result`. |

`invalidateRMStock()` invalidates `inventory.rm.stock` and calls `invalidateRecipeBom`.

### Import flow

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Optional: "Unduh Template" on the upload step
    FE->>BE: GET /inventory/rm/stock/import/template
    BE-->>FE: 200 text/csv (saved as template-import-stok-rm.csv)
    User->>FE: Upload CSV (BARCODE, then one column per RM warehouse code)
    FE->>BE: POST /inventory/rm/stock/import/preview (multipart file)
    BE-->>FE: 201 { import_id, total, valid, invalid, rows, createdAt }
    User->>FE: Select the target month, then execute
    FE->>BE: POST /inventory/rm/stock/import/execute { import_id, period_month }
    BE-->>FE: 202 { import_id, jobId, state: "queued" }
    loop every 700 ms until completed or failed
        FE->>BE: GET /inventory/rm/stock/import/status/:import_id
        BE-->>FE: 200 { state, progress, result? }
    end
    FE->>FE: invalidateRMStock()
```

### BE edge cases (import)

| Case | API behavior |
| --- | --- |
| A long-format file (`LOCATION`, `CONDITION`, `QTY` columns) | 400: the location headers are not known codes. |
| Every cell | Sets the `GOOD` balance only. Other conditions do not change. |
| Cell empty | The cell is skipped. It is not in `rows`. |
| Cell `0` | Sets the `GOOD` balance of the target month to 0. |
| Column for a `QC_INCOMING` warehouse | Its cells are invalid in the preview. |
| Same `BARCODE` in two rows | The cells of both rows are invalid. |
| Later months | `execute` changes the target month only. Later month rows keep their values. |
| Preview older than 300 s | `GET .../preview/:import_id` returns 404 and `execute` returns 400. Upload the file again. |
| Second execute for the same `import_id` | 409 `Proses import sedang berjalan` while the lock exists. |
| Result | `result` has `import_id`, `period_month`, `total`, `applied`, `unchanged`, `skipped`, and `warnings`. |

## §C integration-ready gate

| Item | Status |
| --- | --- |
| Documented | This file and [`README.md`](./README.md). |
| Single source | The FE imports `@erp/shared/inventory/rm/stock/**` directly. |
| Parse test | S09 live check: the list, summary, adjust, and import preview responses pass the shared schemas (`docs/superpowers/reviews/2026-10-16-stock-condition-verification.md`). |
| Postman | Folders `Inventory` → `RM` → `Stock` and `Inventory` → `RM` → `Stock` → `Import`. |
| UIT | `docs/testing/inventory-stock-condition-fe-uit.md` |
