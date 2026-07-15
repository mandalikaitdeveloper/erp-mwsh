# Inventory / FG / Import — Frontend Integration

**Kontrak BE→FE** sub-scope Import (async wizard): schema mirror, endpoints, service, hooks, flow.
Komponen/JSX (dropzone, tabel preview, progress bar, mode toggle) → `frontend-dev-flow`.
Tests FE → `frontend-testing`.

**Backend:** `src/modules/application/inventory/fg/import/` (✅ Implemented)
**Frontend:** `app/src/features/inventory/fg/import/` (🚧 Belum diimplementasi)
**Endpoint base:** `/api/app/inventory/fg/import`
**BE doc:** [`./README.md`](./README.md)

---

## 1. Schema BE (verbatim dari spec)

> Source: `src/modules/application/inventory/fg/import/import.schema.ts` <!-- verify setelah implementasi -->

```ts
export const FG_IMPORT_HEADERS = {
    slug: "SLUG",
    code: "CODE",
    safety: "SAFETY",
    name: "NAME",
    category: "CATEGORY",
    gender: "GENDER",
    size: "SIZE",
    uom: "UOM",
    distribution: "DISTRIBUTION",
    zValue: "Z VALUE",
    leadTime: "LEAD TIME",
} as const;

export const RequestFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});

// Response types (TS-only — tidak ada Zod parse balik di FE)
export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    size: number;
    category: string | null;
    uom: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    slug: string | null; // identity round-trip — dari export, jangan diedit manual
    errors: string[]; // fatal — baris tidak diproses worker bila non-empty
    warnings: string[]; // non-fatal (update/create/CODE berubah/restore) — baris tetap diproses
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

---

## 2. FE Schema Mirror

**File:** `app/src/features/inventory/fg/import/import.schema.ts`

```ts
// app/src/features/inventory/fg/import/import.schema.ts
import { z } from "zod";
import type { GENDER } from "@/shared/types";

// Mirror 1:1 dari BE — diff = 0
export const RequestExecuteFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteFGImportDTO = z.input<
    typeof RequestExecuteFGImportSchema
>;

// TS-only mirrors (tidak ada Zod parse balik di FE)
export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: GENDER;
    size: number;
    category: string | null;
    uom: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    slug: string | null;
    errors: string[];
    warnings: string[];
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

**Diff vs BE = 0.** `GENDER` dari `@/shared/types`. `slug` menggantikan `uid`. `RequestExecuteFGImportSchema` mirror 1:1 dengan BE `RequestFGImportSchema`.

---

## 3. Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/fg/import`.

| #   | Method | Path                  | Body / Header                             | Response (status)                   |
| --- | ------ | --------------------- | ----------------------------------------- | ----------------------------------- |
| 1   | POST   | `/preview`            | `multipart/form-data` field `file`        | `ResponseFGImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                                         | `ResponseFGImportPreview` (**200**) |
| 3   | POST   | `/execute`            | `application/json` `{ import_id, mode? }` | `ResponseEnqueueFGImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                                         | `ResponseFGImportStatus` (**200**)  |

**PENTING:** POST /preview pakai `FormData` — **jangan set `Content-Type` manual**, biarkan browser set boundary otomatis.

---

## 4. Service (full code)

**File:** `app/src/features/inventory/fg/import/import.service.ts`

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

// Upload multipart — JANGAN set Content-Type manual (browser set boundary)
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

**Aturan:** `import * as fgImportService from "./import.service"` di semua hook.

---

## 5. queryOptions Factory + Polling

**File:** `app/src/features/inventory/fg/import/import.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgImportService from "./import.service";
import type { ResponseFGImportStatus } from "./import.schema";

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
            refetchInterval: (q) => {
                const data = q.state.data as ResponseFGImportStatus | undefined;
                return data && TERMINAL.has(data.state) ? false : 1500;
            },
        }),
};
```

---

## 6. Hooks (wizard async — bukan 5-split CRUD standar)

> Hook 5-split standar (WRITE/TableState/QueryWrapper) **tidak berlaku** — import async, bukan CRUD.
> Hanya: ACTION (preview + execute mutations) + READ (getPreview + status polling).

**File:** `app/src/features/inventory/fg/import/use.import.ts`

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

// 6.1 ACTION — upload preview + execute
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

    // Panggil setelah status completed untuk refresh list FG
    const invalidateFG = () =>
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });

    return { preview, execute, invalidateFG };
}

// 6.2 READ — preview rows (tinjau sebelum execute)
export function useFGImportPreview(importId: string) {
    return useQuery(inventoryFgImportQueries.preview(importId));
}

// 6.3 READ — polling status
export function useFGImportStatus(importId: string) {
    const q = useQuery(inventoryFgImportQueries.status(importId));
    return {
        ...q,
        done: q.data?.state === "completed",
        failed: q.data?.state === "failed",
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
```

**Setelah `done === true`:** komponen panggil `invalidateFG()` di `useEffect` agar list FG (`["inventory.fg"]`) refetch.

---

## 7. End-to-End Flow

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
    H->>S: preview(file) — FormData
    S->>BE: POST /preview → 201 { import_id, valid, invalid }
    UI->>H: useFGImportPreview(import_id)
    H->>BE: GET /preview/:id → rows[] (tinjau errors + warnings)
    U->>UI: pilih mode (skip/update) → Konfirmasi → Execute
    UI->>H: execute.mutate({ import_id, mode })
    H->>S: execute(import_id, mode)
    S->>BE: POST /execute → 202 { jobId, state: "queued" }
    loop poll 1.5s
        UI->>H: useFGImportStatus(import_id)
        H->>BE: GET /status/:id → { state, progress, result? }
    end
    Note over BE,W: worker: pre-scan + bulk upsert 2-pass
    BE-->>UI: state="completed" → invalidate ["inventory.fg"]
```

---

## 8. Edge Cases & Quirks

- **Header CSV baru (SLUG menggantikan UID):** `SLUG, CODE, SAFETY, NAME, CATEGORY, GENDER, SIZE, UOM, DISTRIBUTION, Z VALUE, LEAD TIME`. File hasil export FG langsung round-trip. File lama tanpa SLUG tetap valid — SLUG optional → match by CODE.
- **Kolom SLUG jangan diisi/diedit manual** — nilainya dari export. Bila preview error `SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — ...` → UI arahkan user hapus nilai SLUG lalu upload ulang.
- **Decision matrix preview** (teks verbatim — tampilkan apa adanya, tabel lengkap di `README.md` §3.3):
    - ⚠ `Kode sudah ada di DB — akan di-update` · ⚠ `Kode baru — akan di-create` · ⚠ `CODE berubah dari ${lama} ke ${baru}` · ⚠ `FG di trash — akan di-restore saat mode update`
    - ✖ `CODE sudah dipakai produk lain` · ✖ `SLUG tidak dikenal. Hapus nilai SLUG ...` · ✖ `CODE duplikat di file — baris lain memakai CODE yang sama`
- **Rename CODE hanya via baris ber-SLUG** (case 4). Baris tanpa SLUG tidak pernah mengubah code.
- **Auto sheet resync-all:** setelah import sukses BE otomatis enqueue resync-all sheet. FE tidak perlu memicu; `result.warnings[]` bisa memuat `Sheet resync-all di-enqueue otomatis setelah import`.
- **Multipart upload:** kirim `FormData` field `file`; **jangan** set `Content-Type` manual. CSV only, max 10MB.
- **Async:** `execute` → 202 (belum selesai). Wajib polling `status` sampai `completed`/`failed`. Progress 0–100.
- **mode skip/update:** FE tampilkan toggle sebelum execute. Default `update`. `skip` = lewati code existing **dan semua baris ber-SLUG** (lihat `result.skipped`).
- **Restore-from-trash warning:** bila `result.restored > 0`, tampilkan `result.warnings[]` (item trash kembali aktif).
- **Lock 409:** user klik execute dua kali → "Import sedang diproses". FE disable tombol saat `execute.isPending` atau status aktif.
- **Cache expiry 300s:** bila `getPreview`/`execute` setelah expired → 404/400 "kadaluarsa" → FE minta upload ulang.
- **Ownership sesi import (sejak 2026-07-08):** `import_id` terikat ke akun (email) pembuat preview. `getPreview`/`execute`/`getStatus` oleh user lain → 404 identik dengan cache expired. FE tidak perlu behavior baru — alur "404 → upload ulang" yang sudah ada tetap benar.
- **Baris invalid:** `row.errors[]` di tabel preview; worker skip baris invalid (hanya `valid` yang diimport).
- **Round-trip:** file hasil **Export FG** memakai header identik `FG_IMPORT_HEADERS` + kolom SLUG terisi slug asli → langsung upload ke `/import/preview` tanpa edit. Kolom display `STATUS`/`UPDATED BY` diabaikan importer.
- **`status` tidak diimport:** baris baru default `PENDING`; baris ter-update mempertahankan status lama.
- **Setelah completed:** panggil `invalidateFG()` agar list FG refresh. Import tidak punya list sendiri.

---

## 9. Integration-Ready Gate (§C)

| Endpoint           | Doc | BE impl | Diff FE↔BE                | Contract test | Postman | Ready?    |
| ------------------ | --- | ------- | ------------------------- | ------------- | ------- | --------- |
| POST `/preview`    | ✅  | ✅      | 0 (slug menggantikan uid) | ⛔ FE TBD     | ✅      | 🚧 FE TBD |
| GET `/preview/:id` | ✅  | ✅      | 0                         | ⛔ FE TBD     | ✅      | 🚧 FE TBD |
| POST `/execute`    | ✅  | ✅      | 0                         | ⛔ FE TBD     | ✅      | 🚧 FE TBD |
| GET `/status/:id`  | ✅  | ✅      | 0                         | ⛔ FE TBD     | ✅      | 🚧 FE TBD |

> **BE selesai & terverifikasi** (14 test hijau, `tsc` bersih). Ready menunggu Fase FE.

---

## 10. Cross-links

- **BE doc:** [`./README.md`](./README.md)
- **Parent FG:** [`../README.md`](../README.md) · [`../frontend-integration.md`](../frontend-integration.md)
- **Sheet sync:** [`../sheet/frontend-integration.md`](../sheet/frontend-integration.md)
- **Global conventions:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md)
- **Skill:** `frontend-service` · `frontend-query-hooks` · `frontend-dev-flow` · `frontend-testing`
- **Postman:** `Inventory → FG → Import`
- **Outdated reference (superseded):** `_temp/inventory/fg/import/frontend-integration.md`
