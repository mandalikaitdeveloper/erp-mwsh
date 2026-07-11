# FE Integration Contract: Suppliers Fragrance Import

> **Scope:** BE→FE data contract only.
> **Diff vs BE = empty** — identical types to non-fragrance import.

---

## 1. Schema

FE schema identik dengan [non-fragrance import](../../import/frontend-integration.md#2-fe-mirror-schema).

Location: `app/src/features/suppliers/fragrance/import/supplier-fragrance-import.schema.ts`

```ts
// Re-export dari non-fragrance schema (types identik)
export * from "../../import/supplier-import.schema";
```

---

## 2. Endpoint Table

| # | Method | URL | Content-Type | Status | Auth |
|---|--------|-----|-------------|--------|------|
| 1 | POST | `/api/app/suppliers/fragrance/import/preview` | `multipart/form-data` | 201 | Bearer `supplier:fragrance:read` |
| 2 | GET | `/api/app/suppliers/fragrance/import/preview/:import_id` | — | 200 | Bearer `supplier:fragrance:read` |
| 3 | POST | `/api/app/suppliers/fragrance/import/execute` | `application/json` | 202 | Bearer `supplier:fragrance:create` |
| 4 | GET | `/api/app/suppliers/fragrance/import/status/:import_id` | — | 200 | Bearer `supplier:fragrance:read` |

Response shapes identik dengan non-fragrance — lihat [non-fragrance frontend-integration.md](../../import/frontend-integration.md#3-endpoint-table).

---

## 3. FE Service (full)

Location: `app/src/features/suppliers/fragrance/import/supplier-fragrance-import.service.ts`

```ts
import { apiClient } from "@/lib/api-client";
import type {
    ResponseSupplierImportPreview,
    ResponseEnqueueSupplierImport,
    ResponseSupplierImportStatus,
    RequestSupplierImportExecute,
} from "../../import/supplier-import.schema";

export const supplierFragranceImportService = {
    preview: async (file: File): Promise<ResponseSupplierImportPreview> => {
        const form = new FormData();
        form.append("file", file);
        const res = await apiClient.post("/api/app/suppliers/fragrance/import/preview", form);
        return res.data.data;
    },

    getPreview: async (importId: string): Promise<ResponseSupplierImportPreview> => {
        const res = await apiClient.get(
            `/api/app/suppliers/fragrance/import/preview/${importId}`,
        );
        return res.data.data;
    },

    execute: async (body: RequestSupplierImportExecute): Promise<ResponseEnqueueSupplierImport> => {
        const res = await apiClient.post("/api/app/suppliers/fragrance/import/execute", body);
        return res.data.data;
    },

    getStatus: async (importId: string): Promise<ResponseSupplierImportStatus> => {
        const res = await apiClient.get(
            `/api/app/suppliers/fragrance/import/status/${importId}`,
        );
        return res.data.data;
    },
};
```

---

## 4. Query Hooks (full)

Location: `app/src/features/suppliers/fragrance/import/hooks/`

Struktur hooks identik dengan non-fragrance, ganti:
- queryKey prefix: `"supplier-fragrance-import-*"`
- service: `supplierFragranceImportService`
- list invalidation key: `"supplier-fragrance-list"`

```ts
// useSupplierFragranceImportPreviewMutation.ts
import { useMutation } from "@tanstack/react-query";
import { supplierFragranceImportService } from "../supplier-fragrance-import.service";

export const useSupplierFragranceImportPreviewMutation = () =>
    useMutation({
        mutationFn: (file: File) => supplierFragranceImportService.preview(file),
    });
```

```ts
// useSupplierFragranceImportStatus.ts
import { useQuery } from "@tanstack/react-query";
import { supplierFragranceImportService } from "../supplier-fragrance-import.service";
import type { ImportJobState } from "../../import/supplier-import.schema";

const TERMINAL: ImportJobState[] = ["completed", "failed", "unknown"];

export const useSupplierFragranceImportStatus = (importId: string | null) =>
    useQuery({
        queryKey:  ["supplier-fragrance-import-status", importId ?? ""],
        queryFn:   () => supplierFragranceImportService.getStatus(importId!),
        enabled:   !!importId,
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            return state && TERMINAL.includes(state) ? false : 2000;
        },
    });
```

```ts
// useSupplierFragranceImportExecuteMutation.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supplierFragranceImportService } from "../supplier-fragrance-import.service";
import type { RequestSupplierImportExecute } from "../../import/supplier-import.schema";

export const useSupplierFragranceImportExecuteMutation = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestSupplierImportExecute) =>
            supplierFragranceImportService.execute(body),
        onSuccess: (_data, vars) => {
            void qc.invalidateQueries({
                queryKey: ["supplier-fragrance-import-status", vars.import_id],
            });
        },
    });
};
```

```ts
// useSupplierFragranceImportStatusQueryWrapper.ts
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSupplierFragranceImportStatus } from "./useSupplierFragranceImportStatus";

export const useSupplierFragranceImportStatusQueryWrapper = (importId: string | null) => {
    const qc     = useQueryClient();
    const status = useSupplierFragranceImportStatus(importId);

    useEffect(() => {
        if (status.data?.state === "completed") {
            void qc.invalidateQueries({ queryKey: ["supplier-fragrance-list"] });
        }
    }, [status.data?.state, qc]);

    return status;
};
```

---

## 5. BE Edge Cases

Identik dengan [non-fragrance edge cases](../../import/frontend-integration.md#7-be-edge-cases), kecuali:

| Case | Behavior |
|---|---|
| Phone conflict dari non-fragrance supplier | **Tidak dianggap conflict** — BE hanya cek `is_fragrance=true` di DB |
| Phone conflict dari fragrance supplier lain | Error: `"Nomor telepon ... sudah digunakan supplier fragrance lain"` |

---

## §C. Integration-Ready Gate

- [x] Documented — endpoint table + response shapes di atas
- [x] Diff = 0 — re-uses non-fragrance types; paths and perms correctly substituted
- [ ] Parse test — jalankan setelah BE diimplementasi
- [ ] Postman entry — Suppliers → Fragrance → Import folder
