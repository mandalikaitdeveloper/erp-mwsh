# FE Integration Contract: Suppliers Import (Non-Fragrance)

> **Scope:** BE→FE data contract only. No React/JSX components, no FE tests, no styling.
> **Diff vs BE = empty** — FE schema mirrors BE verbatim.

---

## 1. BE Zod Schema (verbatim)

Source: `src/modules/application/suppliers/import/import.schema.ts`

```ts
// ── Row schema ──────────────────────────────────────────────────────────────
export const SupplierImportRowSchema = z.object({
    SLUG: z.preprocess(sanitizeString, z.string().max(255).optional()),
    CODE: z.preprocess(
        sanitizeString,
        z.string().max(15).toUpperCase().optional(),
    ),
    NAME: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    COUNTRY: z.preprocess(sanitizeString, z.string().max(100).optional()),
    PHONE: z.preprocess(sanitizeString, z.string().max(20).optional()),
    CURRENCY: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]).optional().default("IDR"),
    ),
    SOURCE: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).optional().default("LOCAL"),
    ),
    ADDRESS: z.preprocess(sanitizeString, z.string().optional()),
});

// ── Execute body ────────────────────────────────────────────────────────────
export const RequestSupplierImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});

// ── Response preview meta ───────────────────────────────────────────────────
export const ResponseSupplierImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});

// ── Param ───────────────────────────────────────────────────────────────────
export const ParamSupplierImportSchema = z.object({
    import_id: z.string().min(1),
});
```

---

## 2. FE Mirror Schema

Location: `app/src/features/suppliers/import/supplier-import.schema.ts`

```ts
import { z } from "zod";

// ── Enums (shared types) ────────────────────────────────────────────────────
export const SupplierCurrencySchema = z.enum(["IDR", "USD", "CNY", "EUR"]);
export type SupplierCurrency = z.infer<typeof SupplierCurrencySchema>;

export const SupplierSourceSchema = z.enum(["LOCAL", "IMPORT"]);
export type SupplierSource = z.infer<typeof SupplierSourceSchema>;

export const ImportModeSchema = z.enum(["skip", "update"]);
export type ImportMode = z.infer<typeof ImportModeSchema>;

// ── Preview row (one row in table) ─────────────────────────────────────────
export const SupplierImportPreviewRowSchema = z.object({
    slug: z.string().nullable(),
    code: z.string().nullable(),
    name: z.string(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    currency: SupplierCurrencySchema,
    source: SupplierSourceSchema,
    addresses: z.string().nullable(),
    errors: z.array(z.string()),
});
export type SupplierImportPreviewRow = z.infer<
    typeof SupplierImportPreviewRowSchema
>;

// ── POST /preview response ──────────────────────────────────────────────────
export const ResponseSupplierImportPreviewSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
    rows: z.array(SupplierImportPreviewRowSchema),
    createdAt: z.number(),
});
export type ResponseSupplierImportPreview = z.infer<
    typeof ResponseSupplierImportPreviewSchema
>;

// ── POST /execute body ──────────────────────────────────────────────────────
export const RequestSupplierImportExecuteSchema = z.object({
    import_id: z.string().guid(),
    mode: ImportModeSchema.default("update"),
});
export type RequestSupplierImportExecute = z.input<
    typeof RequestSupplierImportExecuteSchema
>;

// ── POST /execute response ──────────────────────────────────────────────────
export const ResponseEnqueueSupplierImportSchema = z.object({
    import_id: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueSupplierImport = z.infer<
    typeof ResponseEnqueueSupplierImportSchema
>;

// ── GET /status response ────────────────────────────────────────────────────
export const SupplierImportJobResultSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    created: z.number(),
    updated: z.number(),
    skipped: z.number(),
    restored: z.number(),
    warnings: z.array(z.string()),
});
export type SupplierImportJobResult = z.infer<
    typeof SupplierImportJobResultSchema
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

export const ResponseSupplierImportStatusSchema = z.object({
    import_id: z.string(),
    state: ImportJobStateSchema,
    progress: z.number(),
    result: SupplierImportJobResultSchema.optional(),
    failedReason: z.string().optional(),
    attemptsMade: z.number().optional(),
});
export type ResponseSupplierImportStatus = z.infer<
    typeof ResponseSupplierImportStatusSchema
>;
```

**Diff vs BE = empty.** Fields, enums, optional/required, defaults identical.

---

## 3. Endpoint Table

| #   | Method | URL                                            | Content-Type          | Status | Auth                     |
| --- | ------ | ---------------------------------------------- | --------------------- | ------ | ------------------------ |
| 1   | POST   | `/api/app/suppliers/import/preview`            | `multipart/form-data` | 201    | Bearer `supplier:read`   |
| 2   | GET    | `/api/app/suppliers/import/preview/:import_id` | —                     | 200    | Bearer `supplier:read`   |
| 3   | POST   | `/api/app/suppliers/import/execute`            | `application/json`    | 202    | Bearer `supplier:create` |
| 4   | GET    | `/api/app/suppliers/import/status/:import_id`  | —                     | 200    | Bearer `supplier:read`   |

**Request body #3:**

```json
{ "import_id": "uuid", "mode": "update" }
```

**Response #1 (201):**

```json
{
    "status": "success",
    "data": {
        "import_id": "uuid",
        "total": 5,
        "valid": 4,
        "invalid": 1,
        "rows": [
            {
                "slug": "pt-abc-indo",
                "code": null,
                "name": "PT ABC Indo",
                "country": "Indonesia",
                "phone": "0811234567",
                "currency": "IDR",
                "source": "LOCAL",
                "addresses": "Jl. Test 1",
                "errors": []
            }
        ],
        "createdAt": 1751234567890
    }
}
```

**Response #3 (202):**

```json
{
    "status": "success",
    "data": { "import_id": "uuid", "jobId": "uuid", "state": "queued" }
}
```

**Response #4 (200) — completed:**

```json
{
    "status": "success",
    "data": {
        "import_id": "uuid",
        "state": "completed",
        "progress": 100,
        "result": {
            "import_id": "uuid",
            "total": 100,
            "created": 80,
            "updated": 15,
            "skipped": 3,
            "restored": 2,
            "warnings": ["Supplier \"pt-lama\" dipulihkan dari trash"]
        }
    }
}
```

---

## 4. FE Service (full)

Location: `app/src/features/suppliers/import/supplier-import.service.ts`

```ts
import { apiClient } from "@/lib/api-client";
import type {
    ResponseSupplierImportPreview,
    ResponseEnqueueSupplierImport,
    ResponseSupplierImportStatus,
    RequestSupplierImportExecute,
} from "./supplier-import.schema";

export const supplierImportService = {
    /**
     * Upload file, returns preview with per-row validation.
     * Caller builds FormData with key 'file'.
     */
    preview: async (file: File): Promise<ResponseSupplierImportPreview> => {
        const form = new FormData();
        form.append("file", file);
        const res = await apiClient.post(
            "/api/app/suppliers/import/preview",
            form,
        );
        return res.data.data;
    },

    /** Fetch cached preview rows by import_id. */
    getPreview: async (
        importId: string,
    ): Promise<ResponseSupplierImportPreview> => {
        const res = await apiClient.get(
            `/api/app/suppliers/import/preview/${importId}`,
        );
        return res.data.data;
    },

    /** Enqueue import. Returns {state: "queued"} or throws 409/400. */
    execute: async (
        body: RequestSupplierImportExecute,
    ): Promise<ResponseEnqueueSupplierImport> => {
        const res = await apiClient.post(
            "/api/app/suppliers/import/execute",
            body,
        );
        return res.data.data;
    },

    /** Poll job state + progress. */
    getStatus: async (
        importId: string,
    ): Promise<ResponseSupplierImportStatus> => {
        const res = await apiClient.get(
            `/api/app/suppliers/import/status/${importId}`,
        );
        return res.data.data;
    },
};
```

---

## 5. Query Hooks (full)

Location: `app/src/features/suppliers/import/hooks/`

```ts
// useSupplierImportPreview.ts — READ (GET preview by id)
import { useQuery } from "@tanstack/react-query";
import { supplierImportService } from "../supplier-import.service";

export const supplierImportPreviewKey = (importId: string) =>
    ["supplier-import-preview", importId] as const;

export const useSupplierImportPreview = (importId: string | null) =>
    useQuery({
        queryKey: supplierImportPreviewKey(importId ?? ""),
        queryFn: () => supplierImportService.getPreview(importId!),
        enabled: !!importId,
        staleTime: 5 * 60 * 1000, // 5 min (matches Redis TTL)
    });
```

```ts
// useSupplierImportStatus.ts — READ (polling)
import { useQuery } from "@tanstack/react-query";
import { supplierImportService } from "../supplier-import.service";
import type { ImportJobState } from "../supplier-import.schema";

const TERMINAL: ImportJobState[] = ["completed", "failed", "unknown"];

export const supplierImportStatusKey = (importId: string) =>
    ["supplier-import-status", importId] as const;

export const useSupplierImportStatus = (importId: string | null) =>
    useQuery({
        queryKey: supplierImportStatusKey(importId ?? ""),
        queryFn: () => supplierImportService.getStatus(importId!),
        enabled: !!importId,
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            return state && TERMINAL.includes(state) ? false : 2000;
        },
    });
```

```ts
// useSupplierImportPreviewMutation.ts — WRITE (upload)
import { useMutation } from "@tanstack/react-query";
import { supplierImportService } from "../supplier-import.service";

export const useSupplierImportPreviewMutation = () =>
    useMutation({
        mutationFn: (file: File) => supplierImportService.preview(file),
    });
```

```ts
// useSupplierImportExecuteMutation.ts — ACTION (execute + invalidate suppliers list)
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supplierImportService } from "../supplier-import.service";
import type { RequestSupplierImportExecute } from "../supplier-import.schema";

export const useSupplierImportExecuteMutation = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestSupplierImportExecute) =>
            supplierImportService.execute(body),
        onSuccess: (_data, vars) => {
            // Start polling status immediately
            void qc.invalidateQueries({
                queryKey: ["supplier-import-status", vars.import_id],
            });
        },
    });
};
```

```ts
// useSupplierImportStatusQueryWrapper.ts — QueryWrapper (invalidate list on complete)
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSupplierImportStatus } from "./useSupplierImportStatus";

export const useSupplierImportStatusQueryWrapper = (
    importId: string | null,
) => {
    const qc = useQueryClient();
    const status = useSupplierImportStatus(importId);

    useEffect(() => {
        if (status.data?.state === "completed") {
            void qc.invalidateQueries({ queryKey: ["supplier-list"] });
        }
    }, [status.data?.state, qc]);

    return status;
};
```

---

## 6. CRUD Flows

```mermaid
flowchart TD
    A[User pilih file .csv] --> B[useSupplierImportPreviewMutation]
    B -->|201 + rows| C[Tampilkan preview table]
    C -->|valid > 0| D[User pilih mode + confirm]
    D --> E[useSupplierImportExecuteMutation]
    E -->|202 + import_id| F[useSupplierImportStatusQueryWrapper polling]
    F -->|state=active| G[Progress bar]
    F -->|state=completed| H[Tampilkan result + invalidate supplier list]
    F -->|state=failed| I[Tampilkan failedReason]
    E -->|409| J[Toast: import sedang berjalan]
    E -->|400| K[Toast: preview expired]
```

---

## 7. BE Edge Cases

| Case                                     | Behavior                                                                                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SLUG kosong di file                      | Slug di-derive dari `normalizeSlug(NAME)` — tampilkan di preview table                                                                                                       |
| CODE kosong                              | Tampilkan `null` di preview. Auto-generate saat worker execute.                                                                                                              |
| `errors[]` tidak kosong                  | Row invalid — tampilkan di-highlight merah, tidak bisa di-execute                                                                                                            |
| `mode=update` + deleted supplier         | Restored — muncul di `warnings[]` di result                                                                                                                                  |
| `mode=skip` + existing slug              | Masuk ke `skipped` count                                                                                                                                                     |
| `state=failed`                           | Tampilkan `failedReason`. Lock TTL 1800s — tunggu atau refresh import.                                                                                                       |
| Job hilang dari queue                    | getStatus returns 404 (job sudah di-clean dari BullMQ setelah 1 jam)                                                                                                         |
| Double execute                           | Idempoten — jobId = import_id; BullMQ dedupe                                                                                                                                 |
| Preview TTL 5 menit                      | `staleTime: 5 * 60 * 1000` di hook. RE-upload jika expired.                                                                                                                  |
| Ownership sesi import (sejak 2026-07-08) | `import_id` terikat ke akun (email) pembuat preview. `getPreview`/`execute`/`getStatus` oleh user lain → 404 identik dengan cache/job expired. FE tidak perlu behavior baru. |

---

## §C. Integration-Ready Gate

- [x] Documented — request + response schema di atas (verbatim BE Zod + FE mirror)
- [x] Diff = 0 — fields, enums, optional/required, defaults identical BE↔FE
- [ ] Parse test — run `ResponseSupplierImportPreviewSchema.safeParse(realBEResponse)` setelah BE diimplementasi
- [ ] Postman entry — lihat `docs/postman/erp-mandalika.postman_collection.json` → Suppliers → Import
