# Inventory / RM / Import — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Import (async wizard): schema mirror, endpoint, service, hooks wizard, flow. Komponen/JSX (dropzone, tabel preview, progress bar) → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/rm/import/` (rancangan) · **FE**: `app/src/features/inventory/rm/import/import.*` · route entry `app/src/app/(application)/inventory/rm/import/`
**Endpoint base**: `/api/app/inventory/rm/import` · **Status FE**: 🚧 TBD

Import massal RM (CSV/XLSX) — **async wizard**: upload→preview→execute→poll. Bukan CRUD; **hook 5-split standar tidak berlaku** → didokumentasikan hook khusus wizard (READ status polling + ACTION preview/execute). Dependencies: BE [`./README.md`](./README.md), global [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md)/[`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)/[`../../../../AUTH.md`](../../../../AUTH.md).

---

## 1. Schema BE (verbatim)

Block `RM_IMPORT_HEADERS` + `RMImportRowSchema` + DTO ada di [`./README.md`](./README.md) §3. Yang relevan untuk FE:

```ts
import { SupplierSource } from "@/shared/types";

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});

// Response types (mirror dari BE — bukan Zod karena tak ada parse balik di FE selain status)
export type RMImportPreviewRow = {
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    source: SupplierSource;
    country: string;
    price: number;
    errors: string[];
};
export type ResponseRMImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseRMImportPreview = ResponseRMImport & {
    rows: RMImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueRMImport = {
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
export type RMImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};
export type ResponseRMImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
export type ImportMode = "skip" | "update";
```

**Diff vs BE**: `RequestExecuteRMImportSchema` mirror 1:1 (`mode` default `update`); `SupplierSource` dari `@/shared/types`. Tipe response = mirror manual (tidak ada Zod parse balik selain `import_id`).

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/rm/import/import.schema.ts` 🚧 TBD — `RequestExecuteRMImportSchema` + tipe response di atas. **Diff vs BE = 0.**

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/rm/import`.

| #   | Method | Path                  | Body / Query                | Response (status)                   |
| :-- | :----- | :-------------------- | :-------------------------- | :---------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX) | `ResponseRMImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                           | `ResponseRMImportPreview` (200)     |
| 3   | POST   | `/execute`            | `{ import_id }`             | `ResponseEnqueueRMImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                           | `ResponseRMImportStatus` (200)      |

**Header**: `Authorization: Bearer <accessToken>`. Preview = `multipart/form-data` (field `file`); execute = `application/json`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/rm/import/import.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseRMImport,
    ResponseRMImportPreview,
    ResponseEnqueueRMImport,
    ResponseRMImportStatus,
} from "./import.schema";

const BASE = "/inventory/rm/import";

// Upload multipart: JANGAN set Content-Type manual (browser set boundary). apiFetch dukung FormData.
export const preview = (file: File): Promise<ResponseRMImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", body: fd });
};

export const getPreview = (
    importId: string,
): Promise<ResponseRMImportPreview> => apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
    importId: string,
    mode: ImportMode = "update",
): Promise<ResponseEnqueueRMImport> =>
    apiFetch(`${BASE}/execute`, {
        method: "POST",
        json: { import_id: importId, mode },
    });

export const getStatus = (importId: string): Promise<ResponseRMImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
```

**Aturan**: fungsi terekspor; `import * as rmImportService from "./import.service"`. Upload pakai `FormData` (bukan `json`).

---

## 5. queryOptions Factory + polling

**File**: `app/src/features/inventory/rm/import/import.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as rmImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const inventoryRmImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.rm.import", "preview", importId],
            queryFn: () => rmImportService.getPreview(importId),
            enabled: !!importId,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.rm.import", "status", importId],
            queryFn: () => rmImportService.getStatus(importId),
            enabled: !!importId,
            // poll tiap 1.5s sampai state terminal
            refetchInterval: (q) =>
                q.state.data && TERMINAL.has(q.state.data.state) ? false : 1500,
        }),
};
```

---

## 6. Hooks — Wizard (READ status / ACTION preview+execute)

> **Catatan:** scope async → bukan CRUD 5-split. Hook yang relevan: **ACTION** (`preview`, `execute` mutation) + **READ** (`getPreview`, `status` polling). WRITE/TableState/QueryWrapper standar **N/A**.

**File**: `app/src/features/inventory/rm/import/use.import.ts` 🚧 TBD

```ts
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryRmImportQueries } from "./import.queries";
import * as rmImportService from "./import.service";
import type {
    ResponseRMImport,
    ResponseEnqueueRMImport,
} from "./import.schema";

// 6.1 ACTION — upload preview + execute
export function useRMImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const preview = useMutation<ResponseRMImport, ApiClientError, File>({
        mutationKey: ["inventory.rm.import", "preview"],
        mutationFn: (file) => rmImportService.preview(file),
        onSuccess: (r) =>
            setNotif({
                title: "Preview Import",
                message: `${r.valid}/${r.total} baris valid`,
            }),
    });

    const execute = useMutation<
        ResponseEnqueueRMImport,
        ApiClientError,
        string
    >({
        mutationKey: ["inventory.rm.import", "execute"],
        mutationFn: (importId) => rmImportService.execute(importId),
        onSuccess: () =>
            setNotif({
                title: "Import",
                message: "Import diproses di latar belakang",
            }),
    });
    return {
        preview,
        execute,
        invalidateRM: () =>
            qc.invalidateQueries({ queryKey: ["inventory.rm"], type: "all" }),
    };
}

// 6.2 READ — preview rows ter-cache (tinjau sebelum execute)
export function useRMImportPreview(importId: string) {
    return useQuery(inventoryRmImportQueries.preview(importId));
}

// 6.3 READ — polling status; saat selesai, invalidate list RM agar data baru tampil
export function useRMImportStatus(importId: string, onDone?: () => void) {
    const q = useQuery(inventoryRmImportQueries.status(importId));
    const done = q.data?.state === "completed";
    // panggil onDone() (mis. invalidateRM) di useEffect komponen saat `done` true.
    return {
        ...q,
        done,
        failed: q.data?.state === "failed",
        progress: q.data?.progress ?? 0,
    };
}
```

> Setelah `status.state === "completed"`, komponen panggil `invalidateRM()` agar list RM (`["inventory.rm"]`) refetch menampilkan data hasil import.

---

## 7. End-to-End Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Wizard
    participant H as useRMImport*
    participant S as rmImportService
    participant BE as Backend
    participant W as Worker

    U->>UI: pilih file → Upload
    UI->>H: preview.mutate(file)
    H->>S: preview(file) (FormData)
    S->>BE: POST /preview → 201 {import_id,valid,invalid}
    UI->>H: useRMImportPreview(import_id)
    H->>BE: GET /preview/:id → rows[] (tinjau errors)
    U->>UI: Konfirmasi → Execute
    UI->>H: execute.mutate(import_id)
    H->>S: execute(import_id)
    S->>BE: POST /execute → 202 {jobId,state:"queued"}
    loop poll 1.5s (refetchInterval)
        UI->>H: useRMImportStatus(import_id)
        H->>BE: GET /status/:id → {state,progress}
    end
    Note over BE,W: worker proses async (bulk upsert)
    BE-->>UI: state="completed" → invalidate ["inventory.rm"]
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Multipart upload**: kirim `FormData` field `file`; jangan set `Content-Type` manual. CSV/XLSX, max 10MB / 5000 baris (413 bila lewat).
- **Async**: `execute` → 202 (belum selesai). Wajib polling `status` sampai `completed`/`failed`. Progress 0–100.
- **Mode skip/update**: FE tampilkan toggle sebelum execute. `update` (default) = timpa existing + restore dari trash; `skip` = lewati barcode existing (lihat `result.skipped`). Saat `completed`, tampilkan ringkasan `result` (`created/updated/skipped/restored`).
- **Restore-from-trash warning**: bila `result.restored > 0`, tampilkan `result.warnings[]` (mis. "Barcode RM-001 dipulihkan dari trash") agar user sadar item trash kembali aktif.
- **Lock 409**: bila user klik execute dua kali → "Import sedang diproses". FE disable tombol saat `execute.isPending` / status aktif.
- **Cache expiry**: preview TTL 300s; bila `getPreview`/`execute` setelah expired → 404/400 "kadaluarsa" → FE minta upload ulang.
- **Baris invalid**: `rows[].errors[]` ditampilkan di tabel preview; worker melewati baris invalid (hanya `valid` yang diimport).
- **Round-trip**: file hasil **Export RM** (`GET /inventory/rm/export`) memakai `RM_IMPORT_HEADERS` → bisa langsung di-upload ke `/import/preview` tanpa edit header.
- **Setelah completed**: invalidate `["inventory.rm"]` agar list RM refresh. `import` tidak punya list sendiri.

---

## 9. Integration-ready gate (§C)

| Endpoint           | Doc | BE impl |  Diff FE↔BE  | Contract test | Postman |  Ready?   |
| :----------------- | :-: | :-----: | :----------: | :-----------: | :-----: | :-------: |
| POST `/preview`    | ✅  |   ✅    | n/a (FE TBD) |      ✅       |   ✅    | 🚧 FE TBD |
| GET `/preview/:id` | ✅  |   ⛔    |     n/a      |      ⛔       |   ✅    |  🚧 TBD   |
| POST `/execute`    | ✅  |   ⛔    |     n/a      |      ⛔       |   ✅    |  🚧 TBD   |
| GET `/status/:id`  | ✅  |   ⛔    |     n/a      |      ⛔       |   ✅    |  🚧 TBD   |

> **BE selesai & terverifikasi** (13 test hijau). Ready menunggu Fase FE.

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Parent RM: [`../README.md`](../README.md) · [`../frontend-integration.md`](../frontend-integration.md)
- Skill: `frontend-service` · `frontend-query-hooks` · `frontend-dev-flow` (dropzone/preview table/progress) · `frontend-testing`
- Postman: `Inventory → RM → Import`.
  </content>
