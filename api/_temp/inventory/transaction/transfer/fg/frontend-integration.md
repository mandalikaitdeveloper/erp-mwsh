# FG Transfer — Frontend Integration

> **Single source of truth (BE):** [`api/src/modules/application/inventory/transaction/transfer/fg/fg-transfer.schema.ts`](../../../../../../src/modules/application/inventory/transaction/transfer/fg/fg-transfer.schema.ts). FE wajib **mirror 1:1** semua DTO yang diekspor dari file ini. Contract test gate berlaku (`module-documentation` skill §C).

> **Gate §C #2 status (2026-06-02):** diff vs BE = empty (FE belum implement; mirror akan diverifikasi saat FE schema file di `app/src/features/inventory/transaction/transfer/fg/` dibuat).

**Base path FE pakai:** `/api/app/inventory/transaction/transfer/fg`

**Status FE per endpoint:** lihat [README §3](./README.md#3-endpoint) (semua endpoint FE saat ini `🚧 TBD`).

---

## §1. DTO yang harus dimirror

| DTO                                | Pemakaian FE                                                                              |
|------------------------------------|-------------------------------------------------------------------------------------------|
| `RequestFGTransferDTO`             | Form create transfer                                                                       |
| `RequestFGTransferItemDTO`         | Sub-item form (table row)                                                                  |
| `RequestUpdateFGTransferDTO`       | Form edit (PENDING only)                                                                   |
| `RequestUpdateFGTransferStatusDTO`        | Action transisi state                                                                      |
| `RequestUpdateFGTransferStatusItemDTO`    | Sub-item qty packed/fulfilled/missing/rejected                                             |
| `QueryFGTransferDTO`               | Query string list & export                                                                 |
| `FGTransferParamDTO`               | Path param `:id`                                                                           |
| `ResponseFGTransferDTO`            | Detail / item dalam list                                                                   |
| `ResponseFGTransferItemDTO`        | Sub-list item per transfer                                                                 |
| `ResponseFGTransferPhotoDTO`       | Sub-list photo per transfer                                                                |
| `ResponseTransferHistoryEntryDTO`  | Timeline entry (computed di BE dari per-stage timestamp/actor, sorted oldest→newest)        |
| `FGTransferStatus`, `TransferDestKind`, `TransferPhotoStage` | enum alias |

---

## §2. Schema mirror (FE-side)

FE re-deklarasi schema **identik** BE (no auto-convert casing). Field, enum, optional/required, default, refine **wajib match** — diff = bug (gate §C #2).

```ts
// app/src/features/inventory/transaction/transfer/fg/fg-transfer.schema.ts
import { z } from "zod";

export const FGTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferDestKindSchema = z.enum(["WAREHOUSE", "OUTLET"]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);

export const RequestFGTransferItemSchema = z.object({
    fg_id: z.number().int().positive(),
    qty_requested: z.number().int().positive(),
});

export const RequestFGTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        dest_kind: TransferDestKindSchema,
        notes: z.string().max(500).optional(),
        items: z.array(RequestFGTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateFGTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestFGTransferItemSchema).min(1).optional(),
});

export const RequestUpdateFGTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().int().min(0).optional(),
    qty_fulfilled: z.number().int().min(0).optional(),
    qty_missing: z.number().int().min(0).optional(),
    qty_rejected: z.number().int().min(0).optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateFGTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateFGTransferStatusSchema = z.object({
    status: FGTransferStatusSchema,
    items: z.array(RequestUpdateFGTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateFGTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});

export const QueryFGTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: FGTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    dest_kind: TransferDestKindSchema.optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

// Response — pakai z.coerce.date() di FE bila perlu Date object, di sini z.string()
// supaya identik BE; konversi Date di layer komponen / formatter.
export const ResponseFGTransferItemSchema = z.object({
    id: z.number(),
    fg_id: z.number(),
    fg_code: z.string(),
    fg_name: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseFGTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseFGTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseFGTransferDestSchema = ResponseFGTransferLocationSchema.extend({
    kind: TransferDestKindSchema,
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: FGTransferStatusSchema.nullable(),
    to_status: FGTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseFGTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseFGTransferLocationSchema,
    dest: ResponseFGTransferDestSchema,
    status: FGTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseFGTransferItemSchema),
    photos: z.array(ResponseFGTransferPhotoSchema),
    history: z.array(ResponseTransferHistoryEntrySchema),
    approved_at: z.string().nullable(),  approved_by: z.string().nullable(),
    shipped_at: z.string().nullable(),   shipped_by: z.string().nullable(),
    received_at: z.string().nullable(),  received_by: z.string().nullable(),
    fulfilled_at: z.string().nullable(), fulfilled_by: z.string().nullable(),
    cancelled_at: z.string().nullable(), cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    created_by: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
});

export type RequestFGTransferDTO = z.infer<typeof RequestFGTransferSchema>;
export type RequestFGTransferItemDTO = z.infer<typeof RequestFGTransferItemSchema>;
export type RequestUpdateFGTransferDTO = z.infer<typeof RequestUpdateFGTransferSchema>;
export type RequestUpdateFGTransferStatusDTO = z.infer<typeof RequestUpdateFGTransferStatusSchema>;
export type RequestUpdateFGTransferStatusItemDTO = z.infer<typeof RequestUpdateFGTransferStatusItemSchema>;
export type QueryFGTransferDTO = z.infer<typeof QueryFGTransferSchema>;
export type ResponseFGTransferDTO = z.infer<typeof ResponseFGTransferSchema>;
export type ResponseFGTransferItemDTO = z.infer<typeof ResponseFGTransferItemSchema>;
export type ResponseFGTransferPhotoDTO = z.infer<typeof ResponseFGTransferPhotoSchema>;
export type ResponseTransferHistoryEntryDTO = z.infer<typeof ResponseTransferHistoryEntrySchema>;
export type FGTransferStatus = z.infer<typeof FGTransferStatusSchema>;
export type TransferDestKind = z.infer<typeof TransferDestKindSchema>;
export type TransferPhotoStage = z.infer<typeof TransferPhotoStageSchema>;
```

**Diff vs BE:** `<!-- diff target: empty (akan diverifikasi via contract test setelah FE schema dibuat) -->`

---

## §3. Endpoint × Contoh Request/Response

### 3.1 `POST /` — Create (201)
```http
POST /api/app/inventory/transaction/transfer/fg HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "source_id": 1,
  "dest_id": 2,
  "dest_kind": "WAREHOUSE",
  "notes": "Pemenuhan stok WH Cabang Jakarta",
  "items": [
    { "fg_id": 10, "qty_requested": 50 },
    { "fg_id": 11, "qty_requested": 30 }
  ]
}
```
**201**:
```json
{
  "status": "success",
  "data": {
    "id": 1,
    "doc_number": "FGT-202605-0042",
    "doc_barcode": "FGT000000000042",
    "source": { "id": 1, "code": "WH-FG-01", "name": "WH FG Pusat" },
    "dest": { "id": 2, "code": "WH-FG-02", "name": "WH FG Jakarta", "kind": "WAREHOUSE" },
    "status": "PENDING",
    "notes": "Pemenuhan stok WH Cabang Jakarta",
    "items": [ /* ResponseFGTransferItemDTO[] */ ],
    "photos": [],
    "history": [ { "from_status": null, "to_status": "PENDING", "actor_email": "admin@mandalika.com", "note": null, "created_at": "2026-05-30T03:12:45.000Z" } ],
    "approved_at": null, "approved_by": null,
    "shipped_at": null,  "shipped_by": null,
    "received_at": null, "received_by": null,
    "fulfilled_at": null,"fulfilled_by": null,
    "cancelled_at": null,"cancelled_by": null,
    "cancel_reason": null,
    "created_by": "admin@mandalika.com",
    "created_at": "2026-05-30T03:12:45.000Z",
    "updated_at": "2026-05-30T03:12:45.000Z"
  }
}
```

### 3.2 `GET /` — List (200, paginated)
```http
GET /api/app/inventory/transaction/transfer/fg?page=1&take=25&status=PENDING&dest_kind=OUTLET
```
**200**:
```json
{
  "query": { "page": 1, "take": 25, "status": "PENDING", "dest_kind": "OUTLET" },
  "status": "success",
  "data": { "data": [ /* ResponseFGTransferDTO[] */ ], "len": 17 }
}
```

### 3.3 `GET /:id` — Detail (200)
Envelope `{ status: "success", data: ResponseFGTransferDTO }`.

### 3.4 `PUT /:id` — Update (200, PENDING only)
```json
{ "notes": "Revisi qty", "items": [{ "fg_id": 10, "qty_requested": 60 }] }
```
**Catatan:** kalau `items` di-send, **replace all** (delete-then-create), bukan partial.

### 3.5 `PATCH /:id/status` — Transisi state (200)

**APPROVED**:
```json
{ "status": "APPROVED" }
```

**SHIPMENT** (set qty_packed per item):
```json
{
  "status": "SHIPMENT",
  "items": [{ "item_id": 1, "qty_packed": 50 }],
  "photos": [{ "stage": "PACKED", "url": "https://storage../packed.jpg" }]
}
```

**RECEIVED**:
```json
{
  "status": "RECEIVED",
  "photos": [{ "stage": "RECEIVED", "url": "https://storage../received.jpg" }]
}
```

**FULFILLMENT** (qty math; BE auto-derive ke terminal COMPLETED/PARTIAL/MISSING/REJECTED):
```json
{
  "status": "FULFILLMENT",
  "items": [
    { "item_id": 1, "qty_fulfilled": 48, "qty_missing": 2, "qty_rejected": 0 }
  ],
  "photos": [{ "stage": "FULFILLED", "url": "https://storage../fulfilled.jpg" }]
}
```
> FE kirim `status: "FULFILLMENT"` — BE auto-derive ke terminal status dan return final status di response. FE refresh detail untuk lihat hasil.

**CANCELLED** (PENDING/APPROVED only):
```json
{ "status": "CANCELLED", "cancel_reason": "Salah dest_id" }
```

### 3.6 `GET /export` — CSV (200)
```http
GET /api/app/inventory/transaction/transfer/fg/export?status=COMPLETED&date_from=2026-05-01T00:00:00Z
```
Response header:
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename=fg-transfer-export-20260530031245.csv
```
UTF-8 BOM (`0xEF 0xBB 0xBF`), 1 baris per item (denormalized, round-trip dengan import nanti).

---

## §4. Mermaid — Create flow

```mermaid
sequenceDiagram
    actor U as User (operator)
    participant UI as React form
    participant H as useFormFGTransfer
    participant S as fgTransferService
    participant API as Hono API
    participant DB as PostgreSQL

    U->>UI: isi form (source, dest, items)
    UI->>H: create.mutate(body)
    H->>S: create(body)
    S->>API: POST /api/app/inventory/transaction/transfer/fg
    API->>DB: $transaction { validate location → check FG → insert fg_transfers + items }
    DB-->>API: row (status=PENDING)
    API-->>S: 201 { data: ResponseFGTransferDTO }
    S-->>H: ResponseFGTransferDTO
    H->>H: invalidate ["inventory.transaction.fg.transfer"]
    H-->>UI: notif "Transfer FG dibuat"
```

## §4.1 Mermaid — Status transition flow

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /
    PENDING --> APPROVED : PATCH status=APPROVED
    PENDING --> CANCELLED : PATCH status=CANCELLED
    APPROVED --> SHIPMENT : PATCH status=SHIPMENT (stock OUT)
    APPROVED --> CANCELLED : PATCH status=CANCELLED
    SHIPMENT --> RECEIVED : PATCH status=RECEIVED
    RECEIVED --> FULFILLMENT : PATCH status=FULFILLMENT
    FULFILLMENT --> COMPLETED : derived (fulfilled = packed)
    FULFILLMENT --> PARTIAL : derived (0 < fulfilled < packed)
    FULFILLMENT --> MISSING : derived (fulfilled = 0, missing > 0)
    FULFILLMENT --> REJECTED : derived (rejected > 0)
    COMPLETED --> [*]
    PARTIAL --> [*]
    MISSING --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]

    note right of FULFILLMENT
        FE selalu kirim "FULFILLMENT".
        BE derive ke terminal status &
        return final status di response.
    end note
```

---

## §5. Service layer (FULL CODE)

`app/src/features/inventory/transaction/transfer/fg/fg-transfer.service.ts`

```ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    RequestFGTransferDTO,
    RequestUpdateFGTransferDTO,
    RequestUpdateFGTransferStatusDTO,
    QueryFGTransferDTO,
    ResponseFGTransferDTO,
} from "./fg-transfer.schema";

const BASE = "/inventory/transaction/transfer/fg";

export const list = (
    params: QueryFGTransferDTO,
): Promise<{ data: ResponseFGTransferDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGTransferDTO): Promise<ResponseFGTransferDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: RequestUpdateFGTransferDTO,
): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const updateStatus = (
    id: number,
    body: RequestUpdateFGTransferStatusDTO,
): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

// CSV blob via auth pipeline (refresh 401 + cookie).
export const exportCsv = (params: QueryFGTransferDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: params as Record<string, string | number | boolean | null | undefined>,
        headers: { Accept: "text/csv" },
    });
```

---

## §6. queryOptions factory

`app/src/features/inventory/transaction/transfer/fg/fg-transfer.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgTransferService from "./fg-transfer.service";
import type { QueryFGTransferDTO } from "./fg-transfer.schema";

export const fgTransferQueries = {
    list: (params: QueryFGTransferDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.fg.transfer", "list", params],
            queryFn: () => fgTransferService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.fg.transfer", "detail", id],
            queryFn: () => fgTransferService.detail(id),
        }),
};
```

> **Loader pattern:** route loader (TanStack Start) prefetch via `queryClient.ensureQueryData(fgTransferQueries.list(search))` — komponen baca via `useSuspenseQuery({ ...fgTransferQueries.list(search) })`.

---

## §7. Hooks (FULL CODE — 5-split)

`app/src/features/inventory/transaction/transfer/fg/use.fg-transfer.ts`

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fgTransferQueries } from "./fg-transfer.queries";
import * as fgTransferService from "./fg-transfer.service";
import type {
    RequestFGTransferDTO,
    RequestUpdateFGTransferDTO,
    RequestUpdateFGTransferStatusDTO,
    QueryFGTransferDTO,
    ResponseFGTransferDTO,
} from "./fg-transfer.schema";

const ROUTE_ID = "/(application)/inventory/transaction/transfer/fg/";
const ROUTE_PATH = "/inventory/transaction/transfer/fg/";

// Invalidate both transfer list/detail and FG stock monitoring
// (SHIPMENT/FULFILLMENT mutate FGStock).
const invalidateRelated = (qc: ReturnType<typeof useQueryClient>) => {
    qc.invalidateQueries({ queryKey: ["inventory.transaction.fg.transfer"], type: "all" });
    qc.invalidateQueries({ queryKey: ["inventory.monitoring.fg.stock"], type: "all" });
};

// ── 1) READ ──────────────────────────────────────────────────────────────
export function useFGTransfer(params?: QueryFGTransferDTO, id?: number) {
    const list = useQuery({
        ...fgTransferQueries.list(params as QueryFGTransferDTO),
        enabled: !!params && !id,
    });
    const detail = useQuery({
        ...fgTransferQueries.detail(Number(id)),
        enabled: !!id && !params,
    });
    return {
        transfers: list.data,
        transfer: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// ── 2) WRITE (create / update) ───────────────────────────────────────────
export function useFormFGTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseFGTransferDTO, ApiClientError, RequestFGTransferDTO>({
        mutationKey: ["inventory.transaction.fg.transfer", "create"],
        mutationFn: (body) => fgTransferService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Buat Transfer", message: `${data.doc_number} dibuat` });
            invalidateRelated(qc);
        },
    });

    const update = useMutation<
        ResponseFGTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateFGTransferDTO }
    >({
        mutationKey: ["inventory.transaction.fg.transfer", "update"],
        mutationFn: ({ id, body }) => fgTransferService.update(id, body),
        onSuccess: (data) => {
            setNotif({ title: "Ubah Transfer", message: `${data.doc_number} diperbarui` });
            invalidateRelated(qc);
        },
    });

    return { create, update };
}

// ── 3) ACTION (transisi state + export) ──────────────────────────────────
export function useActionFGTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const updateStatus = useMutation<
        ResponseFGTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateFGTransferStatusDTO }
    >({
        mutationKey: ["inventory.transaction.fg.transfer", "status"],
        mutationFn: ({ id, body }) => fgTransferService.updateStatus(id, body),
        onSuccess: (data) => {
            setNotif({
                title: "Ubah Status",
                message: `${data.doc_number} → ${data.status}`,
            });
            invalidateRelated(qc);
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryFGTransferDTO>({
        mutationKey: ["inventory.transaction.fg.transfer", "export"],
        mutationFn: (params) => fgTransferService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "fg-transfer-export.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export Transfer", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    return { updateStatus, exportCsv };
}

// ── 4) TABLE STATE (URL ↔ filter sync via TanStack Router) ──────────────
export function useFGTransferTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<QueryFGTransferDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFGTransferDTO) => ({ ...prev, ...next }),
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
        (key: string) => {
            patch({
                sortBy: key as QueryFGTransferDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined,
            status: undefined,
            source_id: undefined,
            dest_id: undefined,
            dest_kind: undefined,
            date_from: undefined,
            date_to: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryFGTransferDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            status: search.status,
            source_id: search.source_id,
            dest_id: search.dest_id,
            dest_kind: search.dest_kind,
            date_from: search.date_from,
            date_to: search.date_to,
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
        patch,
    };
}

// ── 5) QUERY WRAPPER (untuk komponen tabel) ──────────────────────────────
export function useFGTransferQuery(params: QueryFGTransferDTO) {
    const q = useFGTransfer(params);
    return { data: q.transfers?.data ?? [], meta: q.transfers, ...q };
}
```

---

## §8. State → UI mapping (suggested)

| Status       | Badge color  | Action button (operator)                  |
|--------------|--------------|-------------------------------------------|
| PENDING      | gray         | Edit, Approve, Cancel                     |
| APPROVED     | blue         | Mark Shipped, Cancel                      |
| SHIPMENT     | indigo       | Mark Received (di dest)                   |
| RECEIVED     | violet       | Start Fulfillment                         |
| FULFILLMENT  | amber        | (transient — auto-derive ke terminal)     |
| COMPLETED    | green        | -                                         |
| PARTIAL      | yellow       | -                                         |
| MISSING      | orange       | -                                         |
| REJECTED     | red          | - (Phase 1 terminal, no Return flow yet)  |
| CANCELLED    | slate        | -                                         |

---

## §9. Edge cases dari BE (FE wajib handle)

| Case | Trigger BE | Response | FE behavior |
|---|---|---|---|
| `source_id === dest_id` | Zod refine | 422 | Inline error di field `dest_id` |
| Item kosong | Zod `.min(1)` | 422 | Inline error di table items |
| Source bukan WH FG | Service validateLocations | 400 | Toast "Source location bukan WH FG" |
| Dest kind mismatch | Service validateLocations | 400 | Toast "Destination location bukan WH FG / Outlet" |
| FG soft-deleted | Service create | 400 | Toast + refresh FG list |
| Stock source < qty_packed saat SHIPMENT | Service handleShipment | 400 | Toast dengan detail (butuh X, tersedia Y) |
| qty_packed ≠ fulfilled + missing + rejected saat FULFILLMENT | Service handleFulfillment | 400 | Toast + highlight row |
| Update non-PENDING | Service update | 400 | Tutup form, refresh detail |
| Cancel post-SHIPMENT | Service handleCancellation | 400 | Disable button Cancel di FE setelah SHIPMENT |
| Transisi terlarang (mis. PENDING→SHIPMENT) | `assertTransition` | 400 | Disable button transisi yang tidak valid |
| Doc_number collision (race) | Prisma P2002 | 409 | Auto-retry mutation 1x |
| Transfer tidak ditemukan | Service findUnique → ApiError | 404 | Redirect ke list |

---

## §10. Error mapping

| HTTP | Cara handle di FE                                                    |
|------|----------------------------------------------------------------------|
| 400  | Tampilkan `message` sebagai toast error (business rule).             |
| 404  | Redirect ke list / show "Transfer tidak ditemukan".                  |
| 409  | Konflik unique constraint — retry 1x atau toast "Coba lagi".         |
| 422  | Parse `message` per-field, tampilkan inline di form.                 |
| 5xx  | Toast generic + retry button.                                        |

Contoh 400 stock insufficient:
```json
{ "status": "error", "message": "Stock source tidak cukup untuk FG 10 (butuh 50, tersedia 32)" }
```

---

## §11. Query key convention

```ts
["inventory.transaction.fg.transfer", "list", query]
["inventory.transaction.fg.transfer", "detail", id]
```

Invalidate **dua prefix** setelah mutation:
- `["inventory.transaction.fg.transfer"]` — transfer list/detail
- `["inventory.monitoring.fg.stock"]` — stock berubah pada SHIPMENT/FULFILLMENT

---

## §12. Doc number format

`FGT-YYYYMM-NNNN` (contoh `FGT-202605-0042`). Barcode: `FGT` + 12 digit (contoh `FGT000000000042`) — render via FE library QR/Code128 (server tidak generate image).

---

## §13. Lihat juga

- [BE README §3](./README.md#3-endpoint) — endpoint table + status flag per endpoint.
- [`api/docs/CONVENTIONS.md`](../../../../../CONVENTIONS.md) — casing & query convention.
- [`api/docs/ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) — error envelope.
- [`api/docs/AUTH.md`](../../../../../AUTH.md) — auth flow (Bearer + refresh).
- [`../frontend-integration.md`](../frontend-integration.md) — module-level konvensi.
- Konvensi FE service/queryOptions/5-hook: lihat referensi di `app/src/features/inventory/fg/` (FG master) sebagai pattern dipelihara identik.
