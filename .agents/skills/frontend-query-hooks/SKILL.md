---
name: frontend-query-hooks
description: Use when membuat atau mengubah queryOptions factory & TanStack Query hooks frontend ERP Flamboyan (TanStack Start) — `[feature].queries.ts` (single source queryKey+queryFn untuk loader + hook), route loader `ensureQueryData` prefetch, dan `use.[feature].ts` hooks 5-way split (READ `use[Module]` / WRITE `useForm` / ACTION `useAction` / TableState / QueryWrapper). Mutation error type `ApiClientError`; form error via `handleApiFormError` di komponen; cache invalidation `invalidateQueries`; debounced search via TanStack Router `useSearch`. Layer hooks data/server layer frontend-dev-flow.
---

# Frontend — queryOptions Factory & Query/Mutation Hooks (Data Layer)

Layer hooks: jembatan antara service (transport `apiFetch`) dan komponen. `queryOptions` factory jadi single source `queryKey`+`queryFn` yang dikonsumsi BOTH route loader (SSR prefetch) DAN hook — jangan pernah re-declare inline.

**Lokasi:**
- queryOptions: `apps/web/src/features/[feature]/[feature].queries.ts` (sub: `[feature].[sub].queries.ts`)
- hooks: `apps/web/src/features/[module]/use.[module].ts` (sub: `use.[module].[sub].ts`)

> Pola nyata: `apps/web/src/features/auth/auth.queries.ts` + `use.auth.ts`.

---

## Step 3 — queryOptions Factory

**Single source of truth untuk queryKey + queryFn.** Dikonsumsi BOTH route loader (SSR prefetch) dan READ hook — jangan re-declare queryKey/queryFn inline di hook.

```ts
import { queryOptions } from "@tanstack/react-query";
import * as [feature]Service from "./[feature].service";
import type { Query[Feature]DTO } from "@erp/shared/<path>/[feature].schema";

export const [feature]Queries = {
    list: (params: Query[Feature]DTO) =>
        queryOptions({
            queryKey: ["[feature]s", params],
            queryFn: () => [feature]Service.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["[feature]s", id],
            queryFn: () => [feature]Service.detail(id),
        }),
};
```

**Route loader prefetch** (TanStack Router file-based route, mis. `apps/web/src/app/(application)/[module]/[scope]/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { [feature]Queries } from "@/features/[feature]/[feature].queries";
import { Query[Feature]Schema } from "@erp/shared/<path>/[feature].schema";

export const Route = createFileRoute("/(application)/[module]/[scope]/")({
    validateSearch: (search) => Query[Feature]Schema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData([feature]Queries.list(deps.search)),
    component: [Feature]Page,
});
```

`ensureQueryData` di loader → data ke-prefetch di server (SSR), instant saat navigasi client; hydration via `@tanstack/react-router-ssr-query`. Hook pakai factory yang sama → cache hit, tanpa double fetch.

**Aturan:**

- queryKey & queryFn HANYA di sini. Loader & hook keduanya konsumsi factory ini.
- Sub-module pakai prefix dot di queryKey: `["product.stock", params]` / `["product.stock", id]`.
- Mutation tidak masuk factory (khusus read/queryOptions); mutation tetap di hook `useForm`/`useAction`.

---

## Step 4 — Query & Mutation Hooks

**Import wajib:**

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";       // URL state (TableState)
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";                          // ← bukan @/lib
import type { ApiClientError } from "@/lib/api";                       // error type mutation/query
import { notificationAtom } from "@/shared/store";                     // toast sukses (errorAtom utk global error)
import { [feature]Queries } from "./[feature].queries";                 // queryOptions factory (Step 3)
import * as [feature]Service from "./[feature].service";
import type { Request[Feature]DTO, Response[Feature]DTO, Query[Feature]DTO } from "@erp/shared/<path>/[feature].schema";
import { STATUS } from "@erp/shared";
```

> **Form validation error (400) ditangani di KOMPONEN** via `handleApiFormError(error, form.setError)` (`@/lib/utils/error`), bukan di hook. Hook cukup set error type `ApiClientError`. (`FetchError`/`ResponseError` = bentuk axios legacy — jangan dipakai untuk kode `apiFetch` baru.)

**Responsibility split per hook (WAJIB pisah):**

| Hook                       | Tanggung jawab                                            | Dipakai di                            |
| -------------------------- | --------------------------------------------------------- | ------------------------------------- |
| `use[Module]`              | LIST + DETAIL (gabung, dipisah via `skipToken` — **bukan** `enabled`, lihat gotcha di bawah) | List page + Detail page |
| `useForm[Module]`          | Mutation create/update                                    | Form component (dialog/page)          |
| `useAction[Module]`        | Mutation action: status change, bulk, custom verb         | Bulk bar, action button per row       |
| `use[Module]TableState`    | Search debounced, sort, filter, pagination via URL params | List component                        |
| `use[Module]Query`         | Wrapper konsumsi `use[Module]` + flatten `data/meta`      | List component (data binding)         |

Sub-module ikuti pola sama dengan prefix nama: `useProductStock`, `useFormProductStock`, dst.

**READ hook:** konsumsi `[feature]Queries` factory — JANGAN re-declare queryKey/queryFn inline. Gate list/detail via `skipToken` di `queryFn`, **bukan** `enabled: !!x` — lihat gotcha di bawah untuk alasan.

```ts
export function use[Feature](params?: Query[Feature]DTO, id?: number) {
    const list = useQuery({
        queryKey: [feature]Queries.list(params as Query[Feature]DTO).queryKey,
        queryFn: params && !id ? [feature]Queries.list(params as Query[Feature]DTO).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: [feature]Queries.detail(Number(id)).queryKey,
        queryFn: id && !params ? [feature]Queries.detail(Number(id)).queryFn : skipToken,
    });
    return { [feature]s: list.data, [feature]: detail.data,
        isLoading: list.isLoading || detail.isLoading, isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => { await Promise.all([list.refetch(), detail.refetch()]); } };
}
```

> **Gotcha — `enabled: false` tidak melindungi `.refetch()` manual.** TanStack Query v5: `enabled` hanya mencegah fetch OTOMATIS (mount/focus/interval) — panggilan `.refetch()` manual SELALU jalan, walau `enabled: false`. Kalau `use[Feature]` gabungan mengekspos `refetch: () => Promise.all([list.refetch(), detail.refetch()])` dan komponen memakai `enabled` (bukan `skipToken`) untuk gating, tombol "Refresh" di halaman list akan diam-diam juga memanggil `detail.refetch()` dengan `id`/`slug` kosong (mis. `detail(slug ?? "")` → `slug=""`) → request liar `GET /[feature]/` (trailing slash) yang 404 di server, dobel setiap klik refresh. `skipToken` sebagai `queryFn` (bukan `enabled` sebagai opsi terpisah) benar-benar mencegah eksekusi query bahkan lewat `.refetch()` manual — itu satu-satunya guard yang aman untuk hook gabungan list+detail yang mengekspos combined `refetch`. Insiden nyata: `apps/web/src/features/inventory/rm/use.rm.ts` (dan 5 modul mirror lain: `fg`, `suppliers`, `suppliers/fragrance`, `outlet`, `warehouse`) memakai `enabled` dan memproduksi 404 liar persis pola ini; `master/unit/use.unit.ts` sudah pakai `skipToken` dengan benar — jadikan itu referensi, bukan pola `enabled` di atas.

**WRITE hook (create — update sama):** error type `ApiClientError`. onSuccess → toast (`notificationAtom`) + invalidate. Form-field error dipetakan di komponen (`handleApiFormError`).

```ts
export function useForm[Feature]() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<Response[Feature]DTO, ApiClientError, Request[Feature]DTO>({
        mutationKey: ["[feature]", "create"],
        mutationFn: (body) => [feature]Service.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah [Feature]", message: "Berhasil menambahkan data baru" });
            qc.invalidateQueries({ queryKey: ["[feature]s"], type: "all" });
        },
    });
    // update: useMutation<ResponseDTO, ApiClientError, { id: string; body: Partial<Omit<RequestDTO, "status">> }>
    //   mutationFn: ({ id, body }) => service.update(id, body)
    // Derivative DTO INLINE — no named export, no import of RequestUpdateXDTO from schema/service
    return { create, update };
}
```

**ACTION hook:** verb non-CRUD (status, bulk, restore, dll).

```ts
export function useAction[Feature]() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["[feature]s"], type: "all" });

    const changeStatus = useMutation<void, ApiClientError, { id: number; status: (typeof STATUS)[number] }>({
        mutationFn: ({ id, status }) => [feature]Service.changeStatus(id, status),
        onSuccess: () => { setNotif({ title: "Ubah Status", message: "Status berhasil diubah" }); invalidate(); },
    });
    const bulkStatus = useMutation<void, ApiClientError, { ids: number[]; status: (typeof STATUS)[number] }>({
        mutationFn: ({ ids, status }) => [feature]Service.bulkStatus(ids, status),
        onSuccess: () => { setNotif({ title: "Bulk Update", message: "Status massal berhasil diubah" }); invalidate(); },
    });
    return { changeStatus, bulkStatus };
}
```

**TABLE STATE hook:** URL filter via TanStack Router `useSearch` + `navigate({ search })` (type-safe via `validateSearch` di route, Step 3). Bukan `URLSearchParams` manual. `search` sudah typed `Query[Feature]DTO` → tanpa cast `any`.

```ts
import { useSearch, useNavigate } from "@tanstack/react-router";

export function use[Feature]TableState() {
    const navigate = useNavigate({ from: "/(application)/[module]/[scope]/" });
    const search = useSearch({ from: "/(application)/[module]/[scope]/" }) as Query[Feature]DTO;
    const patch = useCallback(
        (next: Partial<Query[Feature]DTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "created_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: string) => {
        patch({ sortBy: key as Query[Feature]DTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const status = search.status;
    const isTrashMode = status === "DELETE";
    const toggleTrashMode = () => patch({ status: isTrashMode ? undefined : "DELETE", page: 1 });
    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, status: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };

    const queryParams = useMemo<Query[Feature]DTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined, sortBy, sortOrder, status,
    }), [search, sortBy, sortOrder, status]);

    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, isTrashMode, toggleTrashMode,
        resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

export function use[Feature]Query(params: Query[Feature]DTO) {
    const q = use[Feature](params);
    return { data: q.[feature]s?.data ?? [], meta: q.[feature]s, ...q };
}
```

**Aturan hooks:**

- READ hook WAJIB konsumsi `[feature]Queries` factory — JANGAN re-declare queryKey/queryFn inline.
- `useDebounce` dari `@/shared/hooks`. URL state via TanStack Router `useSearch`/`navigate`, bukan `URLSearchParams`/`useQueryParams`.
- Mutation/query **error type = `ApiClientError`** (`@/lib/api`). Form-field error → `handleApiFormError(error, form.setError)` **di komponen**, bukan di hook.
- Sukses → `notificationAtom`; error global (toast) → `errorAtom` (`@/shared/store`) bila perlu.
- `invalidateQueries({ queryKey: ["[feature]s"], type: "all" })` setelah mutasi sukses.
- Pisah strict: READ / WRITE / ACTION / TableState / Query-wrapper.
- Hook gabungan LIST+DETAIL yang mengekspos combined `refetch()`: gate via `skipToken` di `queryFn`, **bukan** `enabled: !!x` — `enabled` tidak mencegah `.refetch()` manual (lihat gotcha Step 4).

---

## Cross-References

- `frontend-dev-flow` — orchestrator + Step 5 Route Entry (loader detail).
- `frontend-schema-dto` — `Query[Feature]DTO` di queryKey/params & `validateSearch`.
- `frontend-service` — `queryFn` memanggil service (`apiFetch`); `ApiClientError` + `handleApiFormError` ada di sana.
- `frontend-ui-design` — komponen konsumsi hook (list binding, form submit + `handleApiFormError`, bulk bar).
- `frontend-testing` — test hooks (RTL + Vitest).
