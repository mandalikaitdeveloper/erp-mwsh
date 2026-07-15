# Inventory / FG / Import — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Import (async wizard): schema mirror, endpoint, service, hooks wizard, flow. Komponen/JSX (dropzone, tabel preview, progress bar, pilihan mode) → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/fg/import/` (rancangan) · **FE**: `app/src/features/inventory/fg/import/import.*` · route entry `app/src/app/(application)/inventory/fg/import/`
**Endpoint base**: `/api/app/inventory/fg/import` · **Status FE**: 🚧 TBD

Import massal FG (CSV/XLSX) — **async wizard**: upload→preview→(pilih mode)→execute→poll. Bukan CRUD; **hook 5-split standar tidak berlaku** → didokumentasikan hook khusus wizard (READ status polling + ACTION preview/execute). Dependencies: BE [`./README.md`](./README.md), global [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md)/[`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)/[`../../../../AUTH.md`](../../../../AUTH.md).

---

## 1. Schema BE (verbatim)

Block `FG_IMPORT_HEADERS` + `FGImportRowSchema` + DTO ada di [`./README.md`](./README.md) §3. Yang relevan untuk FE:

```ts
import { GENDER } from "@/shared/types";

export const RequestExecuteFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});

// Response types (mirror dari BE — bukan Zod karena tak ada parse balik di FE selain status)
export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: GENDER;
    size: number;
    type: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number;
    lead_time: number;
    errors: string[];
};
export type ResponseFGImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseFGImportPreview = ResponseFGImport & {
    rows: FGImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueFGImport = {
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
export type FGImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};
export type ResponseFGImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
export type ImportMode = "skip" | "update";
```

**Diff vs BE**: `RequestExecuteFGImportSchema` mirror 1:1 (`mode` default `update`); `GENDER` dari `@/shared/types`. Tipe response = mirror manual (tidak ada Zod parse balik selain `import_id`).

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/fg/import/import.schema.ts` 🚧 TBD — `RequestExecuteFGImportSchema` + tipe response di atas. **Diff vs BE = 0.**

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/fg/import`.

| #   | Method | Path                  | Body / Query                | Response (status)                   |
| :-- | :----- | :-------------------- | :-------------------------- | :---------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX) | `ResponseFGImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                           | `ResponseFGImportPreview` (200)     |
| 3   | POST   | `/execute`            | `{ import_id, mode? }`      | `ResponseEnqueueFGImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                           | `ResponseFGImportStatus` (200)      |

**Header**: `Authorization: Bearer <accessToken>`. Preview = `multipart/form-data` (field `file`); execute = `application/json`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/fg/import/import.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseFGImport,
    ResponseFGImportPreview,
    ResponseEnqueueFGImport,
    ResponseFGImportStatus,
    ImportMode,
} from "./import.schema";

const BASE = "/inventory/fg/import";

// Upload multipart: JANGAN set Content-Type manual (browser set boundary). apiFetch dukung FormData.
export const preview = (file: File): Promise<ResponseFGImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", body: fd });
};

export const getPreview = (
    importId: string,
): Promise<ResponseFGImportPreview> => apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
    importId: string,
    mode: ImportMode = "update",
): Promise<ResponseEnqueueFGImport> =>
    apiFetch(`${BASE}/execute`, {
        method: "POST",
        json: { import_id: importId, mode },
    });

export const getStatus = (importId: string): Promise<ResponseFGImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
```

**Aturan**: fungsi terekspor; `import * as fgImportService from "./import.service"`. Upload pakai `FormData` (bukan `json`). `execute` kirim `mode` (default `update`).

---

## 5. queryOptions Factory + polling

**File**: `app/src/features/inventory/fg/import/import.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgImportService from "./import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const inventoryFgImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.fg.import", "preview", importId],
            queryFn: () => fgImportService.getPreview(importId),
            enabled: !!importId,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["inventory.fg.import", "status", importId],
            queryFn: () => fgImportService.getStatus(importId),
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

**File**: `app/src/features/inventory/fg/import/use.import.ts` 🚧 TBD

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryFgImportQueries } from "./import.queries";
import * as fgImportService from "./import.service";
import type {
    ResponseFGImport,
    ResponseEnqueueFGImport,
    ImportMode,
} from "./import.schema";

// 6.1 ACTION — upload preview + execute (dgn mode)
export function useFGImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const preview = useMutation<ResponseFGImport, ApiClientError, File>({
        mutationKey: ["inventory.fg.import", "preview"],
        mutationFn: (file) => fgImportService.preview(file),
        onSuccess: (r) =>
            setNotif({
                title: "Preview Import",
                message: `${r.valid}/${r.total} baris valid`,
            }),
    });

    const execute = useMutation<
        ResponseEnqueueFGImport,
        ApiClientError,
        { importId: string; mode: ImportMode }
    >({
        mutationKey: ["inventory.fg.import", "execute"],
        mutationFn: ({ importId, mode }) =>
            fgImportService.execute(importId, mode),
        onSuccess: () =>
            setNotif({
                title: "Import",
                message: "Import diproses di latar belakang",
            }),
    });
    return {
        preview,
        execute,
        invalidateFG: () =>
            qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" }),
    };
}

// 6.2 READ — preview rows ter-cache (tinjau sebelum execute)
export function useFGImportPreview(importId: string) {
    return useQuery(inventoryFgImportQueries.preview(importId));
}

// 6.3 READ — polling status; saat selesai, invalidate list FG agar data baru tampil
export function useFGImportStatus(importId: string) {
    const q = useQuery(inventoryFgImportQueries.status(importId));
    const done = q.data?.state === "completed";
    // panggil invalidateFG() di useEffect komponen saat `done` true.
    // tampilkan q.data.result.warnings[] (restore-from-trash) bila ada.
    return {
        ...q,
        done,
        failed: q.data?.state === "failed",
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
```

> Setelah `status.state === "completed"`, komponen panggil `invalidateFG()` agar list FG (`["inventory.fg"]`) refetch. Tampilkan ringkasan `result` (`created/updated/skipped/restored`) + `warnings[]`.

---

## 7. End-to-End Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Wizard
    participant H as useFGImport*
    participant S as fgImportService
    participant BE as Backend
    participant W as Worker

    U->>UI: pilih file → Upload
    UI->>H: preview.mutate(file)
    H->>S: preview(file) (FormData)
    S->>BE: POST /preview → 201 {import_id,valid,invalid}
    UI->>H: useFGImportPreview(import_id)
    H->>BE: GET /preview/:id → rows[] (tinjau errors)
    U->>UI: pilih mode (skip/update) → Konfirmasi → Execute
    UI->>H: execute.mutate({import_id, mode})
    H->>S: execute(import_id, mode)
    S->>BE: POST /execute → 202 {jobId,state:"queued"}
    loop poll 1.5s (refetchInterval)
        UI->>H: useFGImportStatus(import_id)
        H->>BE: GET /status/:id → {state,progress,result?}
    end
    Note over BE,W: worker proses async (pre-scan + bulk upsert)
    BE-->>UI: state="completed" {created,updated,skipped,restored,warnings} → invalidate ["inventory.fg"]
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Multipart upload**: kirim `FormData` field `file`; jangan set `Content-Type` manual. CSV/XLSX, max 10MB / 5000 baris (413 bila lewat).
- **Async**: `execute` → 202 (belum selesai). Wajib polling `status` sampai `completed`/`failed`. Progress 0–100.
- **Mode skip/update**: FE tampilkan toggle sebelum execute. `update` (default) = timpa existing + restore dari trash; `skip` = lewati code existing (lihat `result.skipped`).
- **Restore-from-trash warning**: bila `result.restored > 0`, tampilkan `result.warnings[]` (mis. "Code FG-001 dipulihkan dari trash") agar user sadar item trash kembali aktif.
- **Lock 409**: bila user klik execute dua kali → "Import sedang diproses". FE disable tombol saat `execute.isPending` / status aktif.
- **Cache expiry**: preview TTL 300s; bila `getPreview`/`execute` setelah expired → 404/400 "kadaluarsa" → FE minta upload ulang.
- **Baris invalid**: `rows[].errors[]` ditampilkan di tabel preview; worker melewati baris invalid (hanya `valid` yang diimport).
- **Round-trip**: file hasil **Export FG** memakai header yang selaras `FG_IMPORT_HEADERS` → bisa langsung di-upload ke `/import/preview` tanpa edit header <!-- verify: pastikan export FG pakai header yang sama saat implementasi -->.
- **`status` tidak diimport**: baris baru default `PENDING`; baris ter-update mempertahankan status lama.
- **Setelah completed**: invalidate `["inventory.fg"]` agar list FG refresh. `import` tidak punya list sendiri.

---

## 9. Integration-ready gate (§C)

| Endpoint           | Doc | BE impl |  Diff FE↔BE  | Contract test | Postman |  Ready?   |
| :----------------- | :-: | :-----: | :----------: | :-----------: | :-----: | :-------: |
| POST `/preview`    | ✅  |   ✅    | n/a (FE TBD) |      ⛔       |   ✅    | 🚧 FE TBD |
| GET `/preview/:id` | ✅  |   ✅    |     n/a      |      ⛔       |   ✅    | 🚧 FE TBD |
| POST `/execute`    | ✅  |   ✅    |     n/a      |      ⛔       |   ✅    | 🚧 FE TBD |
| GET `/status/:id`  | ✅  |   ✅    |     n/a      |      ⛔       |   ✅    | 🚧 FE TBD |

> **BE selesai & terverifikasi** (14 test hijau, `tsc` bersih). Ready menunggu Fase FE (mirror schema + service + hooks).

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md) · TODO: [`./TODO.md`](./TODO.md)
- Parent FG: [`../README.md`](../README.md) · [`../frontend-integration.md`](../frontend-integration.md)
- SOP acuan (implemented): [`../../rm/import/frontend-integration.md`](../../rm/import/frontend-integration.md)
- Skill: `frontend-service` · `frontend-query-hooks` · `frontend-dev-flow` (dropzone/preview table/progress/mode toggle) · `frontend-testing`
- Postman: `Inventory → FG → Import`.
