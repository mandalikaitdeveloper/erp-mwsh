# Outlet / Import — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Import (async wizard): schema mirror, endpoint, service, hooks wizard, flow. Komponen/JSX (dropzone, tabel preview, progress bar, pilihan mode) → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/outlet/import/` ✅ · **FE**: `app/src/features/master/outlet/import/` · route entry `app/src/app/(application)/master/outlet/import/`
**Endpoint base**: `/api/app/outlet/import` · **Status FE**: 🚧 TBD

Import massal outlet (CSV/XLSX) — **async wizard long-format**: upload→preview (grouped by CODE)→review→execute→poll. Bukan CRUD; **hook 5-split standar tidak berlaku** → hook khusus wizard (READ status polling + ACTION preview/execute). Dependencies: BE [`./README.md`](./README.md), global [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md)/[`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)/[`../../../AUTH.md`](../../../AUTH.md).

---

## 1. Schema BE (verbatim)

Langsung dari `api/src/modules/application/outlet/import/import.schema.ts`:

```ts
import { z } from "zod";
import { OutletType } from "../../../../generated/prisma/enums.js";

const sanitizeString = (val: unknown): string | undefined => {
    if (val === null || val === undefined) return undefined;
    const str = String(val).trim();
    return str === "" ? undefined : str;
};

export const OUTLET_IMPORT_HEADERS = {
    code: "CODE",
    name: "NAME",
    type: "TYPE",
    phone: "PHONE",
    supplyCode: "SUPPLY_WAREHOUSE_CODE",
} as const;

export const OutletImportRowSchema = z.object({
    [OUTLET_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "CODE wajib diisi")
        .max(50, "CODE maksimal 50 karakter")
        .regex(/^\S+$/, "CODE tidak boleh mengandung spasi"),
    [OUTLET_IMPORT_HEADERS.name]: z.preprocess(
        sanitizeString,
        z.string().min(2, "NAME minimal 2 karakter").max(100).optional(),
    ),
    [OUTLET_IMPORT_HEADERS.type]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [OUTLET_IMPORT_HEADERS.phone]: z.preprocess(
        sanitizeString,
        z.string().max(20, "PHONE maksimal 20 karakter").optional(),
    ),
    [OUTLET_IMPORT_HEADERS.supplyCode]: z
        .string()
        .min(1, "SUPPLY_WAREHOUSE_CODE wajib diisi")
        .max(50, "SUPPLY_WAREHOUSE_CODE maksimal 50 karakter"),
});

export const RequestExecuteOutletImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});

export type OutletImportRow = z.infer<typeof OutletImportRowSchema>;
export type RequestExecuteOutletImportDTO = z.infer<
    typeof RequestExecuteOutletImportSchema
>;
export type OutletImportMode = "skip" | "update";

export type OutletImportPreviewDTO = {
    code: string;
    name: string;
    type: OutletType;
    phone: string | null;
    supply_warehouse_codes: string[]; // urut by priority
    errors: string[]; // non-empty = invalid
};

export type ResponseOutletImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseEnqueueOutletImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type OutletImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type OutletImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseOutletImportStatusDTO = {
    import_id: string;
    state: OutletImportJobState;
    progress: number;
    result?: OutletImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

**Diff vs BE**: `RequestExecuteOutletImportSchema` mirror 1:1 (`mode` default `update`); `OutletType` dari `@/shared/types`. Tipe response = mirror manual (tidak ada Zod parse balik selain polling `state`).

---

## 2. FE Schema Mirror

**File**: `app/src/features/master/outlet/import/outlet-import.schema.ts` 🚧 TBD

```ts
// app/src/features/master/outlet/import/outlet-import.schema.ts (planned)
import { z } from "zod";
import { OutletType } from "@/shared/types";

export const RequestExecuteOutletImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteOutletImportDTO = z.infer<
    typeof RequestExecuteOutletImportSchema
>;
export type OutletImportMode = "skip" | "update";

// Response types — mirror manual (tidak ada Zod parse balik di FE selain validasi status)
export type OutletImportPreviewRow = {
    code: string;
    name: string;
    type: OutletType;
    phone: string | null;
    supply_warehouse_codes: string[];
    errors: string[];
};
export type ResponseOutletImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseOutletImportPreview = ResponseOutletImport & {
    rows: OutletImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueOutletImport = {
    import_id: string;
    jobId: string;
    state: "queued";
};
export type OutletImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type OutletImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};
export type ResponseOutletImportStatus = {
    import_id: string;
    state: OutletImportJobState;
    progress: number;
    result?: OutletImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

**Diff vs BE = 0** (status 🚧 TBD sampai FE diimplementasi).

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/outlet/import`.

| #   | Method | Path                  | Body / Query                                | Response (status)                       |
| :-- | :----- | :-------------------- | :------------------------------------------ | :-------------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX, field `file`)   | `ResponseOutletImport` (**201**)        |
| 2   | GET    | `/preview/:import_id` | —                                           | `ResponseOutletImportPreview` (**200**) |
| 3   | POST   | `/execute`            | `{ import_id, mode? }` (`application/json`) | `ResponseEnqueueOutletImport` (**202**) |
| 4   | GET    | `/status/:import_id`  | —                                           | `ResponseOutletImportStatus` (**200**)  |

**Header**: `Authorization: Bearer <accessToken>`. Preview = `multipart/form-data` (field `file`); execute = `application/json`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/master/outlet/import/outlet-import.service.ts` 🚧 TBD

```ts
import { api } from "@/shared/lib/api";
import type {
    ResponseOutletImport,
    ResponseOutletImportPreview,
    ResponseEnqueueOutletImport,
    ResponseOutletImportStatus,
    OutletImportMode,
} from "./outlet-import.schema";

const BASE = "/outlet/import";

// Upload multipart: JANGAN set Content-Type manual (browser set boundary otomatis).
export const previewOutletImport = (
    file: File,
): Promise<ResponseOutletImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return api.post(`${BASE}/preview`, { body: fd });
};

export const getOutletImportPreview = (
    importId: string,
): Promise<ResponseOutletImportPreview> =>
    api.get(`${BASE}/preview/${importId}`);

export const executeOutletImport = (
    importId: string,
    mode: OutletImportMode = "update",
): Promise<ResponseEnqueueOutletImport> =>
    api.post(`${BASE}/execute`, { json: { import_id: importId, mode } });

export const getOutletImportStatus = (
    importId: string,
): Promise<ResponseOutletImportStatus> => api.get(`${BASE}/status/${importId}`);
```

**Aturan**: fungsi terekspor; `import * as outletImportService from "./outlet-import.service"`. Upload pakai `FormData` (bukan `json`). `executeOutletImport` kirim `mode` (default `update`).

---

## 5. queryOptions Factory + polling

**File**: `app/src/features/master/outlet/import/outlet-import.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as outletImportService from "./outlet-import.service";

const TERMINAL = new Set(["completed", "failed"]);

export const outletImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: ["master.outlet.import", "preview", importId],
            queryFn: () => outletImportService.getOutletImportPreview(importId),
            enabled: !!importId,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: ["master.outlet.import", "status", importId],
            queryFn: () => outletImportService.getOutletImportStatus(importId),
            enabled: !!importId,
            // poll tiap 1.5s sampai state terminal (completed/failed)
            refetchInterval: (q) =>
                q.state.data && TERMINAL.has(q.state.data.state) ? false : 1500,
        }),
};
```

`outletImportStatusOptions(importId)` = `outletImportQueries.status(importId)`. Polling berhenti otomatis saat `state` masuk `TERMINAL` set.

---

## 6. Hooks — Wizard (READ status / ACTION preview+execute)

> **Catatan:** scope async → bukan CRUD 5-split. Hook yang relevan: **ACTION** (`preview`, `execute` mutation) + **READ** (`getPreview`, `status` polling). WRITE/TableState/QueryWrapper standar **N/A**.

**File**: `app/src/features/master/outlet/import/use-outlet-import.ts` 🚧 TBD

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/shared/lib/api";
import { outletImportQueries } from "./outlet-import.queries";
import * as outletImportService from "./outlet-import.service";
import type {
    ResponseOutletImport,
    ResponseEnqueueOutletImport,
    OutletImportMode,
} from "./outlet-import.schema";

// 6.1 ACTION — upload preview
export function useOutletImportPreviewMutation() {
    const setNotif = useSetAtom(notificationAtom);
    return useMutation<ResponseOutletImport, ApiClientError, File>({
        mutationKey: ["master.outlet.import", "preview"],
        mutationFn: (file) => outletImportService.previewOutletImport(file),
        onSuccess: (r) =>
            setNotif({
                title: "Preview Import",
                message: `${r.valid}/${r.total} outlet valid`,
            }),
    });
}

// 6.2 READ — preview rows ter-cache (tinjau sebelum execute)
export function useOutletImportPreviewQuery(importId: string) {
    return useQuery(outletImportQueries.preview(importId));
}

// 6.3 ACTION — enqueue execute (long-format)
export function useExecuteOutletImportMutation() {
    const setNotif = useSetAtom(notificationAtom);
    return useMutation<
        ResponseEnqueueOutletImport,
        ApiClientError,
        { importId: string; mode: OutletImportMode }
    >({
        mutationKey: ["master.outlet.import", "execute"],
        mutationFn: ({ importId, mode }) =>
            outletImportService.executeOutletImport(importId, mode),
        onSuccess: () =>
            setNotif({
                title: "Import",
                message: "Import outlet diproses di latar belakang",
            }),
    });
}

// 6.4 READ — polling status; saat completed, invalidate outlet queries
export function useOutletImportStatus(importId: string) {
    const qc = useQueryClient();
    const q = useQuery(outletImportQueries.status(importId));
    const done = q.data?.state === "completed";
    // Panggil di useEffect komponen saat `done` true:
    //   qc.invalidateQueries({ queryKey: ["outlet"] });
    //   qc.invalidateQueries({ queryKey: ["master.outlet"] });
    return {
        ...q,
        done,
        failed: q.data?.state === "failed",
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
        invalidateOutlet: () => {
            qc.invalidateQueries({ queryKey: ["outlet"] });
            qc.invalidateQueries({ queryKey: ["master.outlet"] });
        },
    };
}
```

> Setelah `status.state === "completed"`, komponen panggil `invalidateOutlet()` agar list outlet (`["outlet"]` & `["master.outlet"]`) refetch. Tampilkan ringkasan `result` (`created/updated/skipped/restored`) + `warnings[]`.

---

## 7. End-to-End Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Wizard
    participant H as useOutletImport*
    participant S as outletImportService
    participant BE as Backend
    participant W as Worker

    U->>UI: pilih file CSV/XLSX → Upload
    UI->>H: useOutletImportPreviewMutation.mutate(file)
    H->>S: previewOutletImport(file) [FormData]
    S->>BE: POST /preview → 201 {import_id,valid,invalid}
    UI->>H: useOutletImportPreviewQuery(import_id)
    H->>BE: GET /preview/:id → {rows[]} (tinjau errors per group)
    U->>UI: review tabel (group by CODE, errors merah)
    U->>UI: pilih mode (skip/update) → Konfirmasi → Execute
    UI->>H: useExecuteOutletImportMutation.mutate({importId, mode})
    H->>S: executeOutletImport(importId, mode)
    S->>BE: POST /execute → 202 {jobId,state:"queued"}
    loop poll 1.5s (refetchInterval)
        UI->>H: useOutletImportStatus(import_id)
        H->>BE: GET /status/:id → {state,progress,result?}
    end
    Note over BE,W: worker proses async (bulk upsert StockLocation+Outlet+junction)
    BE-->>UI: state="completed" {created,updated,skipped,restored,warnings}
    UI->>H: invalidateOutlet() → invalidate ["outlet"] & ["master.outlet"]
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Long-format grouping**: 1 outlet = N baris. Metadata (NAME/TYPE/PHONE) dari baris pertama; baris lanjut dengan nilai beda → error per baris di group. FE tampilkan errors grouped per outlet CODE di tabel review.
- **CODE collision dengan Warehouse**: preview mendeteksi CODE yang sudah dipakai `StockLocation.kind=WAREHOUSE` → error group, ditampilkan merah. User harus ganti CODE sebelum re-upload.
- **Multipart upload**: kirim `FormData` field `file`; jangan set `Content-Type` manual (browser set boundary). CSV/XLSX, max 10MB / 5000 baris (413 bila lewat).
- **Async**: `execute` → 202 (belum selesai). Wajib polling `status` sampai `completed`/`failed`. Progress 0–100.
- **Mode skip/update**: FE tampilkan radio/toggle sebelum execute. `update` (default) = timpa existing + junction replace + restore trash; `skip` = lewati outlet existing (lihat `result.skipped`).
- **Restore-from-trash warning**: bila `result.restored > 0`, tampilkan `result.warnings[]` agar user sadar outlet trash kembali aktif.
- **Lock 409**: bila user klik execute dua kali → "Import sedang diproses". FE disable tombol saat `execute.isPending` / status aktif.
- **Cache expiry**: preview TTL 300s; bila `getPreview`/`execute` setelah expired → 404/400 "kadaluarsa" → FE minta upload ulang.
- **Max 20 supplies/outlet**: validasi di preview per group. FE tampilkan jumlah supply di tabel review.
- **Baris invalid**: `rows[].errors[]` ditampilkan di tabel preview per group; worker melewati group invalid (hanya `valid` yang diimport).
- **Setelah completed**: invalidate `["outlet"]` & `["master.outlet"]` agar list outlet refresh.

---

## 9. Integration-ready gate (§C)

| Endpoint           | Documented | Diff FE↔BE | Parse-test | Postman |  Ready?   |
| :----------------- | :--------: | :--------: | :--------: | :-----: | :-------: |
| POST `/preview`    |     ✅     |   🚧 TBD   |   🚧 TBD   | 🚧 TBD  | 🚧 FE TBD |
| GET `/preview/:id` |     ✅     |   🚧 TBD   |   🚧 TBD   | 🚧 TBD  | 🚧 FE TBD |
| POST `/execute`    |     ✅     |   🚧 TBD   |   🚧 TBD   | 🚧 TBD  | 🚧 FE TBD |
| GET `/status/:id`  |     ✅     |   🚧 TBD   |   🚧 TBD   | 🚧 TBD  | 🚧 FE TBD |

> **BE selesai & terverifikasi** (test hijau, `tsc` bersih). Ready menunggu Fase FE (mirror schema + service + hooks + wizard).

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md) · TODO: [`./TODO.md`](./TODO.md)
- Parent Outlet FE: [`../frontend-integration.md`](../frontend-integration.md)
- Master outlet: [`../../master/outlet/frontend-integration.md`](../../master/outlet/frontend-integration.md)
- SOP acuan (FG import): [`../../inventory/fg/import/frontend-integration.md`](../../inventory/fg/import/frontend-integration.md)
- Global: [`../../../AUTH.md`](../../../AUTH.md) · [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)
- Spec: [`../../../superpowers/specs/2026-05-29-outlet-import-design.md`](../../../superpowers/specs/2026-05-29-outlet-import-design.md)
- Skill: `frontend-dev-flow` (dropzone/preview table/progress/mode toggle) · `frontend-query-hooks` · `frontend-service` · `frontend-testing`
- Postman: `Outlet → Import`.
