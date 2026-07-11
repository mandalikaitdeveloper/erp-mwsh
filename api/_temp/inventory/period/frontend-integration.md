# Inventory / Period — Frontend Integration

**Kontrak BE→FE** untuk scope `inventory/period`. Schema, endpoint, service, hooks, flow.
**Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/inventory/period/`
**Frontend feature path**: `app/src/features/inventory/period/`
**Endpoint base**: `/api/app/inventory/period`
**Status FE**: 🚧 TBD

**Dependencies**:
- Auth global: [`../../AUTH.md`](../../AUTH.md) — PASETO Bearer + 401-refresh (TANPA CSRF)
- BE scope doc: [`./README.md`](./README.md)
- Konvensi global: [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md)

Scope ini mengelola tutup periode inventori per lokasi per bulan. Admin menutup periode setelah Stock Opname selesai — sistem foto stok semua item dan mengunci history bulan tersebut. FE utama: aksi close + monitoring status periode + view snapshot & movement history.

---

## 1. Schema BE (Proposed — pre-implementation)

> Setelah implementasi, ganti dengan Zod verbatim dari `period.schema.ts`.

### 1.1 `RequestClosePeriodSchema`

```ts
export const RequestClosePeriodSchema = z.object({
  location_id: z.coerce.number().int().positive(),
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
});
```

| Field | Type | Required | Constraint |
| :--- | :--- | :--- | :--- |
| `location_id` | `number` | ✅ | `int`, `> 0` |
| `year` | `number` | ✅ | `2020–2100` |
| `month` | `number` | ✅ | `1–12` |

### 1.2 `ResponseClosePeriodSchema`

```ts
export const ResponseClosePeriodSchema = z.object({
  period_id:      z.number().int(),
  location_id:    z.number().int(),
  year:           z.number().int(),
  month:          z.number().int(),
  status:         z.enum(["OPEN", "CLOSED"]),
  snapshot_count: z.number().int(),
  closed_at:      z.coerce.date(),
  closed_by:      z.string(),
});
```

### 1.3 `ResponsePeriodSchema`

```ts
export const ResponsePeriodSchema = z.object({
  id:          z.number().int(),
  location_id: z.number().int(),
  year:        z.number().int(),
  month:       z.number().int(),
  status:      z.enum(["OPEN", "CLOSED"]),
  closed_at:   z.coerce.date().nullable(),
  closed_by:   z.string().nullable(),
  created_at:  z.coerce.date(),
});
```

### 1.4 `QueryPeriodSnapshotSchema` & `QueryPeriodMovementsSchema`

```ts
export const QueryPeriodSnapshotSchema = z.object({
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
  entity_type: z.enum(["FG", "RM"]).optional(),
});

export const QueryPeriodMovementsSchema = z.object({
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
  entity_type: z.enum(["FG", "RM"]).optional(),
});
```

### 1.5 `ResponseSnapshotSchema`

```ts
export const ResponseSnapshotItemSchema = z.object({
  entity_type: z.enum(["FG", "RM"]),
  entity_id:   z.number().int(),
  code:        z.string(),
  name:        z.string(),
  qty:         z.number(),
});

export const ResponseSnapshotSchema = z.object({
  period: ResponsePeriodSchema,
  items:  z.array(ResponseSnapshotItemSchema),
});
```

### 1.6 Enum referensi

```ts
// PeriodStatus — dari Prisma, re-derive di FE dari @/shared/types
type PeriodStatus = "OPEN" | "CLOSED";
type MovementEntityType = "FG" | "RM";  // sudah ada di shared/types
```

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/period/period.schema.ts` 🚧 TBD

```ts
import { z } from "zod";

export const RequestClosePeriodSchema = z.object({
  location_id: z.coerce.number().int().positive(),
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
});
export type RequestClosePeriodDTO = z.input<typeof RequestClosePeriodSchema>;

export const ResponsePeriodSchema = z.object({
  id:          z.number().int(),
  location_id: z.number().int(),
  year:        z.number().int(),
  month:       z.number().int(),
  status:      z.enum(["OPEN", "CLOSED"]),
  closed_at:   z.coerce.date().nullable(),
  closed_by:   z.string().nullable(),
  created_at:  z.coerce.date(),
});
export type ResponsePeriodDTO = z.infer<typeof ResponsePeriodSchema>;

export const ResponseClosePeriodSchema = z.object({
  period_id:      z.number().int(),
  location_id:    z.number().int(),
  year:           z.number().int(),
  month:          z.number().int(),
  status:         z.enum(["OPEN", "CLOSED"]),
  snapshot_count: z.number().int(),
  closed_at:      z.coerce.date(),
  closed_by:      z.string(),
});
export type ResponseClosePeriodDTO = z.infer<typeof ResponseClosePeriodSchema>;

export const QueryPeriodSnapshotSchema = z.object({
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
  entity_type: z.enum(["FG", "RM"]).optional(),
});
export type QueryPeriodSnapshotDTO = z.infer<typeof QueryPeriodSnapshotSchema>;

export const ResponseSnapshotItemSchema = z.object({
  entity_type: z.enum(["FG", "RM"]),
  entity_id:   z.number().int(),
  code:        z.string(),
  name:        z.string(),
  qty:         z.number(),
});

export const ResponseSnapshotSchema = z.object({
  period: ResponsePeriodSchema,
  items:  z.array(ResponseSnapshotItemSchema),
});
export type ResponseSnapshotDTO = z.infer<typeof ResponseSnapshotSchema>;
```

**Diff vs BE**: empty (mirror 1:1 dari proposed schema).

---

## 3. Routing — Endpoint Table

Semua terproteksi **`authMiddleware` (PASETO Bearer stateless)**. Prefix: `/api/app/inventory/period`.

| # | Method | Path | Body / Query | Body type | Response (status) | Error utama |
| :-- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/close` | `RequestClosePeriodDTO` | JSON | `ResponseClosePeriodDTO` (**200**) | 404, 409, 422 |
| 2 | GET | `/:location_id` | — | — | `ResponsePeriodDTO[]` (**200**) | 404 |
| 3 | GET | `/:location_id/snapshot` | `QueryPeriodSnapshotDTO` | — | `ResponseSnapshotDTO` (**200**) | 404, 400 |
| 4 | GET | `/:location_id/movements` | `QueryPeriodMovementsDTO` | — | `StockMovement[]` (**200**) | 404, 400 |

**Header**: `Authorization: Bearer {{access_token}}` (auto-inject). `Content-Type: application/json` (POST). **TANPA CSRF**.

**Envelope response**:
```jsonc
{ "query": null, "status": "success", "data": <payload> }
// Error:
{ "status": "error", "message": "<pesan>" }
```

---

## 4. Service — FULL CODE

**File**: `app/src/features/inventory/period/period.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
  RequestClosePeriodDTO,
  ResponseClosePeriodDTO,
  ResponsePeriodDTO,
  QueryPeriodSnapshotDTO,
  ResponseSnapshotDTO,
} from "./period.schema";

const BASE = "/inventory/period";

export const closePeriod = (body: RequestClosePeriodDTO): Promise<ResponseClosePeriodDTO> =>
  apiFetch(`${BASE}/close`, { method: "POST", json: body });

export const listPeriods = (location_id: number): Promise<ResponsePeriodDTO[]> =>
  apiFetch(`${BASE}/${location_id}`);

export const getSnapshot = (
  location_id: number,
  params: QueryPeriodSnapshotDTO,
): Promise<ResponseSnapshotDTO> =>
  apiFetch(`${BASE}/${location_id}/snapshot`, { searchParams: params });

export const listMovements = (
  location_id: number,
  params: { year: number; month: number; entity_type?: "FG" | "RM" },
): Promise<{ data: unknown[]; len: number }> =>
  apiFetch(`${BASE}/${location_id}/movements`, { searchParams: params });
```

---

## 5. queryOptions Factory

**File**: `app/src/features/inventory/period/period.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as periodService from "./period.service";
import type { QueryPeriodSnapshotDTO } from "./period.schema";

export const periodQueries = {
  list: (location_id: number) =>
    queryOptions({
      queryKey: ["inventory.period", location_id],
      queryFn: () => periodService.listPeriods(location_id),
      enabled: !!location_id,
    }),

  snapshot: (location_id: number, params: QueryPeriodSnapshotDTO) =>
    queryOptions({
      queryKey: ["inventory.period.snapshot", location_id, params],
      queryFn: () => periodService.getSnapshot(location_id, params),
      enabled: !!location_id && !!params.year && !!params.month,
    }),

  movements: (location_id: number, params: { year: number; month: number; entity_type?: "FG" | "RM" }) =>
    queryOptions({
      queryKey: ["inventory.period.movements", location_id, params],
      queryFn: () => periodService.listMovements(location_id, params),
      enabled: !!location_id && !!params.year && !!params.month,
    }),
};
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/period/use.period.ts` 🚧 TBD

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { periodQueries } from "./period.queries";
import * as periodService from "./period.service";
import type {
  RequestClosePeriodDTO,
  ResponseClosePeriodDTO,
  QueryPeriodSnapshotDTO,
} from "./period.schema";

// 6.1 READ — list periode per lokasi
export function useInventoryPeriod(location_id: number) {
  const list = useQuery(periodQueries.list(location_id));
  return {
    periods: list.data ?? [],
    isLoading: list.isLoading,
    isError: list.isError,
  };
}

// 6.2 READ — snapshot historis
export function useInventoryPeriodSnapshot(
  location_id: number,
  params: QueryPeriodSnapshotDTO,
) {
  const q = useQuery(periodQueries.snapshot(location_id, params));
  return {
    snapshot: q.data,
    isLoading: q.isLoading,
    isError: q.isError,
    isFetching: q.isFetching,
  };
}

// 6.3 READ — movement history
export function useInventoryPeriodMovements(
  location_id: number,
  params: { year: number; month: number; entity_type?: "FG" | "RM" },
) {
  const q = useQuery(periodQueries.movements(location_id, params));
  return {
    movements: q.data?.data ?? [],
    isLoading: q.isLoading,
    isError: q.isError,
  };
}

// 6.4 WRITE — N/A (tidak ada create/update resource)
// N/A (read-only untuk list, snapshot, movements)

// 6.5 ACTION — close period
export function useClosePeriod() {
  const setNotif = useSetAtom(notificationAtom);
  const queryClient = useQueryClient();

  return useMutation<ResponseClosePeriodDTO, ApiClientError, RequestClosePeriodDTO>({
    mutationKey: ["inventory.period", "close"],
    mutationFn: (body) => periodService.closePeriod(body),
    onSuccess: (data) => {
      setNotif({
        title: "Tutup Periode",
        message: `Periode ${data.month}/${data.year} berhasil ditutup. ${data.snapshot_count} item di-snapshot.`,
      });
      queryClient.invalidateQueries({ queryKey: ["inventory.period"], type: "all" });
    },
  });
}

// TableState — N/A (tidak ada list dengan pagination/sort/search global)
// Query-wrapper — N/A (tidak ada list table — tiap READ per location_id)
```

> WRITE hook = N/A (tidak ada form create/update). TableState = N/A (tidak ada paginated list table). Ditulis eksplisit — bukan dihilangkan diam-diam.

---

## 7. End-to-End Flow (Mermaid)

### 7.1 Close Period

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant UI as UI / Dialog
    participant H as useClosePeriod
    participant S as periodService
    participant BE as Backend
    participant Q as QueryClient

    Admin->>UI: Pilih lokasi + bulan/tahun → klik Tutup Periode
    UI->>H: closePeriod.mutateAsync({ location_id, year, month })
    H->>S: periodService.closePeriod(body)
    S->>BE: POST /api/app/inventory/period/close (Bearer)
    alt validasi gagal
        BE-->>S: 422 STOCK_OPNAME_REQUIRED
        H-->>UI: error.message → tampilkan di toast/alert
    else sukses
        BE-->>S: 200 ResponseClosePeriodDTO
        H->>Q: invalidateQueries(["inventory.period"])
        H-->>UI: onSuccess → notif "Periode ditutup, 87 item di-snapshot"
    end
```

### 7.2 View Snapshot Historis

```mermaid
sequenceDiagram
    actor Admin
    participant UI as UI / Filter
    participant H as useInventoryPeriodSnapshot
    participant S as periodService
    participant BE as Backend

    Admin->>UI: Pilih lokasi + bulan Jan 2026
    UI->>H: useInventoryPeriodSnapshot(location_id, { year: 2026, month: 1 })
    H->>S: periodService.getSnapshot(location_id, params)
    S->>BE: GET /:location_id/snapshot?year=2026&month=1 (Bearer)
    BE-->>S: 200 ResponseSnapshotDTO
    H-->>UI: snapshot.period.status + snapshot.items[]
    UI->>Admin: Tabel stok per item pada akhir Jan 2026
```

---

## 8. Edge Cases & Quirks

- **422 STOCK_OPNAME_REQUIRED**: FE harus tampilkan pesan jelas — "Selesaikan Stock Opname untuk lokasi ini dulu sebelum menutup periode." Link ke halaman Count jika memungkinkan.
- **409 PERIOD_ALREADY_CLOSED**: Jika admin klik close periode yang sudah closed → tampilkan info, bukan error merah.
- **Snapshot immutable**: Setelah periode closed, snapshot tidak bisa diubah. FE tidak perlu tombol edit/delete di view snapshot.
- **Cross-period transfer**: Transfer dari lokasi Jan (OPEN) ke lokasi Feb (CLOSED) adalah valid — FE tidak perlu warning. Masing-masing lokasi catat di periode aktifnya.
- **Bulan 1-12**: FE wajib format tampilan bulan (mis. "Januari 2026") — jangan tampilkan angka mentah `1`.
- **entity_type filter**: Snapshot bisa difilter FG-only atau RM-only. Default (tanpa filter) = tampilkan keduanya.

---

## 9. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Design spec: [`../../../superpowers/specs/2026-06-11-inventory-period-close-design.md`](../../../superpowers/specs/2026-06-11-inventory-period-close-design.md)
- FG Stock monitoring: [`../monitoring/fg/frontend-integration.md`](../monitoring/fg/frontend-integration.md)
- RM Stock monitoring: [`../monitoring/rm/frontend-integration.md`](../monitoring/rm/frontend-integration.md)
- Auth: [`../../AUTH.md`](../../AUTH.md)
- Postman: folder `Inventory → Period` di `api/docs/postman/erp-mandalika.postman_collection.json`
