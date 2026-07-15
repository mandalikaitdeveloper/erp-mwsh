# RM Import — Frontend Integration Contract

> **Status:** ✅ BE Implemented (2026-07-04). FE: 🚧 Belum diimplementasi.
> **Diff vs BE schema:** empty — schema di bawah adalah verbatim dari implementasi aktual.

---

## 1. BE Schema (Verbatim SSOT)

```ts
// src/modules/application/inventory/rm/import/import.schema.ts

export const RM_IMPORT_HEADERS = {
    slug: "SLUG",
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price: "PRICE",
} as const;

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.input<
    typeof RequestExecuteRMImportSchema
>;

export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.input<typeof ParamRMImportSchema>;

export type RMImportPreviewRow = {
    slug: string | null;
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    price: number;
    errors: string[];
    warnings: string[];
};

export type ResponseRMImportPreviewDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
    rows: RMImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueRMImportDTO = {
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

export type ResponseRMImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

---

## 2. FE Mirror Schema

```ts
// app/src/features/inventory/rm/import/rm-import.schema.ts

import { z } from "zod";

export const RMImportPreviewRowSchema = z.object({
    slug: z.string().nullable(),
    barcode: z.string(),
    name: z.string(),
    category: z.string(),
    unit: z.string(),
    min_buy: z.number(),
    min_stock: z.number(),
    lead_time: z.number(),
    supplier: z.string().nullable(),
    price: z.number(),
    errors: z.array(z.string()),
    warnings: z.array(z.string()),
});
export type RMImportPreviewRow = z.infer<typeof RMImportPreviewRowSchema>;

export const ResponseRMImportPreviewSchema = z.object({
    import_id: z.string().guid(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
    rows: z.array(RMImportPreviewRowSchema),
    createdAt: z.number(),
});
export type ResponseRMImportPreviewDTO = z.infer<
    typeof ResponseRMImportPreviewSchema
>;

export const ResponseEnqueueRMImportSchema = z.object({
    import_id: z.string().guid(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueRMImportDTO = z.infer<
    typeof ResponseEnqueueRMImportSchema
>;

export const ImportJobStateSchema = z.enum([
    "queued",
    "active",
    "completed",
    "failed",
    "delayed",
    "waiting-children",
    "prioritized",
    "unknown",
]);
export type ImportJobState = z.infer<typeof ImportJobStateSchema>;

export const RMImportJobResultSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    created: z.number(),
    updated: z.number(),
    skipped: z.number(),
    restored: z.number(),
    warnings: z.array(z.string()),
});

export const ResponseRMImportStatusSchema = z.object({
    import_id: z.string(),
    state: ImportJobStateSchema,
    progress: z.number(),
    result: RMImportJobResultSchema.optional(),
    failedReason: z.string().optional(),
    attemptsMade: z.number().optional(),
});
export type ResponseRMImportStatusDTO = z.infer<
    typeof ResponseRMImportStatusSchema
>;

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.infer<
    typeof RequestExecuteRMImportSchema
>;
```

**Diff vs BE = empty.**

---

## 3. Endpoint Table

| Method | Path                                              | Request                         | Response                     | Status  |
| ------ | ------------------------------------------------- | ------------------------------- | ---------------------------- | ------- |
| POST   | `/api/app/inventory/rm/import/preview`            | `FormData { file: File }` (CSV) | `ResponseRMImportPreviewDTO` | **201** |
| GET    | `/api/app/inventory/rm/import/preview/:import_id` | —                               | `ResponseRMImportPreviewDTO` | 200     |
| POST   | `/api/app/inventory/rm/import/execute`            | `{ import_id, mode }`           | `ResponseEnqueueRMImportDTO` | **202** |
| GET    | `/api/app/inventory/rm/import/status/:import_id`  | —                               | `ResponseRMImportStatusDTO`  | 200     |

---

## 4. Service Functions

```ts
// app/src/features/inventory/rm/import/rm-import.service.ts

import { apiClient } from "@/lib/api-client";
import {
    ResponseRMImportPreviewSchema,
    ResponseEnqueueRMImportSchema,
    ResponseRMImportStatusSchema,
    type RequestExecuteRMImportDTO,
} from "./rm-import.schema";

export async function uploadRMImportPreview(
    file: File,
): Promise<ResponseRMImportPreviewDTO> {
    const form = new FormData();
    form.append("file", file);
    const res = await apiClient.post("/inventory/rm/import/preview", form);
    return ResponseRMImportPreviewSchema.parse(res.data.data);
}

export async function getRMImportPreview(
    importId: string,
): Promise<ResponseRMImportPreviewDTO> {
    const res = await apiClient.get(`/inventory/rm/import/preview/${importId}`);
    return ResponseRMImportPreviewSchema.parse(res.data.data);
}

export async function executeRMImport(
    body: RequestExecuteRMImportDTO,
): Promise<ResponseEnqueueRMImportDTO> {
    const res = await apiClient.post("/inventory/rm/import/execute", body);
    return ResponseEnqueueRMImportSchema.parse(res.data.data);
}

export async function getRMImportStatus(
    importId: string,
): Promise<ResponseRMImportStatusDTO> {
    const res = await apiClient.get(`/inventory/rm/import/status/${importId}`);
    return ResponseRMImportStatusSchema.parse(res.data.data);
}
```

---

## 5. Hooks

```ts
// app/src/features/inventory/rm/import/hooks/use-rm-import-preview.ts

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadRMImportPreview } from "../rm-import.service";

export function useRMImportPreviewMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (file: File) => uploadRMImportPreview(file),
        onSuccess: (data) => {
            qc.setQueryData(["rm-import-preview", data.import_id], data);
        },
    });
}
```

```ts
// app/src/features/inventory/rm/import/hooks/use-rm-import-execute.ts

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { executeRMImport } from "../rm-import.service";
import type { RequestExecuteRMImportDTO } from "../rm-import.schema";

export function useRMImportExecuteMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestExecuteRMImportDTO) => executeRMImport(body),
        onSuccess: (data) => {
            qc.setQueryData(["rm-import-status", data.import_id], {
                import_id: data.import_id,
                state: "queued",
                progress: 0,
            });
        },
    });
}
```

```ts
// app/src/features/inventory/rm/import/hooks/use-rm-import-status.ts

import { useQuery } from "@tanstack/react-query";
import { getRMImportStatus } from "../rm-import.service";
import type { ImportJobState } from "../rm-import.schema";

const TERMINAL: ImportJobState[] = ["completed", "failed", "unknown"];

export function useRMImportStatus(importId: string | null) {
    return useQuery({
        queryKey: ["rm-import-status", importId],
        queryFn: () => getRMImportStatus(importId!),
        enabled: !!importId,
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            return state && TERMINAL.includes(state) ? false : 1500;
        },
    });
}
```

---

## 6. BE Edge Cases

| Case                                     | Behaviour                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rows[].warnings` non-empty              | Row tetap valid dan akan diproses. Tampilkan sebagai info di tabel preview (kuning/abu-abu)                                                                                                                                                                                            |
| `rows[].errors` non-empty                | Row invalid — worker skip. Tampilkan sebagai error di tabel (merah)                                                                                                                                                                                                                    |
| `slug` diisi dari file export            | Row akan diproses via Phase U (UPDATE by slug). Kosongkan slug untuk force-create                                                                                                                                                                                                      |
| SUPPLIER column = kode (max 15 char)     | Bukan nama supplier. Lookup-only — backend tidak inline-create supplier baru                                                                                                                                                                                                           |
| mode=skip + SLUG row                     | Row dilewati seluruhnya (bukan "create saja")                                                                                                                                                                                                                                          |
| mode=skip + BARCODE baru                 | Tetap di-INSERT                                                                                                                                                                                                                                                                        |
| P2002 per chunk                          | Chunk di-skip → `result.warnings` berisi pesan. Retry import ulang                                                                                                                                                                                                                     |
| `result.warnings` max 100                | Pesan di-cap 100. Jika ada `warnings`, tampilkan notice ke user                                                                                                                                                                                                                        |
| Cache TTL preview                        | 300s — redirect ke step 1 jika 404 saat GET preview                                                                                                                                                                                                                                    |
| Ownership sesi import (sejak 2026-07-08) | `import_id` terikat ke akun (email) yang membuat preview. User lain yang tahu `import_id` (mis. dari activity log) dapat 404 identik dengan cache expired saat `getPreview`/`execute`/`getStatus` — FE tidak perlu behavior baru, alur "404 → upload ulang" yang sudah ada tetap benar |
| Lock TTL                                 | 1800s. 409 ConflictError = import masih berjalan; polling status masih valid                                                                                                                                                                                                           |
| Template CSV                             | Header wajib: `BARCODE, MATERIAL NAME, CATEGORY, UOM`. Header opsional: `SLUG, MOQ, MIN STOCK, LEAD TIME, SUPPLIER, PRICE`. FE generate dari `RM_IMPORT_HEADERS` constant                                                                                                              |

---

## 7. CRUD Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as ImportWizard
    participant Q as useRMImportPreviewMutation
    participant S as useRMImportStatus

    User->>UI: Drop / pilih file CSV
    UI->>Q: mutate(file)
    Q-->>UI: {import_id, rows[], valid, invalid}
    UI->>UI: Tampilkan tabel preview (errors merah, warnings kuning)

    User->>UI: Pilih mode (skip/update) → klik Execute
    UI->>UI: executeRMImport({import_id, mode})
    UI-->>UI: 202 queued → tampilkan progress bar

    loop poll 1.5s
        UI->>S: useRMImportStatus(import_id)
        S-->>UI: {state, progress}
        alt state = completed
            UI->>UI: Tampilkan result: created/updated/skipped/restored/warnings
            UI->>UI: Invalidate query rm-list
        else state = failed
            UI->>UI: Tampilkan failedReason
        end
    end
```

---

## 8. Cross-references

- [BE README](./README.md)
- [RM core frontend-integration](../frontend-integration.md)
- [FG Import frontend-integration](../../fg/import/frontend-integration.md) — referensi pola
- [Global conventions](../../../../CONVENTIONS.md)
