# Inventory / Monitoring / RM Stock / Import — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope RM Stock Import (async wizard): schema mirror, endpoint, service, hooks wizard, flow. Komponen/JSX → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/monitoring/rm/stock/import/` ✅ (BE selesai)
**FE**: `app/src/features/inventory/monitoring/rm/stock/import/import.*` · route entry `app/src/app/(application)/inventory/monitoring/rm/stock/import/`
**Endpoint base**: `/api/app/inventory/monitoring/rm/stock/import`
**Status FE**: 🚧 TBD (semua file FE belum dibuat)

Import bulk **stok awal RM** per gudang RM (CSV/XLSX) — **async wizard** identik pola FG dengan perbedaan: header `BARCODE`, qty **Decimal**, lokasi **WH RM only** (OUTLET ditolak). Preview row include `unit` + `category` untuk tampilan ringkasan. Dependencies: BE [`./README.md`](./README.md), global [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md)/[`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md)/[`../../../../../../AUTH.md`](../../../../../../AUTH.md).

---

## 1. Schema BE (verbatim)

Block lengkap (header constants + `RMStockImportRowSchema` + DTO) ada di [`./README.md`](./README.md) §3. Yang relevan untuk FE:

```ts
import { z } from "zod";

export const RequestExecuteRMStockImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    location_id: z.number().int().positive(),
});

export type RequestExecuteRMStockImportDTO = z.infer<
    typeof RequestExecuteRMStockImportSchema
>;

export type RMStockImportPreviewRow = {
    barcode: string;
    name: string;
    category: string | null;
    unit: string;
    qty: number; // Decimal as number (presisi 2 desimal — BE store Decimal(18,2))
    errors: string[];
};
export type ResponseRMStockImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseRMStockImportPreview = ResponseRMStockImport & {
    rows: RMStockImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueRMStockImport = {
    import_id: string;
    jobId: string;
    state: "queued";
};
export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type RMStockImportJobResult = {
    import_id: string;
    total: number;
    applied: number;
    unchanged: number;
    skipped: number;
    warnings: string[];
};
export type ResponseRMStockImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMStockImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

**Diff vs BE**: `RequestExecuteRMStockImportSchema` mirror 1:1. **Diff = empty.**

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/monitoring/rm/stock/import/import.schema.ts` 🚧 TBD — paste block §1. Field `qty` di `RMStockImportPreviewRow` adalah JS `number` (BE Decimal di-JSON-serialize jadi string atau number tergantung serializer; verifikasi format response saat impl).

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/monitoring/rm/stock/import`.

| #   | Method | Path                  | Body / Query                 | Response (status)                        |
| :-- | :----- | :-------------------- | :--------------------------- | :--------------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX)  | `ResponseRMStockImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                            | `ResponseRMStockImportPreview` (200)     |
| 3   | POST   | `/execute`            | `{ import_id, location_id }` | `ResponseEnqueueRMStockImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                            | `ResponseRMStockImportStatus` (200)      |

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/monitoring/rm/stock/import/import.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseRMStockImport,
    ResponseRMStockImportPreview,
    ResponseEnqueueRMStockImport,
    ResponseRMStockImportStatus,
} from "./import.schema";

const BASE = "/inventory/monitoring/rm/stock/import";

export const preview = (file: File): Promise<ResponseRMStockImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", body: fd });
};

export const getPreview = (
    importId: string,
): Promise<ResponseRMStockImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
    importId: string,
    locationId: number,
): Promise<ResponseEnqueueRMStockImport> =>
    apiFetch(`${BASE}/execute`, {
        method: "POST",
        json: { import_id: importId, location_id: locationId },
    });

export const getStatus = (
    importId: string,
): Promise<ResponseRMStockImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
```

---

## 5. queryOptions factory

**File**: `app/src/features/inventory/monitoring/rm/stock/import/import.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as svc from "./import.service";

export const rmStockImportKeys = {
    all: ["inventory.monitoring.rm.stock.import"] as const,
    preview: (id: string) => [...rmStockImportKeys.all, "preview", id] as const,
    status: (id: string) => [...rmStockImportKeys.all, "status", id] as const,
};

export const previewQueryOptions = (importId: string) =>
    queryOptions({
        queryKey: rmStockImportKeys.preview(importId),
        queryFn: () => svc.getPreview(importId),
        staleTime: 60_000,
    });

export const statusQueryOptions = (importId: string, isPolling: boolean) =>
    queryOptions({
        queryKey: rmStockImportKeys.status(importId),
        queryFn: () => svc.getStatus(importId),
        refetchInterval: isPolling ? 2_000 : false,
    });
```

---

## 6. Hooks wizard

**File**: `app/src/features/inventory/monitoring/rm/stock/import/import.hooks.ts` 🚧 TBD

Pola identik FG ([`../../../../fg/stock/import/frontend-integration.md §6`](../../../fg/stock/import/frontend-integration.md#6-hooks-wizard-deviasi-dari-5-split)) — substitusi `FG` → `RM`, `fgStockImportKeys` → `rmStockImportKeys`. Hook name:

- `useRMStockImportPreview` (multipart mutation + simpan importId)
- `useRMStockImportPreviewDetail` (query — preview rows)
- `useRMStockImportExecute` (JSON mutation — kirim `{ importId, locationId }`)
- `useRMStockImportStatus` (polling query — refetch 2s sampai terminal)

---

## 7. Flow Mermaid (UX)

Identik FG ([`../../../../fg/stock/import/frontend-integration.md §7`](../../../fg/stock/import/frontend-integration.md#7-flow-mermaid-ux)).

---

## 8. Edge cases dari BE

Sama pola dengan FG, dengan perbedaan validasi lokasi:

| Kasus                                             | Behaviour BE                    | FE handling                                                                                                       |
| :------------------------------------------------ | :------------------------------ | :---------------------------------------------------------------------------------------------------------------- |
| Lokasi bukan WH RM                                | 400 `Lokasi bukan WH RM`        | Pre-filter dropdown lokasi (kind=WAREHOUSE + warehouse_type=RAW_MATERIAL) — **JANGAN** sertakan OUTLET di pilihan |
| File qty decimal                                  | Diproses normal (Decimal(18,2)) | Tampilkan dengan formatter angka 2 desimal di preview table                                                       |
| File qty integer                                  | OK                              | Tetap tampil tanpa desimal kalau utuh                                                                             |
| Master RM `deleted_at` set antara preview→execute | `result.skipped++` + warning    | Tampilkan warnings di hasil                                                                                       |
| Round-trip re-import payload sama                 | `applied=0, unchanged=total`    | "Tidak ada perubahan"                                                                                             |

Lainnya identik FG ([`../../../../fg/stock/import/frontend-integration.md §8`](../../../fg/stock/import/frontend-integration.md#8-edge-cases-dari-be)).

---

## 9. Integration-ready gate (§C DoD)

| #   | Endpoint           | Terdokumentasi |     Diff vs BE      | Parse test | Postman | Status    |
| :-- | :----------------- | :------------: | :-----------------: | :--------: | :-----: | :-------- |
| 1   | `POST /preview`    |       ✅       | — (no Zod request)  |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 2   | `GET /preview/:id` |       ✅       | n/a (response only) |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 3   | `POST /execute`    |       ✅       | empty (mirror 1:1)  |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 4   | `GET /status/:id`  |       ✅       | n/a (response only) |   🚧 TBD   |   ✅    | 🚧 FE TBD |

---

## 10. Referensi silang

- BE scope doc: [`./README.md`](./README.md)
- Sibling (FG stock import): [`../../../../fg/stock/import/frontend-integration.md`](../../../fg/stock/import/frontend-integration.md) (referensi pola lengkap)
- Parent monitoring RM: [`../../frontend-integration.md`](../../frontend-integration.md)
- Konvensi global FE: [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md) · [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md) · [`../../../../../../AUTH.md`](../../../../../../AUTH.md)
- Master RM (untuk lookup `barcode → name`): [`../../../../rm/frontend-integration.md`](../../../../rm/frontend-integration.md)
