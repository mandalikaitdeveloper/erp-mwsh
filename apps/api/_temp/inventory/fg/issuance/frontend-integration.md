# FG Issuance — Frontend Integration

> **Single source of truth (BE):** [`api/src/modules/application/inventory/fg/issuance/issuance.schema.ts`](../../../../../src/modules/application/inventory/fg/issuance/issuance.schema.ts). FE wajib **mirror 1:1** semua DTO yang diekspor dari file ini. Contract test gate berlaku (`module-documentation` skill §C).

> **Gate §C #2 status (2026-06-03):** BE ✅ implemented (48 unit + 20 integration tests pass, full ORM). FE belum implement — diff akan diverifikasi saat FE schema file di `app/src/features/inventory/fg/issuance/` dibuat.

**Base path FE pakai:** `/api/app/inventory/fg/issuance`

**Status BE/FE per endpoint:** lihat [README §3](./README.md#3-endpoint) (BE `✅ Ready` semua; FE `🚧 TBD`).

**Konvensi cross-cutting** (tidak diduplikasi — referensi langsung ke dokumen global):
- [`api/docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) — casing snake_case, ISO datetime, `page`/`take`.
- [`api/docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) — shape error + retry policy.
- [`api/docs/AUTH.md`](../../../../AUTH.md) — Bearer PASETO + 401-refresh tanpa CSRF.

---

## §1. DTO yang harus dimirror

| DTO | Pemakaian FE |
|---|---|
| `RequestIssuanceItemDTO` | Sub-item form (1 baris channel + qty) |
| `RequestIssuanceBulkDTO` | Form save bulk (1 produk × bulan + array channel) |
| `LockIssuanceDTO` | Dialog admin lock/unlock (period-wide atau per-row) — action `"lock"` set `locked_at=now`, `"unlock"` clear |
| `DeleteIssuanceQueryDTO` | Konfirmasi hapus row (query param) |
| `QueryIssuanceDTO` | Query list (6-bulan window + trend) |
| `QueryIssuanceRekapDTO` | Query rekap pivot (single periode) |
| `QueryIssuanceExportDTO`, `QueryIssuanceRekapExportDTO` | Query export overlay (visible/order/selectedIds) |
| `ResponseIssuanceListDTO` | Tabel list dgn series qty + trend per periode |
| `ResponseIssuanceRekapDTO` | Tabel pivot 7 channel + total |
| `ResponseLockIssuanceDTO` | Response array `affected` setelah lock action |
| `IssuanceType` | enum alias (re-derive dari `@/shared/types`) |
| `Trend` | enum alias `"UP"\|"STABLE"\|"DOWN"` |

---

## §2. Schema mirror (FE-side)

FE re-deklarasi schema **identik** BE (no auto-convert casing). Field, enum, optional/required, default **wajib match** — diff = bug (gate §C #2).

```ts
// app/src/features/inventory/fg/issuance/issuance.schema.ts
import { z } from "zod";

// Re-derive enum dari shared types — sync dgn Prisma generated enum di BE
export const IssuanceTypeSchema = z.enum([
  "ALL", "OFFLINE", "ONLINE", "SPIN_WHEEL",
  "GARANSI_OUT", "B2B", "LAIN_LAIN", "BAGI_VIAL",
]);
export type IssuanceType = z.infer<typeof IssuanceTypeSchema>;

export const TrendSchema = z.enum(["UP", "STABLE", "DOWN"]);
export type Trend = z.infer<typeof TrendSchema>;

export const GenderSchema = z.enum(["MEN", "WOMEN", "UNISEX", "KIDS"]); // mirror BE GENDER

// ── Request ─────────────────────────────────────────────────────────────────
export const RequestIssuanceItemSchema = z.object({
  type: IssuanceTypeSchema.default("ALL"),
  qty:  z.number().int("Quantity harus bilangan bulat")
                  .nonnegative("Quantity tidak boleh negatif"),
});
export type RequestIssuanceItemDTO = z.infer<typeof RequestIssuanceItemSchema>;

export const RequestIssuanceBulkSchema = z.object({
  fg_id: z.number().int().positive("Finish Good wajib dipilih"),
  year:  z.number().int().min(2020, "Tahun tidak valid").max(2099),
  month: z.number().int().min(1).max(12),
  data:  z.array(RequestIssuanceItemSchema).min(1, "Data pengeluaran minimal 1 baris"),
});
export type RequestIssuanceBulkDTO = z.infer<typeof RequestIssuanceBulkSchema>;

export const LockIssuanceSchema = z.object({
  fg_id:  z.number().int().positive(),
  year:   z.number().int().min(2020).max(2099),
  month:  z.number().int().min(1).max(12),
  type:   IssuanceTypeSchema.optional(),               // absent = period-wide
  action: z.enum(["lock", "unlock"]),
});
export type LockIssuanceDTO = z.infer<typeof LockIssuanceSchema>;

export const DeleteIssuanceQuerySchema = z.object({
  fg_id: z.coerce.number().int().positive(),
  year:  z.coerce.number().int().min(2020).max(2099),
  month: z.coerce.number().int().min(1).max(12),
  type:  IssuanceTypeSchema,
});
export type DeleteIssuanceQueryDTO = z.infer<typeof DeleteIssuanceQuerySchema>;

// ── Query ───────────────────────────────────────────────────────────────────
export const QueryIssuanceSchema = z.object({
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year:  z.coerce.number().int().min(2020).max(2099).optional(),
  end_month:   z.coerce.number().int().min(1).max(12).optional(),
  end_year:    z.coerce.number().int().min(2020).max(2099).optional(),

  fg_id:   z.coerce.number().int().positive().optional(),
  fg_id_2: z.coerce.number().int().positive().optional(),
  gender:  GenderSchema.optional(),
  size:    z.coerce.number().int().positive().optional(),
  variant: z.string().min(1).optional(),
  search:  z.string().min(1).optional(),
  type:    IssuanceTypeSchema.optional(),

  page:      z.coerce.number().int().positive().default(1),
  take:      z.coerce.number().int().positive().max(500).default(10),
  sortBy:    z.enum(["name", "code", "quantity"]).default("quantity"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryIssuanceDTO = z.input<typeof QueryIssuanceSchema>;

export const QueryIssuanceRekapSchema = z.object({
  year:    z.coerce.number().int().min(2020).max(2099).optional(),
  month:   z.coerce.number().int().min(1).max(12).optional(),
  search:  z.string().min(1).optional(),
  gender:  GenderSchema.optional(),
  size:    z.coerce.number().int().positive().optional(),
  variant: z.string().min(1).optional(),

  page:      z.coerce.number().int().positive().default(1),
  take:      z.coerce.number().int().positive().max(500).default(25),
  sortBy:    z.enum([
    "name", "code",
    "offline", "online", "spin_wheel", "garansi_out", "b2b", "lain_lain", "bagi_vial",
    "total_qty",
  ]).default("total_qty"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryIssuanceRekapDTO = z.input<typeof QueryIssuanceRekapSchema>;

export const QueryIssuanceExportSchema = QueryIssuanceSchema.extend({
  visibleColumns: z.string().min(1).optional(),
  columnOrder:    z.string().min(1).optional(),
  selectedIds:    z.string().min(1).optional(),
});
export type QueryIssuanceExportDTO = z.input<typeof QueryIssuanceExportSchema>;

export const QueryIssuanceRekapExportSchema = QueryIssuanceRekapSchema.extend({
  visibleColumns: z.string().min(1).optional(),
  columnOrder:    z.string().min(1).optional(),
  selectedIds:    z.string().min(1).optional(),
});
export type QueryIssuanceRekapExportDTO = z.input<typeof QueryIssuanceRekapExportSchema>;

// ── Response ────────────────────────────────────────────────────────────────
const InlineFGSchema = z.object({
  id:   z.number(),
  code: z.string(),
  name: z.string(),
  size: z.string(),
  type: z.object({ id: z.number(), slug: z.string(), name: z.string() }).nullable(),
});

const PeriodQtySchema = z.object({
  year:  z.number(),
  month: z.number(),
  qty:   z.number(),
  trend: TrendSchema,
});

export const ResponseIssuanceListItemSchema = z.object({
  fg_id:         z.number(),
  fg:            InlineFGSchema,
  quantity:      z.array(PeriodQtySchema),
  totalQuantity: z.number(),
});

export const ResponseIssuanceListSchema = z.object({
  issuances: z.array(ResponseIssuanceListItemSchema),
  len:       z.number().int().nonnegative(),
});
export type ResponseIssuanceListDTO = z.infer<typeof ResponseIssuanceListSchema>;

export const ResponseIssuanceRekapItemSchema = z.object({
  fg_id:       z.number(),
  fg:          InlineFGSchema,
  offline:     z.number(),
  online:      z.number(),
  spin_wheel:  z.number(),
  garansi_out: z.number(),
  b2b:         z.number(),
  lain_lain:   z.number(),
  bagi_vial:   z.number(),
  total_qty:   z.number(),
});

export const ResponseIssuanceRekapSchema = z.object({
  rekap: z.array(ResponseIssuanceRekapItemSchema),
  len:   z.number().int().nonnegative(),
  year:  z.number(),
  month: z.number(),
});
export type ResponseIssuanceRekapDTO = z.infer<typeof ResponseIssuanceRekapSchema>;

export const ResponseLockIssuanceSchema = z.object({
  affected: z.array(z.object({
    fg_id:       z.number(),
    year:        z.number(),
    month:       z.number(),
    type:        IssuanceTypeSchema,
    locked_at: z.coerce.date().nullable(),     // string ISO BE → Date FE
    locked_by: z.string().nullable(),
  })),
  count: z.number().int().nonnegative(),
});
export type ResponseLockIssuanceDTO = z.infer<typeof ResponseLockIssuanceSchema>;
```

**Catatan:**
- `z.coerce.date()` di FE untuk field date (`locked_at`) supaya bisa convert string ISO 8601 dari BE ke `Date` di runtime.
- `z.input` (bukan `z.infer`) untuk Query DTO — supaya field dengan `.default(...)` tetap optional di sisi caller form/URL state.
- `IssuanceTypeSchema` di FE re-deklarasi sebagai `z.enum([...])` literal — bukan `z.nativeEnum(...)` (FE tidak punya Prisma generated). Wajib **identik** dengan BE enum.

---

## §3. Service layer — FULL CODE

Service = **fungsi terekspor** (BUKAN class). Dipanggil dari hooks. Pakai `apiClient` (Bearer + 401-refresh handler global) — lihat `app/src/shared/api/client.ts`.

```ts
// app/src/features/inventory/fg/issuance/issuance.service.ts
import { apiClient } from "@/shared/api/client";
import type {
  RequestIssuanceBulkDTO,
  LockIssuanceDTO,
  DeleteIssuanceQueryDTO,
  QueryIssuanceDTO,
  QueryIssuanceRekapDTO,
  QueryIssuanceExportDTO,
  QueryIssuanceRekapExportDTO,
  ResponseIssuanceListDTO,
  ResponseIssuanceRekapDTO,
  ResponseLockIssuanceDTO,
} from "./issuance.schema";

const BASE = "/api/app/inventory/fg/issuance";

export async function listIssuance(query: QueryIssuanceDTO): Promise<ResponseIssuanceListDTO> {
  const { data } = await apiClient.get<{ data: ResponseIssuanceListDTO }>(BASE, { params: query });
  return data.data;
}

export async function saveBulkIssuance(body: RequestIssuanceBulkDTO): Promise<void> {
  await apiClient.put(BASE, body);
}

export async function rekapIssuance(query: QueryIssuanceRekapDTO): Promise<ResponseIssuanceRekapDTO> {
  const { data } = await apiClient.get<{ data: ResponseIssuanceRekapDTO }>(`${BASE}/rekap`, { params: query });
  return data.data;
}

export async function exportIssuance(query: QueryIssuanceExportDTO): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`${BASE}/export`, {
    params: query,
    responseType: "blob",
  });
  return data;
}

export async function exportRekapIssuance(query: QueryIssuanceRekapExportDTO): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`${BASE}/rekap/export`, {
    params: query,
    responseType: "blob",
  });
  return data;
}

export async function lockIssuance(body: LockIssuanceDTO): Promise<ResponseLockIssuanceDTO> {
  const { data } = await apiClient.post<{ data: ResponseLockIssuanceDTO }>(`${BASE}/lock`, body);
  return data.data;
}

export async function deleteIssuance(query: DeleteIssuanceQueryDTO): Promise<{ deleted: true }> {
  const { data } = await apiClient.delete<{ data: { deleted: true } }>(BASE, { params: query });
  return data.data;
}
```

---

## §4. Query keys & queryOptions factory

```ts
// app/src/features/inventory/fg/issuance/issuance.keys.ts
import { queryOptions } from "@tanstack/react-query";
import { listIssuance, rekapIssuance } from "./issuance.service";
import type { QueryIssuanceDTO, QueryIssuanceRekapDTO } from "./issuance.schema";

export const issuanceKeys = {
  all:    ["inventory.transaction.issuance"] as const,
  list:   (q: QueryIssuanceDTO)      => [...issuanceKeys.all, "list",  q] as const,
  rekap:  (q: QueryIssuanceRekapDTO) => [...issuanceKeys.all, "rekap", q] as const,
};

export const listIssuanceQueryOptions = (query: QueryIssuanceDTO) =>
  queryOptions({
    queryKey: issuanceKeys.list(query),
    queryFn:  () => listIssuance(query),
    staleTime: 30_000,
  });

export const rekapIssuanceQueryOptions = (query: QueryIssuanceRekapDTO) =>
  queryOptions({
    queryKey: issuanceKeys.rekap(query),
    queryFn:  () => rekapIssuance(query),
    staleTime: 30_000,
  });
```

Pakai factory untuk **route loader prefetch** (TanStack Start) + `useSuspenseQuery` di komponen.

---

## §5. Hooks — 5-split pattern (FULL CODE)

### §5.1 READ — `useIssuanceList`, `useIssuanceRekap`

```ts
// app/src/features/inventory/fg/issuance/hooks/use-issuance-read.ts
import { useSuspenseQuery } from "@tanstack/react-query";
import { listIssuanceQueryOptions, rekapIssuanceQueryOptions } from "../issuance.keys";
import type { QueryIssuanceDTO, QueryIssuanceRekapDTO } from "../issuance.schema";

export function useIssuanceList(query: QueryIssuanceDTO) {
  return useSuspenseQuery(listIssuanceQueryOptions(query));
}

export function useIssuanceRekap(query: QueryIssuanceRekapDTO) {
  return useSuspenseQuery(rekapIssuanceQueryOptions(query));
}
```

### §5.2 WRITE — `useSaveIssuanceBulk`

```ts
// app/src/features/inventory/fg/issuance/hooks/use-issuance-write.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveBulkIssuance } from "../issuance.service";
import { issuanceKeys } from "../issuance.keys";
import type { RequestIssuanceBulkDTO } from "../issuance.schema";

export function useSaveIssuanceBulk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RequestIssuanceBulkDTO) => saveBulkIssuance(body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: issuanceKeys.all });
    },
  });
}
```

### §5.3 ACTION — `useLockIssuance`, `useDeleteIssuance`, `useExportIssuance`

```ts
// app/src/features/inventory/fg/issuance/hooks/use-issuance-action.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  lockIssuance,
  deleteIssuance,
  exportIssuance,
  exportRekapIssuance,
} from "../issuance.service";
import { issuanceKeys } from "../issuance.keys";
import type {
  LockIssuanceDTO,
  DeleteIssuanceQueryDTO,
  QueryIssuanceExportDTO,
  QueryIssuanceRekapExportDTO,
} from "../issuance.schema";

export function useLockIssuance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LockIssuanceDTO) => lockIssuance(body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: issuanceKeys.all });
    },
  });
}

export function useDeleteIssuance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (query: DeleteIssuanceQueryDTO) => deleteIssuance(query),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: issuanceKeys.all });
    },
  });
}

export function useExportIssuance() {
  return useMutation({
    mutationFn: (query: QueryIssuanceExportDTO) => exportIssuance(query),
    onSuccess: (blob) => downloadBlob(blob, `Pengeluaran_FG_${Date.now()}.csv`),
  });
}

export function useExportRekapIssuance() {
  return useMutation({
    mutationFn: (query: QueryIssuanceRekapExportDTO) => exportRekapIssuance(query),
    onSuccess: (blob) => downloadBlob(blob, `Rekap_Pengeluaran_FG_${Date.now()}.csv`),
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
```

### §5.4 TableState — `useIssuanceTableState` (URL state via TanStack Router)

```ts
// app/src/features/inventory/fg/issuance/hooks/use-issuance-table-state.ts
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import type { QueryIssuanceDTO } from "../issuance.schema";

type IssuanceSearch = QueryIssuanceDTO;

export function useIssuanceTableState() {
  // route path harus diset di FE saat membuat route (mis. `/inventory/fg/issuance/`)
  const search = useSearch({ from: "/_app/inventory/fg/issuance/" }) as IssuanceSearch;
  const navigate = useNavigate({ from: "/_app/inventory/fg/issuance/" });

  const setSearch = useCallback(
    (patch: Partial<IssuanceSearch>) => {
      navigate({
        search: (prev: IssuanceSearch) => ({ ...prev, ...patch }),
        replace: false,
      });
    },
    [navigate],
  );

  return {
    state: search,
    setPage:      (page: number)    => setSearch({ page }),
    setTake:      (take: number)    => setSearch({ take, page: 1 }),
    setSearch:    (s?: string)      => setSearch({ search: s, page: 1 }),
    setSort:      (sortBy: QueryIssuanceDTO["sortBy"], sortOrder: QueryIssuanceDTO["sortOrder"]) =>
                                       setSearch({ sortBy, sortOrder }),
    setType:      (type?: QueryIssuanceDTO["type"]) => setSearch({ type, page: 1 }),
    setRange:     (r: Pick<QueryIssuanceDTO, "start_month"|"start_year"|"end_month"|"end_year">) =>
                                       setSearch({ ...r, page: 1 }),
    setFgFilter:  (fg_id?: number, fg_id_2?: number) => setSearch({ fg_id, fg_id_2, page: 1 }),
  };
}
```

### §5.5 QueryWrapper — error boundary + suspense fallback

```tsx
// app/src/features/inventory/fg/issuance/hooks/IssuanceQueryWrapper.tsx
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { IssuanceListSkeleton } from "../components/IssuanceListSkeleton";   // implementasi FE
import { IssuanceErrorFallback } from "../components/IssuanceErrorFallback"; // implementasi FE

export function IssuanceQueryWrapper({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary FallbackComponent={IssuanceErrorFallback}>
      <Suspense fallback={<IssuanceListSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
}
```

Komponen `IssuanceListSkeleton` & `IssuanceErrorFallback` ada di `frontend-dev-flow` (out-of-scope kontrak ini).

---

## §6. Flow per use case (Mermaid)

### §6.1 Bulk save (PUT /)

```mermaid
sequenceDiagram
    participant U  as User (Accounting)
    participant F  as Form (FE)
    participant H  as useSaveIssuanceBulk
    participant S  as issuance.service.ts (FE)
    participant BE as PUT /api/app/inventory/fg/issuance
    participant DB as fg_issuances (PG)

    U->>F: Pilih FG · pilih periode · isi qty per channel
    F->>F: RequestIssuanceBulkSchema.parse (Zod FE)
    F->>H: mutate(body)
    H->>S: saveBulkIssuance(body)
    S->>BE: PUT body
    BE->>BE: invariants I1-I8 + lock guard I5
    BE->>DB: $transaction { SELECT FOR UPDATE → upsert × N }
    DB-->>BE: ok
    BE-->>S: 200 { status:"success" }
    S-->>H: void
    H->>H: invalidateQueries(issuanceKeys.all)
    H-->>F: success → toast + close modal
    F->>F: useIssuanceList auto-refetch
```

### §6.2 Lock period-wide (POST /lock)

```mermaid
sequenceDiagram
    participant U  as Admin
    participant D  as LockDialog (FE)
    participant H  as useLockIssuance
    participant S  as issuance.service.ts (FE)
    participant BE as POST /api/app/inventory/fg/issuance/lock
    participant DB as fg_issuances

    U->>D: Pilih (FG, year, month) · action=lock · type ABSENT (period-wide)
    D->>H: mutate({ fg_id, year, month, action:"lock" })
    H->>S: lockIssuance(body)
    S->>BE: POST body (tanpa type)
    BE->>DB: updateMany SET locked_at=now, locked_by=actor WHERE (fg_id, year, month)
    DB-->>BE: count = N
    BE->>DB: findMany untuk return affected[]
    BE-->>S: 200 { affected:[...], count:N }
    S-->>H: ResponseLockIssuanceDTO
    H->>H: invalidate issuanceKeys.all
    H-->>D: success → toast "N row di-lock"
```

> Action `"unlock"` jalankan SET `locked_at=NULL, locked_by=NULL` dengan flow identik.

### §6.3 Delete row (DELETE /)

```mermaid
sequenceDiagram
    participant U  as User
    participant C  as ConfirmDialog (FE)
    participant H  as useDeleteIssuance
    participant S  as issuance.service.ts (FE)
    participant BE as DELETE /api/app/inventory/fg/issuance

    U->>C: Klik hapus row → confirm
    C->>H: mutate({ fg_id, year, month, type })
    H->>S: deleteIssuance(query)
    S->>BE: DELETE ?fg_id=&year=&month=&type=
    BE->>BE: lock check (I5)
    alt periode lewat & locked
        BE-->>S: 409 "Periode ... terkunci"
        S-->>H: throw ApiError
        H-->>C: error → toast "Unlock dulu"
    else editable
        BE->>DB: DELETE WHERE id=...
        BE-->>S: 200 { data:{ deleted:true } }
        S-->>H: ok
        H->>H: invalidate issuanceKeys.all
        H-->>C: success → close dialog
    end
```

### §6.4 Export CSV (GET /export)

```mermaid
sequenceDiagram
    participant U as User
    participant T as Toolbar (FE)
    participant H as useExportIssuance
    participant S as issuance.service.ts (FE)
    participant BE as GET /api/app/inventory/fg/issuance/export

    U->>T: Pilih row → klik Export
    T->>H: mutate({ ...tableQuery, selectedIds, visibleColumns, columnOrder })
    H->>S: exportIssuance(query)
    S->>BE: GET ?... (responseType: blob)
    BE->>BE: listIssuance + filter selectedIds + buildCsv RFC 4180
    BE-->>S: 200 text/csv (BOM + CRLF)
    S-->>H: Blob
    H->>H: downloadBlob(blob, "Pengeluaran_FG_<ts>.csv")
```

---

## §7. Edge cases dari BE (yang harus di-handle FE)

| Skenario | BE behavior | FE handling |
|---|---|---|
| Periode legacy + user pilih tipe channel | 400 I1 | Form validation pre-submit: kalau `(year*12+month) ≤ 24318` → disable channel options, force `type=ALL` |
| Periode channeled + user pilih `ALL` | 400 I2 | Form: kalau `(year*12+month) > 24318` → disable `ALL` option |
| Input qty negatif | 400 I4 (Zod) | Form: `type="number" min="0"` + validasi Zod sebelum mutate |
| User edit row yang sudah di-`lock` admin | 409 I5 | List row dengan `locked_at !== null` → badge `🔒 LOCKED` + edit/delete disabled; toast 409 → CTA "Hubungi admin untuk unlock". Row tanpa `locked_at` (default) tetap editable kapanpun periodenya. |
| Duplikat type dalam form | 400 I8 | Form: pakai dropdown unique (channel sudah dipilih disable di row baru) |
| FG dengan status PENDING/BLOCK/DELETE | 400 I6b | FG picker filter `status ∈ {ACTIVE}` (lookup mengikut `status` dari `/inventory/fg`) |
| Periode > current+1 bulan | 400 I3 | Date picker max = `currentMonth + 1` |
| Lock period-wide 0 row affected | 200 `count:0` | Toast: "Periode ini belum punya data — tidak ada baris ter-affect" |
| Concurrent edit (race) | 409 P2002 | Toast "Sedang diubah proses lain, refresh data" + auto-refetch |
| Lock single-row tapi row tidak ada | 404 | Dialog: kalau action `lock`/`unlock` untuk row spesifik, validate row exist dulu via `listIssuance` cache |

---

## §8. Cross-link

- [`./README.md`](./README.md) — BE scope contract (model, endpoint, error, testing).
- [`./TODO.md`](./TODO.md) — checklist layer-by-layer.
- [`../README.md`](../README.md) — index modul Transaction (Transfer + Issuance).
- [`../../README.md`](../../README.md) — index modul Inventory.
- [Spec design](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md) — keputusan arsitektural.
- [`api/docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`api/docs/AUTH.md`](../../../../AUTH.md) · [`api/docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) — konvensi global.
- Postman: folder `Inventory → Transaction → Issuance` di [`erp-mandalika.postman_collection.json`](../../../../postman/erp-mandalika.postman_collection.json).
