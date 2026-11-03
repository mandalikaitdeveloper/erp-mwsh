# FG Stock — Frontend Integration Contract

Backend scope: [`README.md`](./README.md). Condition rules: [`../../stock-condition/README.md`](../../stock-condition/README.md).

The FG reject documents have their own contract: [`reject/frontend-integration.md`](./reject/frontend-integration.md).

## Shared schema (single source, no FE mirror)

| Import | Use |
| --- | --- |
| `@erp/shared/inventory/fg/stock/stock.schema` | `QueryFGStockDTO`, `QueryFGStockSummaryDTO`, `RequestAdjustFGStockDTO`, `ResponseFGStockListDTO`, `ResponseFGStockSummaryListDTO`, `ResponseFGStockAdjustDTO` |
| `@erp/shared/inventory/fg/stock/import/import.schema` | `ResponseFGStockImportDTO`, `ResponseFGStockImportPreviewDTO`, `RequestExecuteFGStockImportDTO`, `ResponseEnqueueFGStockImportDTO`, `ResponseFGStockImportStatusDTO` |
| `@erp/shared/enums` | `FGStockConditionDTO` (`GOOD`, `REJECT`) |

Each item, each `locations[]` entry, and each `months[]` entry has `good_qty`, `reject_qty`, `physical_qty`, and `available_qty`.
`total`, `locations[].qty`, and `months[].total_qty` are the physical total (`GOOD + REJECT`).

## Endpoint table

| Method | Path | Permission | Status | Service function |
| --- | --- | --- | --- | --- |
| `GET` | `/inventory/fg/stock` | `inventory:fg-stock:read` | 200, 401, 403, 422 | `list(params)` |
| `GET` | `/inventory/fg/stock/summary` | `inventory:fg-stock:read` | 200, 401, 403, 422 | `summary(params)` |
| `POST` | `/inventory/fg/stock/adjust` | `inventory:fg-stock:write` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `adjust(body)` |
| `POST` | `/inventory/fg/stock/import/preview` | `inventory:fg-stock:write` | 201, 400, 401, 403, 413 | `preview(file)` |
| `GET` | `/inventory/fg/stock/import/preview/:import_id` | `inventory:fg-stock:read` | 200, 401, 403, 404, 422 | `getPreview(importId)` |
| `POST` | `/inventory/fg/stock/import/execute` | `inventory:fg-stock:write` | 202, 400, 401, 403, 409, 422 | `execute(body)` |
| `GET` | `/inventory/fg/stock/import/status/:import_id` | `inventory:fg-stock:read` | 200, 401, 403, 404, 422 | `getStatus(importId)` |

## Service (`stock.service.ts`)

```ts
// apps/web/src/features/inventory/fg/stock/stock.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    QueryFGStockSummaryDTO,
    ResponseFGStockSummaryListDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";

const toParams = (q: QueryFGStockDTO): Record<string, string> => {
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

const toSummaryParams = (q: QueryFGStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "code") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (params: QueryFGStockSummaryDTO): Promise<ResponseFGStockSummaryListDTO> =>
    apiFetch(`${BASE}/summary`, { searchParams: toSummaryParams(params) });

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

- `toSummaryParams` does not send `period_month` or `period_month_to`. The API ignores them on the summary.
- The service does not parse the response with Zod.

## queryOptions factory (`stock.queries.ts`)

```ts
// apps/web/src/features/inventory/fg/stock/stock.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO, QueryFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryFGStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
```

## Hooks (`use.stock.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useFGStockList(params)` | READ | `useQuery(stockQueries.list(params))` |
| `useFGStockSummary(params)` | READ | `useQuery(stockQueries.summary(params))` |
| `useFormFGStockAdjust(open?)` | WRITE | `useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>`, mutation key `["inventory.fg.stock", "adjust"]`. Returns the mutation, `idempotencyKey`, and `resetIdempotencyKey`. |
| `useFGStockTableState()` | TableState | URL search state of `/inventory/fg/stock/`: search (debounce 500 ms), sort, page, `location_slug`, `period_month`, `stock_condition`. |
| `useFGStockSummaryTableState()` | TableState | URL search state of `/inventory/fg/stock/summary/`. |
| `useFGStockQuery(params)` | QueryWrapper | `{ data: items, meta, isLoading, isFetching, isError, refetch }` |
| `useFGStockSummaryQuery(params)` | QueryWrapper | Same shape for the summary. |
| `useFGStockLocationOptions()` | Options | `FINISH_GOODS` warehouses (`warehouseQueries.fgOptions()`) and outlets (`outletQueries.list({ take: 100 })`). Warehouse value is the slug; outlet value is the `code`. |

Adjust idempotency key:

1. The hook makes a new UUID when the dialog opens (`open` changes to `true`).
2. A retry with the same payload sends the same key. The API then returns 200 with `replayed: true`.
3. If the payload changes, the hook makes a new key before it sends the request.
4. After a success, the hook makes a new key for the next adjust.

Cache invalidation after a successful adjust: `invalidateAllFGStockCaches` (in `reject/use.reject.ts`) invalidates `inventory.fg.stock.reject`, `inventory.fg.stock`, `inventory.fg.stock.summary`, `["inventory", "fg", "stock", "summary"]`, `inventory-fg-stock`, the outlet stock root, and the forecast roots. The hook also calls `invalidateRecipeBom`.

## RBAC wiring (FE)

| Gate | Location | Key |
| --- | --- | --- |
| Route guard (list, summary) | `app/(application)/inventory/fg/stock/index.tsx`, `.../summary/index.tsx` | `inventory:fg-stock:read` |
| Route guard (import) | `app/(application)/inventory/fg/stock/import/index.tsx` | `inventory:fg-stock:write` |
| Adjust action | `components/table/columns.tsx` → `<Can perm={PERMISSIONS.inventory.fgStockWrite}>` | `inventory:fg-stock:write` |
| Reject action | `components/table/columns.tsx` → `<Can perm={PERMISSIONS.inventory.fgStockReject}>` | `inventory:fg-stock:reject` |
| Reject history | `components/index.tsx` → `<Can allOf={[fgStockRead, fgStockReject]}>` | `inventory:fg-stock:read` + `inventory:fg-stock:reject` |
| Sidebar | `components/layout/sidebar.config.ts` | read entries `inventory:fg-stock:read`, import entry `inventory:fg-stock:write` |

The API `requirePerm` is the security boundary. The FE gates are UX only.

## Adjust flow

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Open the adjust dialog, select month, mode, qty, reason
    FE->>BE: POST /inventory/fg/stock/adjust (idempotency_key)
    alt first request
        BE-->>FE: 201 { fg_code, location_code, period_month, qty, qty_before, movement_id, replayed: false }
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
| Outlet location | The adjust accepts an outlet `code` as `location_slug`. An outlet has no `stock_role`. | The location select shows warehouses as `[WH]` and outlets as `[Outlet]`. |

## Import wizard contract

### Service (`import/import.service.ts`)

```ts
// apps/web/src/features/inventory/fg/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseFGStockImportDTO,
  ResponseFGStockImportPreviewDTO,
  ResponseEnqueueFGStockImportDTO,
  ResponseFGStockImportStatusDTO,
  RequestExecuteFGStockImportDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

const BASE = "/inventory/fg/stock/import";

export const preview = (file: File): Promise<ResponseFGStockImportDTO> => {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (
  importId: string,
): Promise<ResponseFGStockImportPreviewDTO> =>
  apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
  body: RequestExecuteFGStockImportDTO,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: body,
  });

export const getStatus = (
  importId: string,
): Promise<ResponseFGStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
```

### queryOptions factory (`import/import.queries.ts`)

```ts
// apps/web/src/features/inventory/fg/stock/import/import.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as fgStockImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const fgStockImportQueries = {
  preview: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "preview", importId],
      queryFn: () => fgStockImportService.getPreview(importId),
      enabled: !!importId,
    }),
  status: (importId: string) =>
    queryOptions({
      queryKey: ["inventory.fg.stock.import", "status", importId],
      queryFn: () => fgStockImportService.getStatus(importId),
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
| `useFGStockImportActions()` | ACTION | `preview` (mutation key `["inventory.fg.stock.import", "preview"]`) and `execute` (`["inventory.fg.stock.import", "execute"]`). A 413 on preview shows `Gagal: File melebihi batas maksimum baris (5000 baris).` Returns `invalidateFGStock()`. |
| `useFGStockImportPreview(importId)` | READ | `useQuery(fgStockImportQueries.preview(importId))` |
| `useFGStockImportStatus(importId)` | READ | Status query plus `done`, `failed`, `progress`, and `result`. |

`invalidateFGStock()` invalidates `inventory.fg.stock` and calls `invalidateRecipeBom`.

### Import flow

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Optional: "Unduh Template" on the upload step
    FE->>BE: GET /inventory/fg/stock/import/template
    BE-->>FE: 200 text/csv (saved as template-import-stok-fg.csv)
    User->>FE: Upload CSV (CODE, then one column per FG warehouse code or outlet code)
    FE->>BE: POST /inventory/fg/stock/import/preview (multipart file)
    BE-->>FE: 201 { import_id, total, valid, invalid, rows, createdAt }
    User->>FE: Select the target month, then execute
    FE->>BE: POST /inventory/fg/stock/import/execute { import_id, period_month }
    BE-->>FE: 202 { import_id, jobId, state: "queued" }
    loop every 700 ms until completed or failed
        FE->>BE: GET /inventory/fg/stock/import/status/:import_id
        BE-->>FE: 200 { state, progress, result? }
    end
    FE->>FE: invalidateFGStock()
```

### BE edge cases (import)

| Case | API behavior |
| --- | --- |
| A long-format file (`LOCATION`, `CONDITION`, `QTY` columns) | 400: the location headers are not known codes. |
| Every cell | Sets the `GOOD` balance only. Other conditions do not change. |
| Cell empty | The cell is skipped. It is not in `rows`. |
| Cell `0` | Sets the `GOOD` balance of the target month to 0. |
| Column for a `QC_INCOMING` warehouse | Its cells are invalid in the preview. |
| Same `CODE` in two rows | The cells of both rows are invalid. |
| Later months | `execute` changes the target month only. Later month rows keep their values. |
| Preview older than 300 s | `GET .../preview/:import_id` returns 404 and `execute` returns 400. Upload the file again. |
| Second execute for the same `import_id` | 409 `Proses import sedang berjalan` while the lock exists. |
| Result | `result` has `import_id`, `period_month`, `total`, `applied`, `unchanged`, `skipped`, and `warnings`. |

## §C integration-ready gate

| Item | Status |
| --- | --- |
| Documented | This file and [`README.md`](./README.md). |
| Single source | The FE imports `@erp/shared/inventory/fg/stock/**` directly. |
| Parse test | S09 live check: the list, summary, adjust, and import preview responses pass the shared schemas (`docs/superpowers/reviews/2026-10-16-stock-condition-verification.md`). |
| Postman | Folders `Inventory` → `FG` → `Stock` and `Inventory` → `FG` → `Stock` → `Import`. |
| UIT | `docs/testing/inventory-stock-condition-fe-uit.md` |
