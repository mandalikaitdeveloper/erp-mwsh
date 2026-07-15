# Inventory / Monitoring / FG Stock / Import — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Stock Import (async wizard): schema mirror, endpoint, service, hooks wizard, flow. Komponen/JSX (dropzone, tabel preview qty diff, location picker, progress bar) → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/monitoring/fg/stock/import/` ✅ (BE selesai)
**FE**: `app/src/features/inventory/monitoring/fg/stock/import/import.*` · route entry `app/src/app/(application)/inventory/monitoring/fg/stock/import/`
**Endpoint base**: `/api/app/inventory/monitoring/fg/stock/import`
**Status FE**: 🚧 TBD (semua file FE belum dibuat)

Import bulk **stok awal FG** per lokasi (CSV/XLSX) — **async wizard**: upload→preview→pilih lokasi→execute→poll. Bukan CRUD; **hook 5-split standar tidak berlaku** → didokumentasikan hook khusus wizard. Dependencies: BE [`./README.md`](./README.md), global [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md)/[`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md)/[`../../../../../../AUTH.md`](../../../../../../AUTH.md).

---

## 1. Schema BE (verbatim)

Block lengkap (header constants + `FGStockImportRowSchema` + DTO) ada di [`./README.md`](./README.md) §3. Yang relevan untuk FE:

```ts
import { z } from "zod";

export const RequestExecuteFGStockImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    location_id: z.number().int().positive(),
});

export type RequestExecuteFGStockImportDTO = z.infer<
    typeof RequestExecuteFGStockImportSchema
>;

// Response shapes (mirror manual; tidak ada Zod parse balik di FE selain Request).
export type FGStockImportPreviewRow = {
    code: string;
    name: string;
    qty: number;
    errors: string[];
};
export type ResponseFGStockImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseFGStockImportPreview = ResponseFGStockImport & {
    rows: FGStockImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueFGStockImport = {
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
export type FGStockImportJobResult = {
    import_id: string;
    total: number;
    applied: number;
    unchanged: number;
    skipped: number;
    warnings: string[];
};
export type ResponseFGStockImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGStockImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

**Diff vs BE**: `RequestExecuteFGStockImportSchema` mirror 1:1; response types = mirror manual. **Diff = empty.**

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/monitoring/fg/stock/import/import.schema.ts` 🚧 TBD — paste block §1 di atas. Tambah parse helper untuk response status (untuk contract test §9).

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/monitoring/fg/stock/import`.

| #   | Method | Path                  | Body / Query                 | Response (status)                        |
| :-- | :----- | :-------------------- | :--------------------------- | :--------------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX)  | `ResponseFGStockImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                            | `ResponseFGStockImportPreview` (200)     |
| 3   | POST   | `/execute`            | `{ import_id, location_id }` | `ResponseEnqueueFGStockImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                            | `ResponseFGStockImportStatus` (200)      |

**Header**: `Authorization: Bearer <accessToken>`. Preview = `multipart/form-data` (field `file`); execute = `application/json`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/monitoring/fg/stock/import/import.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseFGStockImport,
    ResponseFGStockImportPreview,
    ResponseEnqueueFGStockImport,
    ResponseFGStockImportStatus,
} from "./import.schema";

const BASE = "/inventory/monitoring/fg/stock/import";

// Upload multipart: JANGAN set Content-Type manual (browser set boundary). apiFetch dukung FormData.
export const preview = (file: File): Promise<ResponseFGStockImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", body: fd });
};

export const getPreview = (
    importId: string,
): Promise<ResponseFGStockImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
    importId: string,
    locationId: number,
): Promise<ResponseEnqueueFGStockImport> =>
    apiFetch(`${BASE}/execute`, {
        method: "POST",
        json: { import_id: importId, location_id: locationId },
    });

export const getStatus = (
    importId: string,
): Promise<ResponseFGStockImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
```

---

## 5. queryOptions factory

**File**: `app/src/features/inventory/monitoring/fg/stock/import/import.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as svc from "./import.service";

export const fgStockImportKeys = {
    all: ["inventory.monitoring.fg.stock.import"] as const,
    preview: (id: string) => [...fgStockImportKeys.all, "preview", id] as const,
    status: (id: string) => [...fgStockImportKeys.all, "status", id] as const,
};

export const previewQueryOptions = (importId: string) =>
    queryOptions({
        queryKey: fgStockImportKeys.preview(importId),
        queryFn: () => svc.getPreview(importId),
        staleTime: 60_000,
    });

export const statusQueryOptions = (importId: string, isPolling: boolean) =>
    queryOptions({
        queryKey: fgStockImportKeys.status(importId),
        queryFn: () => svc.getStatus(importId),
        refetchInterval: isPolling ? 2_000 : false, // poll 2s saat aktif; stop kalau terminal
    });
```

---

## 6. Hooks wizard (deviasi dari 5-split)

**File**: `app/src/features/inventory/monitoring/fg/stock/import/import.hooks.ts` 🚧 TBD

Wizard 4 step: upload → preview → execute (pilih lokasi) → poll status. Hook standar (READ/WRITE/ACTION/TableState/QueryWrapper) tidak applicable — wizard punya state lokal (`importId`, `locationId`, `isPolling`) + 2 mutation + 2 query polling.

```ts
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as svc from "./import.service";
import {
    fgStockImportKeys,
    previewQueryOptions,
    statusQueryOptions,
} from "./import.queries";

// (a) PREVIEW upload — mutation, simpan importId untuk step lanjut
export const useFGStockImportPreview = () => {
    const [importId, setImportId] = useState<string | null>(null);
    const mutation = useMutation({
        mutationFn: svc.preview,
        onSuccess: (data) => setImportId(data.import_id),
    });
    return {
        ...mutation,
        importId,
        reset: () => {
            setImportId(null);
            mutation.reset();
        },
    };
};

// (b) GET PREVIEW — query, hanya enabled kalau ada importId
export const useFGStockImportPreviewDetail = (importId: string | null) =>
    useQuery({ ...previewQueryOptions(importId ?? ""), enabled: !!importId });

// (c) EXECUTE — mutation, invalidate status setelah enqueue
export const useFGStockImportExecute = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            importId,
            locationId,
        }: {
            importId: string;
            locationId: number;
        }) => svc.execute(importId, locationId),
        onSuccess: (data) =>
            qc.invalidateQueries({
                queryKey: fgStockImportKeys.status(data.import_id),
            }),
    });
};

// (d) STATUS polling — query refetch 2s sampai terminal
const TERMINAL: ReadonlyArray<string> = ["completed", "failed"];
export const useFGStockImportStatus = (importId: string | null) => {
    const { data, ...rest } = useQuery({
        ...statusQueryOptions(importId ?? "", !!importId),
        enabled: !!importId,
    });
    const isPolling = !!data && !TERMINAL.includes(data.state);
    // Hentikan polling otomatis ketika terminal via refetchInterval factory.
    return { ...rest, data, isPolling };
};
```

Hook FE 5-split mapping (untuk konsistensi referensi):

| Slot         | Mapping                                                    | Catatan                                          |
| :----------- | :--------------------------------------------------------- | :----------------------------------------------- |
| READ         | `useFGStockImportPreviewDetail` + `useFGStockImportStatus` | dua query (preview + polling)                    |
| WRITE        | `useFGStockImportPreview` + `useFGStockImportExecute`      | dua mutation (multipart + JSON)                  |
| ACTION       | N/A                                                        | tidak ada bulk/single action ledger pattern      |
| TableState   | N/A                                                        | wizard linear, bukan list                        |
| QueryWrapper | wizard component (out of scope; `frontend-dev-flow`)       | state mesin step di komponen, bukan hook generik |

---

## 7. Flow Mermaid (UX)

```mermaid
stateDiagram-v2
    [*] --> Upload
    Upload --> Previewing: file dipilih + preview() success → setImportId
    Previewing --> ConfirmExecute: getPreview() return rows + summary
    ConfirmExecute --> Enqueuing: user pilih location_id + click Execute
    Enqueuing --> Polling: execute() return 202 jobId
    Polling --> Done: status.state === "completed"
    Polling --> Failed: status.state === "failed"
    Done --> [*]
    Failed --> ConfirmExecute: user pilih retry / pilih lokasi lain
    Previewing --> Upload: cache expired (404 getPreview) → reset
```

---

## 8. Edge cases dari BE

| Kasus                                    | Behaviour BE                                                        | FE handling                                                                         |
| :--------------------------------------- | :------------------------------------------------------------------ | :---------------------------------------------------------------------------------- |
| Cache expired antara preview→execute     | 400 `Import session tidak ditemukan`                                | Toast + reset wizard ke step Upload                                                 |
| Cache expired saat polling getPreview    | 404 `Import preview tidak ditemukan`                                | Reset wizard                                                                        |
| Lokasi tidak ada / soft-deleted          | 404 `Lokasi tidak ditemukan`                                        | Inline error di location picker, allow re-select                                    |
| Lokasi bukan WH FG / Outlet              | 400 `Lokasi bukan WH FG atau Outlet`                                | Pre-filter dropdown lokasi (kind=WAREHOUSE+FINISH_GOODS \| kind=OUTLET) — defensive |
| Execute dobel cepat                      | 409 `Import sedang diproses`                                        | Disable tombol Execute saat mutation pending; toast bila ke-trigger ulang           |
| Worker fail (location lock)              | `status.state="failed"`, `failedReason="Lokasi sedang diimport..."` | Tampilkan dengan tombol Retry (re-execute id sama)                                  |
| Worker fail (cache expired di worker)    | `status.state="failed"`                                             | Reset wizard ke Upload                                                              |
| File > 5000 baris                        | 413                                                                 | Toast eksplisit + minta split file                                                  |
| File tipe salah                          | 400 (`Tipe file tidak didukung`)                                    | Toast; dropzone batasi `.csv`/`.xlsx`                                               |
| Master FG dihapus antara preview→execute | `result.skipped++` + warning, lainnya tetap apply                   | Tampilkan list warnings di hasil; tombol "View report"                              |
| Round-trip (re-import payload sama)      | `applied=0, unchanged=total, no new movement`                       | Tampilkan "Tidak ada perubahan" — tidak menumpuk ledger                             |

---

## 9. Integration-ready gate (§C DoD)

| #   | Endpoint           | Terdokumentasi |     Diff vs BE      | Parse test | Postman | Status    |
| :-- | :----------------- | :------------: | :-----------------: | :--------: | :-----: | :-------- |
| 1   | `POST /preview`    |       ✅       | — (no Zod request)  |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 2   | `GET /preview/:id` |       ✅       | n/a (response only) |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 3   | `POST /execute`    |       ✅       | empty (mirror 1:1)  |   🚧 TBD   |   ✅    | 🚧 FE TBD |
| 4   | `GET /status/:id`  |       ✅       | n/a (response only) |   🚧 TBD   |   ✅    | 🚧 FE TBD |

**Cara cek diff:** buka `app/src/features/inventory/monitoring/fg/stock/import/import.schema.ts` (kalau sudah ada) → bandingkan `RequestExecuteFGStockImportSchema` field-by-field dengan BE [`./README.md`](./README.md) §3.3. Tulis "diff vs BE = empty" di sini saat lolos.

**Parse test:** `bun test` di FE (Vitest atau bun:test, sesuai project FE) — mock fetch response dari backend nyata, lolos `ResponseFGStockImportStatusSchema.safeParse()` (kalau dibuat Zod balik) atau type-check + sample fixture.

---

## 10. Referensi silang

- BE scope doc: [`./README.md`](./README.md)
- Sibling (RM stock import): [`../../../rm/stock/import/frontend-integration.md`](../../../rm/stock/import/frontend-integration.md)
- Parent monitoring FG: [`../../frontend-integration.md`](../../frontend-integration.md)
- Konvensi global FE: [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md) · [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md) · [`../../../../../../AUTH.md`](../../../../../../AUTH.md)
- Master FG (untuk lookup `code → name` saat preview tampilan): [`../../../../fg/frontend-integration.md`](../../../../fg/frontend-integration.md)
