# Count · FG — Frontend Integration (BE → FE Contract)

> **Status FE**: 🚧 TBD — FE module belum dibangun di `app/src/features/inventory/transaction/count/fg/`. Dokumen ini adalah **kontrak BE → FE** yang harus di-mirror persis saat FE diimplementasikan.
>
> ⚠️ **Revamp 2026-06-09:** Workflow diubah — reopen DIHAPUS, reject jadi loop via `return-for-recount`, PIC ditunjuk per-session (bukan role). Spec definitif: [`../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md`](../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md).
>
> **BE source of truth**: `api/src/modules/application/inventory/transaction/count/fg/`
> **BE base path**: `/api/app/inventory/transaction/count/fg`
> **Integration-ready gate (§C)**: lihat akhir dokumen.

---

## 1. Schema mirror

### 1.1 Status enums (mirror Prisma)

**BE** (`fg-count.schema.ts`):

```ts
import { FGCountItemStatus, FGCountStatus } from "<generated>/prisma/enums.js";

export const FGCountStatusSchema = z.enum(FGCountStatus);
// "DRAFT" | "COUNTING" | "REVIEW" | "APPROVED" | "CANCELLED"

export const FGCountItemStatusSchema = z.enum(FGCountItemStatus);
// "PENDING" | "COUNTED" | "APPROVED" | "REJECTED"
```

**FE mirror** (planned di `app/src/features/inventory/transaction/count/fg/fg-count.schema.ts`):

```ts
import { z } from "zod";

export const FG_COUNT_STATUS = [
    "DRAFT",
    "COUNTING",
    "REVIEW",
    "APPROVED",
    "CANCELLED",
] as const;
export const FGCountStatusSchema = z.enum(FG_COUNT_STATUS);
export type FGCountStatusDTO = z.infer<typeof FGCountStatusSchema>;

export const FG_COUNT_ITEM_STATUS = [
    "PENDING",
    "COUNTED",
    "APPROVED",
    "REJECTED",
] as const;
export const FGCountItemStatusSchema = z.enum(FG_COUNT_ITEM_STATUS);
export type FGCountItemStatusDTO = z.infer<typeof FGCountItemStatusSchema>;
```

### 1.2 Request schemas

**BE → FE (mirror 1:1)**:

```ts
export const RequestFGCountSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    notes: z.string().max(1000).optional(),
    scheduled_for: z.coerce.date().optional(),
    pic_account_id: z.string().guid("PIC wajib dipilih"),
});
export type RequestFGCountDTO = z.input<typeof RequestFGCountSchema>;

export const RequestSetItemQtySchema = z.object({
    qty_physical: z.number().int().nonnegative("Qty fisik harus >= 0"),
});
export type RequestSetItemQtyDTO = z.input<typeof RequestSetItemQtySchema>;

export const RequestAddItemRowSchema = z.object({
    fg_id: z.number().int().positive("FG wajib diisi"),
});
export type RequestAddItemRowDTO = z.input<typeof RequestAddItemRowSchema>;

export const RequestRejectItemSchema = z.object({
    note: z.string().min(1, "Alasan reject wajib diisi").max(255),
});
export type RequestRejectItemDTO = z.input<typeof RequestRejectItemSchema>;

export const RequestReasonSchema = z.object({
    reason: z.string().min(1, "Alasan wajib diisi").max(255),
});
export type RequestReasonDTO = z.input<typeof RequestReasonSchema>;
```

### 1.3 Query schema (list)

```ts
export const FG_COUNT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "doc_number",
    "scheduled_for",
] as const;

export const QueryFGCountSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: FGCountStatusSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    pic_account_id: z.string().guid().optional(),
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")
        .optional(),
    sortBy: z.enum(FG_COUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGCountDTO = z.infer<typeof QueryFGCountSchema>;
```

### 1.4 Response schemas

```ts
export const InlineFGSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    unit: z.object({ id: z.number(), name: z.string() }).nullable(),
});

export const ResponseFGCountItemSchema = z.object({
    id: z.number(),
    fg: InlineFGSchema,
    qty_system: z.number(),
    qty_physical: z.number().nullable(),
    variance: z.number().nullable(),
    status: FGCountItemStatusSchema,
    note: z.string().nullable(),
    counted_by: z.string().nullable(),
    counted_at: z.coerce.date().nullable(),
    approved_by: z.string().nullable(),
    approved_at: z.coerce.date().nullable(),
    movement_id: z.number().nullable(),
});
export type ResponseFGCountItemDTO = z.infer<typeof ResponseFGCountItemSchema>;

export const InlinePICAccountSchema = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(), // BE concat: first_name + last_name fallback ke email
});

export const ResponseFGCountListItemSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    location: z.object({ id: z.number(), code: z.string(), name: z.string() }),
    status: FGCountStatusSchema,
    items_count: z.number(),
    counted_count: z.number(),
    variance_total: z.number(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
    scheduled_for: z.coerce.date().nullable(),
    pic_account: InlinePICAccountSchema.nullable(),
    revision_count: z.number(),
    accuracy_qty: z.number().nullable(),
    accuracy_item: z.number().nullable(),
});
export type ResponseFGCountListItemDTO = z.infer<
    typeof ResponseFGCountListItemSchema
>;

export const ResponseFGCountSchema = ResponseFGCountListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseFGCountItemSchema),
    counting_started_at: z.coerce.date().nullable(),
    counting_started_by: z.string().nullable(),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    // reopened_at, reopened_by — DROPPED 2026-06-09
    approved_by: z.string().nullable(),
    created_by: z.string(),
    updated_at: z.coerce.date(),
});
export type ResponseFGCountDTO = z.infer<typeof ResponseFGCountSchema>;
```

**Catatan derived fields di response list**:

- `items_count` = jumlah row di `items`
- `counted_count` = jumlah item dengan `qty_physical != null`
- `variance_total` = `sum(abs(variance))` di semua items

FE bisa mengandalkan field-field ini untuk progress bar tanpa perlu detail-fetch.

---

## 1.5 Form pickers — WAJIB pakai endpoint Master

Create FG Count dialog membutuhkan 2 picker: warehouse location (FINISH_GOODS) + PIC account. Keduanya **wajib** konsumsi `/master/*` (read-only foundation), bukan endpoint manajemen penuh.

> Doc referensi: [`docs/application/master/README.md`](../../../master/README.md). Source BE: `api/src/modules/application/master/{warehouse,account}/`.

### Warehouse picker — `GET /master/warehouse?type=FINISH_GOODS`

```
GET /master/warehouse
  query: type=FINISH_GOODS (wajib untuk FG Count), search, take, page
  response: ResponseWarehouseDTO[] = { id, code, name, type }
```

Hook existing: `useWarehousePicker({ type: "FINISH_GOODS" })` di `app/src/features/master/warehouse/use.warehouse-picker.ts`. Dipakai di `fg-count-create-dialog.tsx`.

Doc detail: [`docs/application/master/warehouse/frontend-integration.md`](../../../master/warehouse/frontend-integration.md).

### PIC (Account) picker — `GET /master/account`

```
GET /master/account
  query (opsional): role, exclude_role, status, search, take, page
  response: ResponseAccountListItemDTO[] = { id, email, first_name, last_name, photo, status, role }
  gate: requireRole("MANAGER", "DEVELOPER")
```

Recommended query: `status=ACTIVE&take=200`. Siapa pun ACTIVE bisa ditunjuk PIC (bukan role-bound).

Doc detail: [`docs/application/master/account/frontend-integration.md`](../../../master/account/frontend-integration.md).

### Tabel ringkas

| Form field                         | Endpoint                                  | Hook                                           | Doc                                                                   |
| ---------------------------------- | ----------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------- |
| Warehouse location (Create dialog) | `GET /master/warehouse?type=FINISH_GOODS` | `useWarehousePicker({ type: "FINISH_GOODS" })` | [warehouse picker](../../../master/warehouse/frontend-integration.md) |
| PIC assignee (Create dialog)       | `GET /master/account?status=ACTIVE`       | `useAccountPicker({ status: "ACTIVE" })`       | [account picker](../../../master/account/frontend-integration.md)     |
| FG row (Add Item Row di COUNTING)  | `GET /master/fg`                          | `useFGPicker()`                                | [fg picker](../../../master/fg/frontend-integration.md)               |

**Anti-pattern:** ❌ Jangan hardcode list location/PIC di FE; ❌ jangan call `inventory/fg` atau endpoint manajemen penuh untuk picker (payload berat); ❌ jangan bikin endpoint lookup duplikat di count module.

---

## 2. Endpoint table

Semua endpoint **butuh Bearer**. Status code mengikuti controller verbatim.

| #   | Method | Path                          | Body / Param            | Response                                              | Status | Auth note                  |
| --- | ------ | ----------------------------- | ----------------------- | ----------------------------------------------------- | ------ | -------------------------- |
| 1   | GET    | `/`                           | Query `QueryFGCountDTO` | `{ data: ResponseFGCountListItemDTO[], len: number }` | 200    | authed                     |
| 2   | GET    | `/:id`                        | —                       | `ResponseFGCountDTO`                                  | 200    | authed                     |
| 3   | POST   | `/`                           | `RequestFGCountDTO`     | `ResponseFGCountDTO` (DRAFT + auto-snapshot items)    | 201    | authed                     |
| 4   | POST   | `/:id/start`                  | —                       | `ResponseFGCountDTO` (COUNTING + re-snapshot)         | 200    | authed                     |
| 5   | PUT    | `/:id/items/:item_id`         | `RequestSetItemQtyDTO`  | `ResponseFGCountItemDTO`                              | 200    | authed                     |
| 6   | POST   | `/:id/items/add`              | `RequestAddItemRowDTO`  | `ResponseFGCountItemDTO`                              | 201    | authed                     |
| 7   | POST   | `/:id/submit`                 | —                       | `ResponseFGCountDTO` (REVIEW)                         | 200    | authed                     |
| 8   | POST   | `/:id/items/:item_id/approve` | —                       | `ResponseFGCountItemDTO`                              | 200    | authed                     |
| 9   | POST   | `/:id/items/:item_id/reject`  | `RequestRejectItemDTO`  | `ResponseFGCountItemDTO`                              | 200    | authed                     |
| 10  | POST   | `/:id/approve-all`            | —                       | `ResponseFGCountDTO` (APPROVED + commit batch)        | 200    | authed                     |
| 11  | POST   | `/:id/return-for-recount`     | — (no body)             | `ResponseFGCountDTO` (back to COUNTING, revision++)   | 200    | **MANAGER only**           |
| 12  | POST   | `/:id/cancel`                 | `RequestReasonDTO`      | `ResponseFGCountDTO` (CANCELLED)                      | 200    | **MANAGER only**           |
| 13  | GET    | `/:id/export`                 | —                       | `Buffer` (`text/csv; charset=utf-8`)                  | 200    | authenticated + assignment |

**Response envelope**: sukses → `{ status: "success", data: <T>, query?: <QueryDTO> }`. Error → `{ status: "error", message: <string> }`.

---

## 3. Service (planned FE) — FULL CODE

`app/src/features/inventory/transaction/count/fg/fg-count.service.ts`:

```ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryFGCountDTO,
    RequestAddItemRowDTO,
    RequestFGCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseFGCountDTO,
    ResponseFGCountItemDTO,
    ResponseFGCountListItemDTO,
} from "./fg-count.schema";

const BASE = "/inventory/transaction/count/fg";

export const list = (
    params: QueryFGCountDTO,
): Promise<{ data: ResponseFGCountListItemDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGCountDTO): Promise<ResponseFGCountDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const start = (id: number): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}/start`, { method: "POST" });

export const setItemQty = (
    id: number,
    itemId: number,
    body: RequestSetItemQtyDTO,
): Promise<ResponseFGCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}`, { method: "PUT", json: body });

export const addItemRow = (
    id: number,
    body: RequestAddItemRowDTO,
): Promise<ResponseFGCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/add`, { method: "POST", json: body });

export const submit = (id: number): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}/submit`, { method: "POST" });

export const approveItem = (
    id: number,
    itemId: number,
): Promise<ResponseFGCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/approve`, { method: "POST" });

export const rejectItem = (
    id: number,
    itemId: number,
    body: RequestRejectItemDTO,
): Promise<ResponseFGCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/reject`, {
        method: "POST",
        json: body,
    });

export const approveAll = (id: number): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}/approve-all`, { method: "POST" });

export const reopen = (
    id: number,
    body: RequestReasonDTO,
): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}/reopen`, { method: "POST", json: body });

export const cancel = (
    id: number,
    body: RequestReasonDTO,
): Promise<ResponseFGCountDTO> =>
    apiFetch(`${BASE}/${id}/cancel`, { method: "POST", json: body });

export const exportCsv = (id: number): Promise<Blob> =>
    apiFetchBlob(`${BASE}/${id}/export`);
```

---

## 4. Queries factory — FULL CODE

`app/src/features/inventory/transaction/count/fg/fg-count.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import * as countService from "./fg-count.service";
import type { QueryFGCountDTO } from "./fg-count.schema";

export const inventoryFgCountQueries = {
    list: (params: QueryFGCountDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.count.fg", params],
            queryFn: () => countService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.count.fg", id],
            queryFn: () => countService.detail(id),
        }),
};
```

---

## 5. Hooks (5-split) — FULL CODE

`app/src/features/inventory/transaction/count/fg/use.fg-count.ts`:

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import {
    useQuery,
    useMutation,
    useQueryClient,
    skipToken,
} from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as countService from "./fg-count.service";
import type {
    QueryFGCountDTO,
    RequestAddItemRowDTO,
    RequestFGCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseFGCountDTO,
    ResponseFGCountItemDTO,
} from "./fg-count.schema";

const ROUTE_ID = "/(application)/inventory/transaction/count/fg/";
const ROUTE_PATH = "/inventory/transaction/count/fg/";
const QK_LIST = ["inventory.transaction.count.fg"] as const;

// ── READ ────────────────────────────────────────────────────────────────
export function useInventoryFgCount(params?: QueryFGCountDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const list = useQuery({
        queryKey: ["inventory.transaction.count.fg", params],
        queryFn:
            params && !validId ? () => countService.list(params) : skipToken,
    });
    const detail = useQuery({
        queryKey: ["inventory.transaction.count.fg", validId ? id : "noop"],
        queryFn: validId && !params ? () => countService.detail(id) : skipToken,
    });
    return {
        sessions: list.data,
        session: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// ── WRITE ───────────────────────────────────────────────────────────────
export function useFormInventoryFgCount() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: QK_LIST, type: "all" });

    const create = useMutation<
        ResponseFGCountDTO,
        ApiClientError,
        RequestFGCountDTO
    >({
        mutationFn: (body) => countService.create(body),
        onSuccess: (data) => {
            setNotif({
                title: "Opname Dibuat",
                message: `Session ${data.doc_number} (DRAFT)`,
            });
            invalidate();
        },
    });

    const setItemQty = useMutation<
        ResponseFGCountItemDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestSetItemQtyDTO }
    >({
        mutationFn: ({ id, itemId, body }) =>
            countService.setItemQty(id, itemId, body),
        onSuccess: invalidate,
    });

    const addItemRow = useMutation<
        ResponseFGCountItemDTO,
        ApiClientError,
        { id: number; body: RequestAddItemRowDTO }
    >({
        mutationFn: ({ id, body }) => countService.addItemRow(id, body),
        onSuccess: () => {
            setNotif({
                title: "Item Ditambah",
                message: "FG ditambahkan ke session",
            });
            invalidate();
        },
    });

    return { create, setItemQty, addItemRow };
}

// ── ACTION ──────────────────────────────────────────────────────────────
export function useActionInventoryFgCount() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: QK_LIST, type: "all" });
        // approve-all juga mengubah fg_stocks + stock_movements
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
    };

    const start = useMutation<ResponseFGCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.start(id),
        onSuccess: () => {
            setNotif({
                title: "Counting Dimulai",
                message: "Session berstatus COUNTING",
            });
            invalidate();
        },
    });

    const submit = useMutation<ResponseFGCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.submit(id),
        onSuccess: () => {
            setNotif({
                title: "Submitted",
                message: "Session menunggu review admin",
            });
            invalidate();
        },
    });

    const approveItem = useMutation<
        ResponseFGCountItemDTO,
        ApiClientError,
        { id: number; itemId: number }
    >({
        mutationFn: ({ id, itemId }) => countService.approveItem(id, itemId),
        onSuccess: invalidate,
    });

    const rejectItem = useMutation<
        ResponseFGCountItemDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestRejectItemDTO }
    >({
        mutationFn: ({ id, itemId, body }) =>
            countService.rejectItem(id, itemId, body),
        onSuccess: invalidate,
    });

    const approveAll = useMutation<ResponseFGCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.approveAll(id),
        onSuccess: () => {
            setNotif({
                title: "Opname Disetujui",
                message: "Stock CORRECTION ter-commit",
            });
            invalidate();
        },
    });

    const reopen = useMutation<
        ResponseFGCountDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => countService.reopen(id, body),
        onSuccess: () => {
            setNotif({
                title: "Reopened",
                message: "Session kembali ke COUNTING",
            });
            invalidate();
        },
    });

    const cancel = useMutation<
        ResponseFGCountDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => countService.cancel(id, body),
        onSuccess: () => {
            setNotif({
                title: "Opname Dibatalkan",
                message: "Stock tidak ter-mutate",
            });
            invalidate();
        },
    });

    return {
        start,
        submit,
        approveItem,
        rejectItem,
        approveAll,
        reopen,
        cancel,
    };
}

// ── TableState ──────────────────────────────────────────────────────────
export function useInventoryFgCountTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGCountDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFGCountDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "created_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) =>
            patch({
                sortBy: key as QueryFGCountDTO["sortBy"],
                sortOrder:
                    sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined,
            status: undefined,
            location_id: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryFGCountDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            status: search.status,
            location_id: search.location_id,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setStatus: (s: QueryFGCountDTO["status"]) =>
            patch({ status: s, page: 1 }),
        setLocationId: (id: number | undefined) =>
            patch({ location_id: id, page: 1 }),
        patch,
    };
}

// ── QueryWrapper ────────────────────────────────────────────────────────
export function useInventoryFgCountQuery(params: QueryFGCountDTO) {
    const q = useInventoryFgCount(params);
    return { data: q.sessions?.data ?? [], meta: q.sessions, ...q };
}
```

---

## 6. State machine flow (Mermaid)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST / (Manager, snapshot)
    DRAFT --> COUNTING: POST /:id/start (PIC ditunjuk)
    DRAFT --> CANCELLED: POST /:id/cancel (Manager)
    COUNTING --> COUNTING: PUT /:id/items/:item_id (PIC) · APPROVED locked
    COUNTING --> COUNTING: POST /:id/items/add (PIC)
    COUNTING --> REVIEW: POST /:id/submit (PIC) · skip APPROVED items
    COUNTING --> CANCELLED: POST /:id/cancel (Manager)
    REVIEW --> REVIEW: POST /:id/items/:item_id/approve (Manager)
    REVIEW --> REVIEW: POST /:id/items/:item_id/reject (Manager)
    REVIEW --> COUNTING: POST /:id/return-for-recount (Manager) · revision++
    REVIEW --> APPROVED: POST /:id/approve-all (Manager, batch CORRECTION)
    REVIEW --> CANCELLED: POST /:id/cancel (Manager)
    APPROVED --> [*]: terminal final
    CANCELLED --> [*]: terminal
```

---

## 7. Error catalog (verbatim dari `ApiError(...)`)

| HTTP | Message                                                | Trigger / FE handling                                                                                 |
| ---- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 404  | `Lokasi tidak ditemukan`                               | create dengan location_id invalid                                                                     |
| 404  | `Session opname tidak ditemukan`                       | semua action dengan id invalid                                                                        |
| 404  | `Item opname tidak ditemukan`                          | per-item ops dengan item_id invalid                                                                   |
| 404  | `FG tidak ditemukan`                                   | addItemRow dengan fg_id invalid                                                                       |
| 409  | `Lokasi sedang opname (#<doc_number>)`                 | create di lokasi yang sudah ada session aktif; juga thrown saat Transfer FG menargetkan lokasi opname |
| 400  | `Tidak ada FG dengan stok > 0 di lokasi ini`           | startCount tanpa items                                                                                |
| 409  | `Hanya session DRAFT yang dapat di-start`              | start di non-DRAFT                                                                                    |
| 409  | `Session bukan dalam status counting`                  | setItemQty/addItemRow di non-COUNTING                                                                 |
| 400  | `Qty fisik harus >= 0`                                 | qty_physical negatif (Zod + service defensive)                                                        |
| 409  | `FG sudah ada di session ini`                          | addItemRow duplikat (P2002)                                                                           |
| 409  | `Hanya session COUNTING yang dapat di-submit`          | submit di non-COUNTING                                                                                |
| 400  | `Masih ada <N> item belum ter-count`                   | submit dengan PENDING items                                                                           |
| 409  | `Session bukan dalam status review`                    | approveItem/rejectItem di non-REVIEW                                                                  |
| 409  | `Item tidak dalam status yang bisa di-approve`         | approveItem di item ≠ COUNTED/REJECTED                                                                |
| 409  | `Hanya item COUNTED yang bisa di-reject`               | rejectItem di item ≠ COUNTED                                                                          |
| 400  | `Alasan reject wajib diisi`                            | rejectItem dengan note kosong                                                                         |
| 409  | `Hanya session REVIEW yang dapat di-approve`           | approveAll di non-REVIEW                                                                              |
| 400  | `Masih ada item REJECTED, kirim untuk recount dahulu`  | approveAll dengan item REJECTED tersisa (BREAKING — sebelumnya bisa approve REJECTED)                 |
| 400  | `Masih ada <N> item belum ter-approve / ter-reject`    | approveAll dengan COUNTED tersisa                                                                     |
| 400  | `Item APPROVED tanpa qty_physical (data corrupt)`      | approveAll guard defensif                                                                             |
| 409  | `Hanya session REVIEW yang bisa dikirim untuk recount` | returnForRecount di non-REVIEW                                                                        |
| 400  | `Tidak ada item yang ditolak`                          | returnForRecount tanpa item REJECTED                                                                  |
| 409  | `Item terkunci — sudah di-approve manager`             | setItemQty di item APPROVED (revisi cycle)                                                            |
| 404  | `Session opname tidak ditemukan`                       | non-MANAGER/non-DEV akses session bukan miliknya (sengaja tidak leak)                                 |
| 404  | `PIC tidak ditemukan atau tidak aktif`                 | create dengan pic_account_id invalid/inactive                                                         |
| 403  | (middleware)                                           | non-MANAGER ke endpoint MANAGER-only                                                                  |
| 409  | `Session sudah final, tidak bisa dibatalkan`           | cancel di APPROVED/CANCELLED                                                                          |
| 400  | `Alasan cancel wajib diisi`                            | cancel dengan reason kosong                                                                           |

Pakai `handleApiFormError(err, form.setError)` di komponen form untuk wire ke field error react-hook-form jika applicable.

---

## 8. Edge cases & UX guidance

### 8.1 Lock-conflict UX

Saat user mencoba create transfer ke lokasi yang sedang opname, BE return 409 dengan `Lokasi sedang opname (#OPN-FG-202606-XXXX)`. FE harus:

- Parse error message → extract doc_number (regex `#(OPN-FG-[\w-]+)`).
- Show notification dengan link ke detail session opname terkait.

### 8.2 REOPEN guard

Tombol Reopen hanya di-render bila user role = DEVELOPER. Sumber role: dari profile/me endpoint. FE harus selalu siap dengan 403 sebagai fallback (defensive).

### 8.3 Real-time progress

FE list page bisa menampilkan progress bar: `counted_count / items_count * 100`. Variance preview: `variance_total` (sum absolute).

### 8.4 Bulk approve checklist

Sebelum mengaktifkan tombol "Approve All", FE harus pastikan semua items.status = APPROVED. Kalau ada COUNTED/REJECTED, tombol disable dengan tooltip "Approve atau reject semua item dulu".

### 8.5 Variance highlight

Per row item di REVIEW page, highlight selisih > 20% dari `qty_system` sebagai warning visual (BG amber). Threshold 20% untuk MVP — tidak enforce di BE, hanya UX hint.

### 8.6 Chained correction history

Detail page section "History" tampilkan StockMovement rows dengan `ref_type=FG_COUNT, ref_id=<session_id>` (perlu endpoint terpisah atau bundle di response detail — TBD saat FE implementation). Field `correction_of_id` di-render sebagai parent link supaya audit chain visible.

---

## 9. Integration-ready gate (§C)

| Endpoint                           | Documented | FE schema mirror diff = 0 | Parse-test green | Postman | Status |
| ---------------------------------- | ---------- | ------------------------- | ---------------- | ------- | ------ |
| GET `/`                            | ✅         | 🚧 (FE belum)             | 🚧               | ✅      | 🚧 TBD |
| GET `/:id`                         | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/`                           | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/start`                  | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| PUT `/:id/items/:item_id`          | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/items/add`              | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/submit`                 | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/items/:item_id/approve` | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/items/:item_id/reject`  | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/approve-all`            | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/reopen`                 | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| POST `/:id/cancel`                 | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |
| GET `/:id/export`                  | ✅         | 🚧                        | 🚧               | ✅      | 🚧 TBD |

Gate selesai (✅ Ready) saat FE schema file ada di `app/src/features/inventory/transaction/count/fg/fg-count.schema.ts` dan diff vs BE = empty, plus contract test `Response*.safeParse()` lulus di `bun test`.

---

## 10. Role-aware UI guidance (revamp 2026-06-09)

### Manager (planner)

- **Create dialog**: dropdown PIC dari `GET /api/app/master/account?status=ACTIVE&exclude_role=DEVELOPER` (lihat [master/account FE integration](../../../master/account/frontend-integration.md)). PIC field wajib + tanggal `scheduled_for` (default today).
- **List view**: tampil **semua session** lintas-PIC. Filter `?period=YYYY-MM` untuk planning bulanan dan `?pic_account_id=<uuid>` untuk drill ke PIC tertentu.
- **REVIEW page**: Approve/Reject per-item. Saat ada item REJECTED → tombol **"Kirim ke PIC untuk Recount"** muncul (panggil `POST /:id/return-for-recount`). Approve All hanya aktif bila semua items APPROVED **dan** tidak ada REJECTED tersisa.

### PIC ditunjuk (non-MANAGER)

- **List view**: BE auto-filter ke session miliknya saja. Tidak ada toggle "tampil semua".
- **Detail/action endpoint** session bukan miliknya → 404 (tidak leak). UI: kalau navigasi ke URL session orang lain, treat as "not found".
- **COUNTING page**: input qty per item. Item dengan **🔒 Terkunci** (badge) = sudah APPROVED Manager di siklus sebelumnya, qty input disabled.
- **Submit** hanya aktif kalau semua item PENDING sudah counted (item APPROVED di-skip dari guard).

### DEVELOPER

- Read-only oversight. Lihat semua session, tapi tidak punya action khusus FG Count.

### Accuracy display

- KPI panel: render `accuracy_qty` (by qty) + `accuracy_item` (by item). Color threshold rekomendasi: ≥95% hijau, 80–94% kuning, <80% merah.
- Field nullable saat belum ada item ter-count.

### Revision badge

- Tampil di header detail kalau `revision_count > 0`: "Revisi #N". Membantu audit & UX (tahu sesi pernah bolak-balik).

---

## 11. Referensi silang

- BE scope README: [`./README.md`](./README.md)
- Parent module FE: [`../frontend-integration.md`](../frontend-integration.md)
- Spec design: [`../../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md`](../../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md)
- Plan: [`../../../../../superpowers/plans/2026-06-08-stock-opname-fg.md`](../../../../../superpowers/plans/2026-06-08-stock-opname-fg.md)
- Sibling Transfer FE: [`../../transfer/fg/frontend-integration.md`](../../transfer/fg/frontend-integration.md)
- Konvensi global: [`../../../../../CONVENTIONS.md`](../../../../../CONVENTIONS.md) · [`../../../../../ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) · [`../../../../../AUTH.md`](../../../../../AUTH.md) · [`../../../../../DATABASE.md`](../../../../../DATABASE.md)
