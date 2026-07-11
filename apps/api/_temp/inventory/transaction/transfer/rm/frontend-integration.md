# RM Transfer — Frontend Integration

> **Single source of truth (BE):** [`api/src/modules/application/inventory/transaction/transfer/rm/rm-transfer.schema.ts`](../../../../../../src/modules/application/inventory/transaction/transfer/rm/rm-transfer.schema.ts). FE wajib **mirror 1:1** semua DTO yang diekspor dari file ini. Contract test gate berlaku (`module-documentation` skill §C).

> **Gate §C #2 status (2026-06-02):** diff vs BE = empty (FE belum implement; mirror akan diverifikasi saat FE schema file di `app/src/features/inventory/transaction/transfer/rm/` dibuat).

**Base path FE pakai:** `/api/app/inventory/transaction/transfer/rm`

**Status FE per endpoint:** lihat [README §3](./README.md#3-endpoint) (semua endpoint FE saat ini `🚧 TBD`).

---

## §1. DTO yang harus dimirror

| DTO                                       | Pemakaian FE                                                                              |
|-------------------------------------------|-------------------------------------------------------------------------------------------|
| `RequestRMTransferDTO`                    | Form create transfer                                                                       |
| `RequestRMTransferItemDTO`                | Sub-item form (table row)                                                                  |
| `RequestUpdateRMTransferDTO`              | Form edit (PENDING only)                                                                   |
| `RequestUpdateRMTransferStatusDTO`        | Action transisi state                                                                      |
| `RequestUpdateRMTransferStatusItemDTO`    | Sub-item qty packed/fulfilled/missing/rejected                                             |
| `QueryRMTransferDTO`                      | Query string list & export                                                                 |
| `RMTransferParamDTO`                      | Path param `:id`                                                                           |
| `ResponseRMTransferDTO`                   | Detail / item dalam list                                                                   |
| `ResponseRMTransferItemDTO`               | Sub-list item per transfer (include `rm_barcode` + `unit`)                                 |
| `ResponseRMTransferPhotoDTO`              | Sub-list photo per transfer                                                                |
| `ResponseRMTransferLocationDTO`           | Sub-record source / dest (no `kind` — RM selalu WH)                                        |
| `ResponseTransferHistoryEntryDTO`         | Timeline entry (computed di BE dari per-stage timestamp/actor, sorted oldest→newest)        |
| `RMTransferStatus`, `TransferPhotoStage`  | enum alias                                                                                 |

> RM tidak punya `TransferDestKindDTO` — destinasi selalu WAREHOUSE dengan `warehouse_type=RAW_MATERIAL`.

---

## §2. Schema mirror (FE-side)

FE re-deklarasi schema **identik** BE (no auto-convert casing). Field, enum, optional/required, default, refine **wajib match** — diff = bug (gate §C #2).

```ts
// app/src/features/inventory/transaction/transfer/rm/rm-transfer.schema.ts
import { z } from "zod";

export const RMTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);

export const RequestRMTransferItemSchema = z.object({
    rm_id: z.number().int().positive(),
    qty_requested: z.number().positive(),
});

export const RequestRMTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        notes: z.string().max(500).optional(),
        items: z.array(RequestRMTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateRMTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestRMTransferItemSchema).min(1).optional(),
});

export const RequestUpdateRMTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().nonnegative().optional(),
    qty_fulfilled: z.number().nonnegative().optional(),
    qty_missing: z.number().nonnegative().optional(),
    qty_rejected: z.number().nonnegative().optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateRMTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateRMTransferStatusSchema = z.object({
    status: RMTransferStatusSchema,
    items: z.array(RequestUpdateRMTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateRMTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});

export const RMTransferParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

export const QueryRMTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: RMTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const ResponseRMTransferItemSchema = z.object({
    id: z.number(),
    rm_id: z.number(),
    rm_barcode: z.string().nullable(),
    rm_name: z.string(),
    unit: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseRMTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseRMTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: RMTransferStatusSchema.nullable(),
    to_status: RMTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseRMTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseRMTransferLocationSchema,
    dest: ResponseRMTransferLocationSchema,
    status: RMTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseRMTransferItemSchema),
    photos: z.array(ResponseRMTransferPhotoSchema),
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

export type RequestRMTransferDTO = z.infer<typeof RequestRMTransferSchema>;
export type RequestRMTransferItemDTO = z.infer<typeof RequestRMTransferItemSchema>;
export type RequestUpdateRMTransferDTO = z.infer<typeof RequestUpdateRMTransferSchema>;
export type RequestUpdateRMTransferStatusDTO = z.infer<typeof RequestUpdateRMTransferStatusSchema>;
export type RequestUpdateRMTransferStatusItemDTO = z.infer<typeof RequestUpdateRMTransferStatusItemSchema>;
export type RequestUpdateRMTransferStatusPhotoDTO = z.infer<typeof RequestUpdateRMTransferStatusPhotoSchema>;
export type QueryRMTransferDTO = z.infer<typeof QueryRMTransferSchema>;
export type RMTransferParamDTO = z.infer<typeof RMTransferParamSchema>;
export type ResponseRMTransferDTO = z.infer<typeof ResponseRMTransferSchema>;
export type ResponseRMTransferItemDTO = z.infer<typeof ResponseRMTransferItemSchema>;
export type ResponseRMTransferPhotoDTO = z.infer<typeof ResponseRMTransferPhotoSchema>;
export type ResponseRMTransferLocationDTO = z.infer<typeof ResponseRMTransferLocationSchema>;
export type ResponseTransferHistoryEntryDTO = z.infer<typeof ResponseTransferHistoryEntrySchema>;
export type RMTransferStatus = z.infer<typeof RMTransferStatusSchema>;
export type TransferPhotoStage = z.infer<typeof TransferPhotoStageSchema>;
```

**Diff vs BE:** `<!-- diff target: empty (akan diverifikasi via contract test setelah FE schema dibuat) -->`

---

## §3. Endpoint × Contoh Request/Response

### 3.1 `POST /` — Create (201)
```http
POST /api/app/inventory/transaction/transfer/rm HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "source_id": 1,
  "dest_id": 2,
  "notes": "Restock RM dari pusat",
  "items": [
    { "rm_id": 5, "qty_requested": 25.5 },
    { "rm_id": 7, "qty_requested": 100.25 }
  ]
}
```
**201**:
```json
{
  "status": "success",
  "data": {
    "id": 1,
    "doc_number": "RMT-202605-0042",
    "doc_barcode": "RMT000000000042",
    "source": { "id": 1, "code": "WH-RM-01", "name": "WH RM Pusat" },
    "dest":   { "id": 2, "code": "WH-RM-02", "name": "WH RM Cabang" },
    "status": "PENDING",
    "notes": "Restock RM dari pusat",
    "items": [
      { "id": 1, "rm_id": 5, "rm_barcode": "RM-001", "rm_name": "Alkohol 96%", "unit": "Liter",
        "qty_requested": 25.5, "qty_packed": 0, "qty_fulfilled": 0, "qty_missing": 0, "qty_rejected": 0,
        "reject_reason": null }
    ],
    "photos": [],
    "history": [
      { "from_status": null, "to_status": "PENDING",
        "actor_email": "operator@mandalika.com", "note": null,
        "created_at": "2026-05-30T05:12:45.000Z" }
    ],
    "approved_at": null, "approved_by": null,
    "shipped_at": null,  "shipped_by": null,
    "received_at": null, "received_by": null,
    "fulfilled_at": null,"fulfilled_by": null,
    "cancelled_at": null,"cancelled_by": null,
    "cancel_reason": null,
    "created_by": "operator@mandalika.com",
    "created_at": "2026-05-30T05:12:45.000Z",
    "updated_at": "2026-05-30T05:12:45.000Z"
  }
}
```

### 3.2 `GET /` — List (200, paginated)
```http
GET /api/app/inventory/transaction/transfer/rm?page=1&take=25&status=PENDING&source_id=1
```
**200**:
```json
{
  "query": { "page": 1, "take": 25, "status": "PENDING", "source_id": 1 },
  "status": "success",
  "data": { "data": [ /* ResponseRMTransferDTO[] */ ], "len": 7 }
}
```
> `history` array tetap di-return di list view (computed; cost rendah).

### 3.3 `GET /:id` — Detail (200)
Envelope `{ status: "success", data: ResponseRMTransferDTO }`.

### 3.4 `PUT /:id` — Update (200, PENDING only)
```json
{ "notes": "Revisi qty", "items": [{ "rm_id": 5, "qty_requested": 30.75 }] }
```
**Catatan:** kalau `items` di-send, **replace all** (delete-then-create), bukan partial.

### 3.5 `PATCH /:id/status` — Transisi state (200)

**APPROVED**:
```json
{ "status": "APPROVED" }
```

**SHIPMENT** (set qty_packed per item, Decimal):
```json
{
  "status": "SHIPMENT",
  "items": [{ "item_id": 1, "qty_packed": 25.5 }],
  "photos": [{ "stage": "PACKED", "url": "https://storage/packed.jpg" }]
}
```

**RECEIVED**:
```json
{
  "status": "RECEIVED",
  "photos": [{ "stage": "RECEIVED", "url": "https://storage/received.jpg" }]
}
```

**FULFILLMENT** (qty math dengan tolerance 0.0001; BE auto-derive ke COMPLETED/PARTIAL/MISSING/REJECTED):
```json
{
  "status": "FULFILLMENT",
  "items": [
    { "item_id": 1, "qty_fulfilled": 24.50, "qty_missing": 1.00, "qty_rejected": 0 }
  ],
  "photos": [{ "stage": "FULFILLED", "url": "https://storage/fulfilled.jpg" }]
}
```
> BE validate `|packed - (fulfilled + missing + rejected)| <= 0.0001`. FE kirim `status: "FULFILLMENT"` — BE derive terminal status, return final di response. FE refresh detail.

**CANCELLED** (PENDING/APPROVED only):
```json
{ "status": "CANCELLED", "cancel_reason": "Salah dest_id" }
```

### 3.6 `GET /export` — CSV (200)
```http
GET /api/app/inventory/transaction/transfer/rm/export?status=COMPLETED&date_from=2026-05-01T00:00:00Z
```
Response header:
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename=rm-transfer-export-20260530051245.csv
```
UTF-8 BOM (`0xEF 0xBB 0xBF`), 1 baris per item (denormalized), **Unit** column included. History tidak include di CSV.

---

## §4. Mermaid — Create flow

```mermaid
sequenceDiagram
    actor U as User (operator)
    participant UI as React form
    participant H as useFormRMTransfer
    participant S as rmTransferService
    participant API as Hono API
    participant DB as PostgreSQL

    U->>UI: isi form (source, dest, items)
    UI->>H: create.mutate(body)
    H->>S: create(body)
    S->>API: POST /api/app/inventory/transaction/transfer/rm
    API->>DB: $transaction { validate WH RM → check RM → insert rm_transfers + items }
    DB-->>API: row (status=PENDING)
    API-->>S: 201 { data: ResponseRMTransferDTO }
    S-->>H: ResponseRMTransferDTO
    H->>H: invalidate ["inventory.transaction.rm.transfer"]
    H-->>UI: notif "Transfer RM dibuat"
```

## §4.1 Mermaid — Status transition flow

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /
    PENDING --> APPROVED : PATCH status=APPROVED
    PENDING --> CANCELLED : PATCH status=CANCELLED
    APPROVED --> SHIPMENT : PATCH status=SHIPMENT (stock OUT, SELECT FOR UPDATE)
    APPROVED --> CANCELLED : PATCH status=CANCELLED
    SHIPMENT --> RECEIVED : PATCH status=RECEIVED
    RECEIVED --> FULFILLMENT : PATCH status=FULFILLMENT (stock IN, INSERT ON CONFLICT + FOR UPDATE)
    FULFILLMENT --> COMPLETED : derived (|fulfilled - packed| <= 0.0001)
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

`app/src/features/inventory/transaction/transfer/rm/rm-transfer.service.ts`

```ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    RequestRMTransferDTO,
    RequestUpdateRMTransferDTO,
    RequestUpdateRMTransferStatusDTO,
    QueryRMTransferDTO,
    ResponseRMTransferDTO,
} from "./rm-transfer.schema";

const BASE = "/inventory/transaction/transfer/rm";

export const list = (
    params: QueryRMTransferDTO,
): Promise<{ data: ResponseRMTransferDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestRMTransferDTO): Promise<ResponseRMTransferDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: RequestUpdateRMTransferDTO,
): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const updateStatus = (
    id: number,
    body: RequestUpdateRMTransferStatusDTO,
): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

// CSV blob via auth pipeline (refresh 401 + cookie).
export const exportCsv = (params: QueryRMTransferDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: params as Record<string, string | number | boolean | null | undefined>,
        headers: { Accept: "text/csv" },
    });
```

---

## §6. queryOptions factory

`app/src/features/inventory/transaction/transfer/rm/rm-transfer.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";
import * as rmTransferService from "./rm-transfer.service";
import type { QueryRMTransferDTO } from "./rm-transfer.schema";

export const rmTransferQueries = {
    list: (params: QueryRMTransferDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.rm.transfer", "list", params],
            queryFn: () => rmTransferService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.rm.transfer", "detail", id],
            queryFn: () => rmTransferService.detail(id),
        }),
};
```

> **Loader pattern:** route loader (TanStack Start) prefetch via `queryClient.ensureQueryData(rmTransferQueries.list(search))` — komponen baca via `useSuspenseQuery({ ...rmTransferQueries.list(search) })`.

---

## §7. Hooks (FULL CODE — 5-split)

`app/src/features/inventory/transaction/transfer/rm/use.rm-transfer.ts`

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { rmTransferQueries } from "./rm-transfer.queries";
import * as rmTransferService from "./rm-transfer.service";
import type {
    RequestRMTransferDTO,
    RequestUpdateRMTransferDTO,
    RequestUpdateRMTransferStatusDTO,
    QueryRMTransferDTO,
    ResponseRMTransferDTO,
} from "./rm-transfer.schema";

const ROUTE_ID = "/(application)/inventory/transaction/transfer/rm/";
const ROUTE_PATH = "/inventory/transaction/transfer/rm/";

// Invalidate both transfer list/detail and RM stock monitoring
// (SHIPMENT/FULFILLMENT mutate RMStock).
const invalidateRelated = (qc: ReturnType<typeof useQueryClient>) => {
    qc.invalidateQueries({ queryKey: ["inventory.transaction.rm.transfer"], type: "all" });
    qc.invalidateQueries({ queryKey: ["inventory.monitoring.rm.stock"], type: "all" });
};

// ── 1) READ ──────────────────────────────────────────────────────────────
export function useRMTransfer(params?: QueryRMTransferDTO, id?: number) {
    const list = useQuery({
        ...rmTransferQueries.list(params as QueryRMTransferDTO),
        enabled: !!params && !id,
    });
    const detail = useQuery({
        ...rmTransferQueries.detail(Number(id)),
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
export function useFormRMTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseRMTransferDTO, ApiClientError, RequestRMTransferDTO>({
        mutationKey: ["inventory.transaction.rm.transfer", "create"],
        mutationFn: (body) => rmTransferService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Buat Transfer", message: `${data.doc_number} dibuat` });
            invalidateRelated(qc);
        },
    });

    const update = useMutation<
        ResponseRMTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateRMTransferDTO }
    >({
        mutationKey: ["inventory.transaction.rm.transfer", "update"],
        mutationFn: ({ id, body }) => rmTransferService.update(id, body),
        onSuccess: (data) => {
            setNotif({ title: "Ubah Transfer", message: `${data.doc_number} diperbarui` });
            invalidateRelated(qc);
        },
    });

    return { create, update };
}

// ── 3) ACTION (transisi state + export) ──────────────────────────────────
export function useActionRMTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const updateStatus = useMutation<
        ResponseRMTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateRMTransferStatusDTO }
    >({
        mutationKey: ["inventory.transaction.rm.transfer", "status"],
        mutationFn: ({ id, body }) => rmTransferService.updateStatus(id, body),
        onSuccess: (data) => {
            setNotif({
                title: "Ubah Status",
                message: `${data.doc_number} → ${data.status}`,
            });
            invalidateRelated(qc);
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryRMTransferDTO>({
        mutationKey: ["inventory.transaction.rm.transfer", "export"],
        mutationFn: (params) => rmTransferService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "rm-transfer-export.csv";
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
export function useRMTransferTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<QueryRMTransferDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryRMTransferDTO) => ({ ...prev, ...next }),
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
                sortBy: key as QueryRMTransferDTO["sortBy"],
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
            date_from: undefined,
            date_to: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryRMTransferDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            status: search.status,
            source_id: search.source_id,
            dest_id: search.dest_id,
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
export function useRMTransferQuery(params: QueryRMTransferDTO) {
    const q = useRMTransfer(params);
    return { data: q.transfers?.data ?? [], meta: q.transfers, ...q };
}
```

---

## §8. State → UI mapping (suggested)

Identik FG — lihat [FG FE Integration §8](../fg/frontend-integration.md#8-state--ui-mapping-suggested).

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

## §8.1 History timeline UI

`history` array sorted oldest→newest. FE render sebagai vertical timeline:
- `from_status === null` → "Created" event (icon plus)
- `from_status → to_status` → "Status changed" event
- `actor_email` ditampilkan di tiap entry
- `note` (cancel_reason) ditampilkan kalau ada
- `created_at` formatted lokal

Example:
```
●  Created                     operator@mandalika.com  · 30 Mei 2026 05:12
│
●  PENDING → APPROVED          manager@mandalika.com   · 30 Mei 2026 06:00
│
●  APPROVED → SHIPMENT         operator@mandalika.com  · 30 Mei 2026 08:15
│
●  SHIPMENT → RECEIVED         wh-op@mandalika.com     · 30 Mei 2026 14:22
│
●  RECEIVED → COMPLETED        wh-op@mandalika.com     · 30 Mei 2026 14:25
```

---

## §9. Edge cases dari BE (FE wajib handle)

| Case | Trigger BE | Response | FE behavior |
|---|---|---|---|
| `source_id === dest_id` | Zod refine | 422 | Inline error di field `dest_id` |
| Item kosong | Zod `.min(1)` | 422 | Inline error di table items |
| Source bukan WH RM | Service validateLocations | 400 | Toast "Source location bukan WH RM" |
| Dest bukan WH RM | Service validateLocations | 400 | Toast "Destination location bukan WH RM" |
| RM soft-deleted | Service create | 400 | Toast + refresh RM list |
| Stock source < qty_packed saat SHIPMENT | Service handleShipment | 400 | Toast dengan detail (butuh X, tersedia Y) |
| `\|packed - (fulfilled+missing+rejected)\| > 0.0001` saat FULFILLMENT | validateQtySum | 400 | Toast + highlight row item |
| Update non-PENDING | Service update | 400 | Tutup form, refresh detail |
| Cancel post-SHIPMENT | Service handleCancellation | 400 | Disable button Cancel di FE setelah SHIPMENT |
| Transisi terlarang (mis. PENDING→SHIPMENT) | `assertTransition` | 400 | Disable button transisi yang tidak valid |
| Wrong `item_id` saat SHIPMENT/FULFILLMENT | Service guard | 400 | Toast "Item bukan milik transfer ini" |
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
{ "status": "error", "message": "Stock source tidak cukup untuk RM 5 (butuh 25.5, tersedia 12.3)" }
```

---

## §11. Query key convention

```ts
["inventory.transaction.rm.transfer", "list", query]
["inventory.transaction.rm.transfer", "detail", id]
```

Invalidate **dua prefix** setelah mutation:
- `["inventory.transaction.rm.transfer"]` — transfer list/detail
- `["inventory.monitoring.rm.stock"]` — stock berubah pada SHIPMENT/FULFILLMENT

---

## §12. Doc number format

`RMT-YYYYMM-NNNN` (contoh `RMT-202605-0042`). Barcode: `RMT` + 12 digit (contoh `RMT000000000042`) — render via FE library QR/Code128 (server tidak generate image).

---

## §13. Lihat juga

- [BE README §3](./README.md#3-endpoint) — endpoint table + status flag per endpoint.
- [`api/docs/CONVENTIONS.md`](../../../../../CONVENTIONS.md) — casing & query convention.
- [`api/docs/ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) — error envelope + P2002/P2025 mapping.
- [`api/docs/AUTH.md`](../../../../../AUTH.md) — PASETO Bearer pipeline.
- [`../fg/frontend-integration.md`](../fg/frontend-integration.md) — sibling FG FE contract (state→UI mapping identik).
- [Postman collection](../../../../../postman/erp-mandalika.postman_collection.json) — folder `Inventory → Transaction → Transfer → RM`.
