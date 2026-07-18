# FG Stock — Frontend Integration Contract

> **§C Gate:** Setiap endpoint di-implementasi FE hanya setelah semua baris §C terpenuhi.
>
> Ref global: [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)

---

## Shared Schema (Single Source — no FE mirror)

FE **import langsung** dari `@erp/shared` — tidak ada file schema lokal untuk di-diff, drift mustahil by construction.

```ts
// packages/shared/src/inventory/fg/stock/stock.schema.ts — lihat README.md §3 untuk verbatim lengkap
import {
    QueryFGStockSchema, type QueryFGStockDTO,
    RequestAdjustFGStockSchema, type RequestAdjustFGStockDTO,
    ResponseFGStockSchema, type ResponseFGStockDTO,
    ResponseFGStockListSchema, type ResponseFGStockListDTO,
    ResponseFGStockSummarySchema, type ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustSchema, type ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";
```

---

## Endpoint Table

| #   | Method | Full Path                             | Perm                    | Body / Query                       | Status | Errors                     |
| --- | ------ | -------------------------------------- | ------------------------ | ------------------------------------ | ------ | --------------------------- |
| 1   | `GET`  | `/api/app/inventory/fg/stock`          | `inventory:fg:read`      | query: `QueryFGStockDTO`             | `200`  | `401`, `403`, `422`         |
| 2   | `GET`  | `/api/app/inventory/fg/stock/summary`  | `inventory:fg:read`      | —                                     | `200`  | `401`, `403`                |
| 3   | `POST` | `/api/app/inventory/fg/stock/adjust`   | `inventory:fg:write`     | json: `RequestAdjustFGStockDTO`      | `201`  | `401`, `403`, `422`, `400`, `404` |

> `422 VALIDATION_ERROR` (Zod fail) membawa `details[]` per-field — FE map via `handleApiFormError(error, form.setError)`. Lihat [`ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md).

---

## Service (Full Code)

```ts
// apps/web/src/features/inventory/fg/stock/stock.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";

const toParams = (q: QueryFGStockDTO): Record<string, string | number | boolean | undefined> => ({
    search: q.search,
    location_id: q.location_id,
    page: q.page,
    take: q.take,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
});

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseFGStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
```

---

## queryOptions Factory

```ts
// apps/web/src/features/inventory/fg/stock/stock.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: () =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary"],
            queryFn: () => stockService.summary(),
            staleTime: 30_000,
        }),
};
```

---

## Hooks (Full Code — entity-prefixed per frontend-query-hooks SOP)

```ts
// apps/web/src/features/inventory/fg/stock/use.stock.ts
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
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const ROUTE_ID = "/(application)/inventory/fg/stock/";
const ROUTE_PATH = "/inventory/fg/stock/";

// READ — list
export function useFGStockList(params: QueryFGStockDTO) {
    return useQuery(stockQueries.list(params));
}

// READ — summary
export function useFGStockSummary() {
    return useQuery(stockQueries.summary());
}

// WRITE — adjust
export function useFormFGStockAdjust() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" });

    return useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>({
        mutationKey: ["inventory.fg.stock", "adjust"],
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => {
            setNotif({ title: "Adjust Stok FG", message: "Stok berhasil diadjust" });
            invalidate();
        },
    });
}

// TABLE STATE — URL-based
export function useFGStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryFGStockDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => patch({
            sortBy: key as QueryFGStockDTO["sortBy"],
            sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
            page: 1,
        }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({ take: search.take ?? 25, page: search.page ?? 1, search: search.search ?? undefined, sortBy, sortOrder }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, resetFilters, queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_id,
    };
}

// QUERY WRAPPER
export function useFGStockQuery(params: QueryFGStockDTO) {
    const q = useFGStockList(params);
    return { data: q.data?.items ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching, isError: q.isError, refetch: q.refetch };
}
```

---

## RBAC Wiring (FE — 3 gates, plan Task 8)

BE `requirePerm` tetap security boundary; gate FE murni UX (jangan tampilkan yang pasti 403). Pola mengikuti `apps/web/src/app/(application)/inventory/fg/index.tsx` + `apps/web/src/features/inventory/fg/components/index.tsx`:

| Gate | Lokasi | Kunci |
|---|---|---|
| Route guard | `app/(application)/inventory/fg/stock/index.tsx` → `beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead)` | `inventory:fg:read` |
| Tombol Adjust | `columns.tsx` → `<Can perm={PERMISSIONS.inventory.fgWrite}>` | `inventory:fg:write` |
| Sidebar entry | `sidebar.config.ts` grup "Produk Jadi (FG)" → `{ title: "Stok FG", url: "/inventory/fg/stock", perm: PERMISSIONS.inventory.fgRead }` | `inventory:fg:read` |

Import: `requirePermission` dari `@/features/auth/require-permission`, `Can` dari `@/components/auth/can`, `PERMISSIONS` dari `@/shared/permissions`. Detail step: plan Task 8 Step 1/5/5b.

---

## CRUD Flow Diagram

### Adjust IN/OUT

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE

    User->>FE: Klik "Adjust" pada row FG → isi mode/qty/reason
    FE->>BE: POST /inventory/fg/stock/adjust
    BE-->>FE: 201 { fg_id, fg_code, location_id, location_code, qty, qty_before, movement_id }
    FE->>FE: invalidateQueries(["inventory.fg.stock"])
    FE-->>User: Toast "Stok berhasil diadjust" + table refetch
```

---

## BE Edge Cases

| Case                                                        | Behavior BE                                                     | Yang FE handle                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| Adjust `OUT` melebihi qty tersedia                              | Diizinkan — `qty` hasil bisa negatif                                | Badge "oversold" di kolom lokasi + total (`qty < 0`)    |
| `location_id` filter di `GET /`                                 | Hanya FG yang punya `FGStock` row di lokasi tsb yang muncul (bukan sekadar narrow kolom lokasi) | `total` di response paginasi konsisten dengan jumlah item |
| `location_id` tidak ditemukan / tipe salah (WH bukan FINISH_GOODS, bukan Outlet valid) | `404 NOT_FOUND` "Lokasi tidak ditemukan"                             | Toast error, form tetap terbuka                        |
| `fg_id` soft-deleted / tidak ada                                 | `400 BAD_REQUEST` "FG tidak ditemukan / sudah dihapus"               | `handleApiFormError` map ke field `fg_id`               |
| 2 user adjust FG+lokasi sama secara bersamaan                    | Row-locked (`FOR UPDATE`) — kedua adjust sukses, qty akumulasi benar, TIDAK ada race/lost update | Tidak perlu penanganan khusus di FE — response tetap konsisten |
| Sort by "total" qty                                              | **Tidak didukung** — `sortBy` enum tidak punya `"total"`             | Kolom TOTAL di tabel ditampilkan tanpa `SortableHeader` (display-only) |
| First adjust pada `(fg_id, location_id)` baru (lazy seed)         | `qty_before = 0` otomatis, row `FGStock` dibuat saat itu juga        | Tidak ada state khusus — response sama seperti adjust biasa |

---

## §C Integration-Ready Gate

| #   | Gate                                                                     | Status                                                        |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Documented — request + response schema in `frontend-integration.md`        | ✅                                                                  |
| 2   | Single source — BE & FE import same `@erp/shared/inventory/fg/stock/stock.schema` | ✅ (no mirror to diff)                                              |
| 3   | Parse test passes — real BE response passes `ResponseFGStockListSchema.safeParse()` | ⬜ BE test TBD (Task 4 integration test)                            |
| 4   | Postman entry — `Inventory/FG/Stock/` folder di collection                 | ✅                                                                  |
| 5   | FE mock (opsional)                                                         | N/A — BE dan FE dibangun paralel begitu shared schema commit        |
