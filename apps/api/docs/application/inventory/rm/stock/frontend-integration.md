# RM Stock — Frontend Integration Contract

> **§C Gate:** Setiap endpoint di-implementasi FE hanya setelah semua baris §C terpenuhi.
>
> Ref global: [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)

---

## Shared Schema (Single Source — no FE mirror)

```ts
// packages/shared/src/inventory/rm/stock/stock.schema.ts — lihat README.md §3 untuk verbatim lengkap
import {
    QueryRMStockSchema, type QueryRMStockDTO,
    RequestAdjustRMStockSchema, type RequestAdjustRMStockDTO,
    ResponseRMStockSchema, type ResponseRMStockDTO,
    ResponseRMStockListSchema, type ResponseRMStockListDTO,
    ResponseRMStockSummarySchema, type ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustSchema, type ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";
```

---

## Endpoint Table

| #   | Method | Full Path                             | Perm                    | Body / Query                       | Status | Errors                     |
| --- | ------ | -------------------------------------- | ------------------------ | ------------------------------------ | ------ | --------------------------- |
| 1   | `GET`  | `/api/app/inventory/rm/stock`          | `inventory:rm:read`      | query: `QueryRMStockDTO`             | `200`  | `401`, `403`, `422`         |
| 2   | `GET`  | `/api/app/inventory/rm/stock/summary`  | `inventory:rm:read`      | —                                     | `200`  | `401`, `403`                |
| 3   | `POST` | `/api/app/inventory/rm/stock/adjust`   | `inventory:rm:write`     | json: `RequestAdjustRMStockDTO`      | `201`  | `401`, `403`, `422`, `400`, `404` |

> `422 VALIDATION_ERROR` (Zod fail) membawa `details[]` per-field — FE map via `handleApiFormError(error, form.setError)`. Lihat [`ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md).

---

## Service (Full Code)

```ts
// apps/web/src/features/inventory/rm/stock/stock.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockListDTO,
    ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";

const toParams = (q: QueryRMStockDTO): Record<string, string | number | boolean | undefined> => ({
    search: q.search,
    location_slug: q.location_slug,
    page: q.page,
    take: q.take,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
});

export const list = (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseRMStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

---

## queryOptions Factory

```ts
// apps/web/src/features/inventory/rm/stock/stock.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: () =>
        queryOptions({
            queryKey: ["inventory.rm.stock.summary"],
            queryFn: () => stockService.summary(),
            staleTime: 30_000,
        }),
};
```

---

## Hooks (Full Code — entity-prefixed per frontend-query-hooks SOP)

```ts
// apps/web/src/features/inventory/rm/stock/use.stock.ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const ROUTE_ID = "/(application)/inventory/rm/stock/";
const ROUTE_PATH = "/inventory/rm/stock/";

// READ — list
export function useRMStockList(params: QueryRMStockDTO) {
    return useQuery(stockQueries.list(params));
}

// READ — summary
export function useRMStockSummary() {
    return useQuery(stockQueries.summary());
}

// WRITE — adjust
export function useFormRMStockAdjust() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.stock"], type: "all" });

    return useMutation<ResponseRMStockAdjustDTO, ApiClientError, RequestAdjustRMStockDTO>({
        mutationKey: ["inventory.rm.stock", "adjust"],
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => {
            setNotif({ title: "Adjust Stok RM", message: "Stok berhasil diadjust" });
            invalidate();
        },
    });
}

// TABLE STATE — URL-based
export function useRMStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMStockDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryRMStockDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => patch({
            sortBy: key as QueryRMStockDTO["sortBy"],
            sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
            page: 1,
        }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryRMStockDTO>(
        () => ({ take: search.take ?? 25, page: search.page ?? 1, search: search.search ?? undefined, sortBy, sortOrder }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, resetFilters, queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_slug,
    };
}

// QUERY WRAPPER
export function useRMStockQuery(params: QueryRMStockDTO) {
    const q = useRMStockList(params);
    return { data: q.data?.items ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching, isError: q.isError, refetch: q.refetch };
}
```

---

## RBAC Wiring (FE — 3 gates, plan Task 9)

Identik pola FG (lihat [`../../fg/stock/frontend-integration.md`](../../fg/stock/frontend-integration.md) §RBAC-Wiring), substitusi kunci:

| Gate | Lokasi | Kunci |
|---|---|---|
| Route guard | `app/(application)/inventory/rm/stock/index.tsx` → `beforeLoad` + `requirePermission` | `inventory:rm:read` |
| Tombol Adjust | `columns.tsx` → `<Can perm={PERMISSIONS.inventory.rmWrite}>` | `inventory:rm:write` |
| Sidebar entry | `sidebar.config.ts` grup "Bahan Baku (RM)" → `{ title: "Stok RM", url: "/inventory/rm/stock", perm: PERMISSIONS.inventory.rmRead }` | `inventory:rm:read` |

Detail step: plan Task 9 Step 3/4/4b.

---

## CRUD Flow Diagram

### Adjust IN/OUT

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Klik "Adjust" pada row RM → isi mode/qty/reason
    FE->>BE: POST /inventory/rm/stock/adjust
    BE-->>FE: 201 { rm_name, location_code, qty, qty_before, movement_id }
    FE->>FE: invalidateQueries(["inventory.rm.stock"])
    FE-->>User: Toast "Stok berhasil diadjust" + table refetch
```

---

## BE Edge Cases

Identik dengan FG Stock (lihat [`../../fg/stock/frontend-integration.md`](../../fg/stock/frontend-integration.md) §BE-Edge-Cases), tambahan RM-spesifik:

| Case                                                        | Behavior BE                                                     | Yang FE handle                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| `location_slug` menunjuk ke Outlet (bukan Warehouse)              | `404 NOT_FOUND` "Lokasi tidak ditemukan" — RM tidak menerima Outlet, beda dari FG | Location picker FE untuk RM **hanya** menampilkan Warehouse `RAW_MATERIAL`, tidak ada Outlet |
| `barcode` null pada FG/RM row                                    | Response `barcode: null`                                            | Tabel tampilkan `-` atau nama sebagai fallback saat `barcode` kosong |
| Qty Decimal precision (mis. adjust `0.005`)                       | Disimpan `Decimal(18,2)` — presisi dibatasi 2 desimal di DB          | Form input qty pakai step `0.01`, tampilkan sesuai `Decimal(18,2)` |

---

## Import Wizard Contract

Identik pola FG (lihat [`../../fg/stock/frontend-integration.md`](../../fg/stock/frontend-integration.md) §"Import Wizard Contract"), substitusi `FG`→`RM`, `CODE`→`BARCODE`.

### Shared Schema (Single Source)

```ts
// packages/shared/src/inventory/rm/stock/import/import.schema.ts — lihat README.md §3 untuk verbatim lengkap
import type {
    ResponseRMStockImportDTO,
    ResponseRMStockImportPreviewDTO,
    ResponseEnqueueRMStockImportDTO,
    ResponseRMStockImportStatusDTO,
} from "@erp/shared/inventory/rm/stock/import/import.schema";
```

### Endpoint Table

| #   | Method | Full Path                                              | Perm                  | Body / Query                                | Status | Errors                     |
| --- | ------ | -------------------------------------------------------- | ------------------------ | ---------------------------------------------- | ------ | --------------------------- |
| 1   | `POST` | `/api/app/inventory/rm/stock/import/preview`              | `inventory:rm:write`     | multipart: `file` (CSV)                        | `201`  | `401`, `403`, `400`, `413`  |
| 2   | `GET`  | `/api/app/inventory/rm/stock/import/preview/:import_id`   | `inventory:rm:read`      | param: `import_id`                             | `200`  | `401`, `403`, `404`         |
| 3   | `POST` | `/api/app/inventory/rm/stock/import/execute`               | `inventory:rm:write`     | json: `{ import_id }`                          | `202`  | `401`, `403`, `422`, `400`, `409` |
| 4   | `GET`  | `/api/app/inventory/rm/stock/import/status/:import_id`    | `inventory:rm:read`      | param: `import_id`                             | `200`  | `401`, `403`, `404`         |

### Service (Full Code)

```ts
// apps/web/src/features/inventory/rm/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseRMStockImportDTO,
  ResponseRMStockImportPreviewDTO,
  ResponseEnqueueRMStockImportDTO,
  ResponseRMStockImportStatusDTO,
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
  importId: string,
): Promise<ResponseEnqueueRMStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: { import_id: importId },
  });

export const getStatus = (
  importId: string,
): Promise<ResponseRMStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
```

### queryOptions Factory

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

### Hooks (Full Code)

```ts
// apps/web/src/features/inventory/rm/stock/import/use.import.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { FetchError } from "@/lib/utils/error";
import { rmStockImportQueries } from "./import.queries";
import * as rmStockImportService from "./import.service";
import type {
  ResponseRMStockImportDTO,
  ResponseEnqueueRMStockImportDTO,
} from "@erp/shared/inventory/rm/stock/import/import.schema";

export function useRMStockImportActions() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const preview = useMutation<ResponseRMStockImportDTO, ApiClientError, File>({
    mutationKey: ["inventory.rm.stock.import", "preview"],
    mutationFn: (file) => rmStockImportService.preview(file),
    onSuccess: (r) =>
      setNotif({
        title: "Preview Import Stok",
        message: `${r.valid}/${r.total} baris valid`,
      }),
    onError: (err) => {
      if (err.status === 413) {
        setError({ message: "Gagal: File melebihi batas maksimum baris (5000 baris)." });
      } else {
        FetchError(err, setError);
      }
    },
  });

  const execute = useMutation<
    ResponseEnqueueRMStockImportDTO,
    ApiClientError,
    string
  >({
    mutationKey: ["inventory.rm.stock.import", "execute"],
    mutationFn: (importId) => rmStockImportService.execute(importId),
    onSuccess: () =>
      setNotif({
        title: "Import Stok",
        message: "Import diproses di latar belakang",
      }),
    onError: (err) => FetchError(err, setError),
  });

  return {
    preview,
    execute,
    invalidateRMStock: () =>
      qc.invalidateQueries({ queryKey: ["inventory.rm.stock"], type: "all" }),
  };
}

export function useRMStockImportPreview(importId: string) {
  return useQuery(rmStockImportQueries.preview(importId));
}

export function useRMStockImportStatus(importId: string) {
  const q = useQuery(rmStockImportQueries.status(importId));
  const done = q.data?.state === "completed";
  return {
    ...q,
    done,
    failed: q.data?.state === "failed",
    progress: q.data?.progress ?? 0,
    result: q.data?.result,
  };
}
```

### Import Wizard Flow Diagram

Identik FG — lihat [`../../fg/stock/frontend-integration.md`](../../fg/stock/frontend-integration.md) §"Import Wizard Flow Diagram", substitusi endpoint prefix `/inventory/rm/stock/import` dan header CSV `BARCODE`.

### BE Edge Cases (Import)

Identik FG (lihat [`../../fg/stock/frontend-integration.md`](../../fg/stock/frontend-integration.md) §"BE Edge Cases (Import)"), tambahan RM-spesifik:

| Case                                                        | Behavior BE                                                     | Yang FE handle                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| `LOCATION` menunjuk ke kode Outlet                                | Tidak match — Outlet tidak masuk `knownLocations` lookup untuk RM   | Baris ditandai invalid `"Lokasi '<x>' tidak ditemukan"` sama seperti lokasi asal-asalan, tanpa pesan khusus "outlet not allowed" |
| `barcode` di file tidak sama persis (case-sensitive)              | Exact match ke `RawMaterial.barcode` — tidak ada fuzzy/trim ekstra di luar Zod `.min(1).max(50)` | Dokumentasikan di UI: barcode harus persis sama dengan master data |

---

## §C Integration-Ready Gate

| #   | Gate                                                                     | Status                                                        |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Documented — request + response schema in `frontend-integration.md`        | ✅                                                                  |
| 2   | Single source — BE & FE import same `@erp/shared/inventory/rm/stock/stock.schema` (+ `import/import.schema`) | ✅ (no mirror to diff)                                              |
| 3   | Parse test passes — real BE response passes `ResponseRMStockListSchema.safeParse()` | ⬜ BE test TBD (Task 5 integration test)                            |
| 4   | Postman entry — `Inventory/RM/Stock/` folder (+ `Import/` sub-folder) di collection | ✅                                                                  |
| 5   | FE mock (opsional)                                                         | N/A — BE dan FE dibangun paralel begitu shared schema commit        |
