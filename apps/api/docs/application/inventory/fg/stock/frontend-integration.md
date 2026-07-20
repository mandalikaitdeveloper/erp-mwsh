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
    location_slug: q.location_slug,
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
        hasActiveFilters: !!searchInput || !!search.location_slug,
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
    BE-->>FE: 201 { fg_code, location_code, qty, qty_before, movement_id }
    FE->>FE: invalidateQueries(["inventory.fg.stock"])
    FE-->>User: Toast "Stok berhasil diadjust" + table refetch
```

---

## BE Edge Cases

| Case                                                        | Behavior BE                                                     | Yang FE handle                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| Adjust `OUT` melebihi qty tersedia                              | Diizinkan — `qty` hasil bisa negatif                                | Badge "oversold" di kolom lokasi + total (`qty < 0`)    |
| `location_slug` filter di `GET /`                               | Hanya FG yang punya `FGStock` row di lokasi tsb yang muncul (bukan sekadar narrow kolom lokasi) | `total` di response paginasi konsisten dengan jumlah item |
| `location_slug` tidak ditemukan / tipe salah (WH bukan FINISH_GOODS, bukan Outlet valid) | `404 NOT_FOUND` "Lokasi tidak ditemukan"                             | Toast error, form tetap terbuka                        |
| `fg_slug` soft-deleted / tidak ada                               | `400 BAD_REQUEST` "FG tidak ditemukan / sudah dihapus"               | `handleApiFormError` map ke field `fg_slug`             |
| 2 user adjust FG+lokasi sama secara bersamaan                    | Row-locked (`FOR UPDATE`) — kedua adjust sukses, qty akumulasi benar, TIDAK ada race/lost update | Tidak perlu penanganan khusus di FE — response tetap konsisten |
| Sort by "total" qty                                              | **Tidak didukung** — `sortBy` enum tidak punya `"total"`             | Kolom TOTAL di tabel ditampilkan tanpa `SortableHeader` (display-only) |
| First adjust pada `(fg_id, location_id)` baru (lazy seed)         | `qty_before = 0` otomatis, row `FGStock` dibuat saat itu juga        | Tidak ada state khusus — response sama seperti adjust biasa |

---

## Import Wizard Contract

> Kolom identitas: `CODE`. Qty = SET/replace (bukan delta). Multi-lokasi per file (kolom `LOCATION`). Reason di-hardcode server-side, tidak ada input FE untuknya.

### Shared Schema (Single Source)

```ts
// packages/shared/src/inventory/fg/stock/import/import.schema.ts — lihat README.md §3 untuk verbatim lengkap
import type {
    ResponseFGStockImportDTO,
    ResponseFGStockImportPreviewDTO,
    ResponseEnqueueFGStockImportDTO,
    ResponseFGStockImportStatusDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";
```

### Endpoint Table

| #   | Method | Full Path                                              | Perm                  | Body / Query                                | Status | Errors                     |
| --- | ------ | -------------------------------------------------------- | ------------------------ | ---------------------------------------------- | ------ | --------------------------- |
| 1   | `POST` | `/api/app/inventory/fg/stock/import/preview`              | `inventory:fg:write`     | multipart: `file` (CSV)                        | `201`  | `401`, `403`, `400`, `413`  |
| 2   | `GET`  | `/api/app/inventory/fg/stock/import/preview/:import_id`   | `inventory:fg:read`      | param: `import_id`                             | `200`  | `401`, `403`, `404`         |
| 3   | `POST` | `/api/app/inventory/fg/stock/import/execute`               | `inventory:fg:write`     | json: `{ import_id }`                          | `202`  | `401`, `403`, `422`, `400`, `409` |
| 4   | `GET`  | `/api/app/inventory/fg/stock/import/status/:import_id`    | `inventory:fg:read`      | param: `import_id`                             | `200`  | `401`, `403`, `404`         |

### Service (Full Code)

```ts
// apps/web/src/features/inventory/fg/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseFGStockImportDTO,
  ResponseFGStockImportPreviewDTO,
  ResponseEnqueueFGStockImportDTO,
  ResponseFGStockImportStatusDTO,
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
  importId: string,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: { import_id: importId },
  });

export const getStatus = (
  importId: string,
): Promise<ResponseFGStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
```

### queryOptions Factory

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

### Hooks (Full Code)

```ts
// apps/web/src/features/inventory/fg/stock/import/use.import.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { FetchError } from "@/lib/utils/error";
import { fgStockImportQueries } from "./import.queries";
import * as fgStockImportService from "./import.service";
import type {
  ResponseFGStockImportDTO,
  ResponseEnqueueFGStockImportDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

export function useFGStockImportActions() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const preview = useMutation<ResponseFGStockImportDTO, ApiClientError, File>({
    mutationKey: ["inventory.fg.stock.import", "preview"],
    mutationFn: (file) => fgStockImportService.preview(file),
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
    ResponseEnqueueFGStockImportDTO,
    ApiClientError,
    string
  >({
    mutationKey: ["inventory.fg.stock.import", "execute"],
    mutationFn: (importId) => fgStockImportService.execute(importId),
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
    invalidateFGStock: () =>
      qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" }),
  };
}

export function useFGStockImportPreview(importId: string) {
  return useQuery(fgStockImportQueries.preview(importId));
}

export function useFGStockImportStatus(importId: string) {
  const q = useQuery(fgStockImportQueries.status(importId));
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

> Bundling `preview`+`execute` dalam satu `useFGStockImportActions` (bukan split `useForm`/`useAction` per `frontend-query-hooks` 5-way) mengikuti precedent master `fg/import` — wizard flow bukan CRUD list resource, lihat `frontend-query-hooks` untuk kapan split ketat berlaku.

### Import Wizard Flow Diagram

```mermaid
sequenceDiagram
    actor User
    participant FE as FGStockImportWizard
    participant BE

    User->>FE: Upload CSV (CODE, LOCATION, QTY)
    FE->>BE: POST /import/preview (multipart)
    BE-->>FE: 201 { import_id, total, valid, invalid }
    FE->>BE: GET /import/preview/:import_id
    BE-->>FE: 200 { rows: [{code, location, qty, errors}] }
    FE-->>User: Tabel preview (badge valid/invalid per baris)

    User->>FE: Klik "Execute Import"
    FE->>BE: POST /import/execute { import_id }
    BE-->>FE: 202 { jobId, state: "queued" }
    loop poll tiap 700ms sampai state terminal
        FE->>BE: GET /import/status/:import_id
        BE-->>FE: 200 { state, progress, result? }
    end
    FE->>FE: invalidateQueries(["inventory.fg.stock"])
    FE-->>User: Ringkasan hasil (applied/unchanged/skipped/warnings)
```

### BE Edge Cases (Import)

| Case                                                        | Behavior BE                                                     | Yang FE handle                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| File > `MAX_ROWS` (5000 baris)                                  | `413 PayloadTooLargeError`                                          | `use.import.ts` branch khusus `err.status === 413` — pesan "File melebihi batas maksimum baris" |
| Baris CSV tidak match Zod / master data (CODE/LOCATION tidak ada) | **Tidak menghentikan proses** — masuk `rows[].errors[]`, baris lain tetap diproses | Tabel preview tandai baris merah + tampilkan pesan error per baris (tidak block submit bila masih ada baris valid) |
| Klik "Execute" dobel / lock sedang jalan                        | `409 ConflictError` "Proses import sedang berjalan"                  | Tombol Execute `disabled={execute.isPending}` — mencegah double-submit dari sisi UI, BE tetap jadi source of truth |
| Job worker delay > cache TTL (300s default)                     | Worker `extendTTL` ke 1800s **sebelum** `get()` — race sudah ditutup di kode saat ini | Tidak perlu penanganan khusus — status akan tetap `active`/`completed` normal |
| Baris valid di preview tapi race `P2002` saat eksekusi (lazy-seed duplikat lokasi) | Tidak gagal — masuk `result.skipped` + `result.warnings[]`, job tetap `completed` | Result screen tampilkan card "Skipped" (amber) + daftar warning teks |
| Master data (FG/lokasi) berubah antara preview dan execute      | Worker re-resolve CODE/LOCATION→id fresh (tidak percaya cached id)   | Tidak ada state khusus — hasil akhir konsisten dengan data terbaru |
| Non-CSV file (`.xlsx` dll)                                       | Tidak ditolak BE secara eksplisit (parser CSV akan gagal parse) — FE **wajib** validasi ekstensi sebelum upload | `onUpload` cek `.name.toLowerCase().endsWith(".csv")` sebelum call `preview.mutateAsync` |

---

## §C Integration-Ready Gate

| #   | Gate                                                                     | Status                                                        |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Documented — request + response schema in `frontend-integration.md`        | ✅                                                                  |
| 2   | Single source — BE & FE import same `@erp/shared/inventory/fg/stock/stock.schema` (+ `import/import.schema`) | ✅ (no mirror to diff)                                              |
| 3   | Parse test passes — real BE response passes `ResponseFGStockListSchema.safeParse()` | ⬜ BE test TBD (Task 4 integration test)                            |
| 4   | Postman entry — `Inventory/FG/Stock/` folder (+ `Import/` sub-folder) di collection | ✅                                                                  |
| 5   | FE mock (opsional)                                                         | N/A — BE dan FE dibangun paralel begitu shared schema commit        |
