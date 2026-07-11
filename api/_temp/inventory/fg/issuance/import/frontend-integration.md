# FG Issuance Import — Frontend Integration

> **Single source of truth (BE):** [`api/src/modules/application/inventory/fg/issuance/import/import.schema.ts`](../../../../../../src/modules/application/inventory/fg/issuance/import/import.schema.ts). FE wajib mirror 1:1.

> **Gate §C #2 status (2026-06-03):** BE ✅ implemented (54/54 tests pass — full Prisma ORM, async BullMQ, RBAC via requireRole). FE belum implement — mirror akan diverifikasi saat FE schema file di `app/src/features/inventory/fg/issuance/import/` dibuat.

**Base path FE pakai:** `/api/app/inventory/fg/issuance/import`

**Status BE/FE per endpoint:** lihat [README §3](./README.md#3-endpoint) (BE `✅ Ready` semua 4 endpoint; FE `🚧 TBD`).

---

## §1. DTO yang harus dimirror

| DTO | Pemakaian FE |
|---|---|
| `IssuanceImportRow` | (FE tidak parse CSV langsung — backend handle) |
| `IssuanceImportPreviewRowDTO` | Table row di Preview UI (display errors, qty, product_name dari DB) |
| `RequestExecuteIssuanceImportDTO` | Form execute (month/year/type/mode pickers) |
| `ResponsePreviewIssuanceImportDTO` | Toast/summary setelah upload preview |
| `ResponseGetPreviewIssuanceImportDTO` | Full preview screen state (rows + counts) |
| `ResponseEnqueueIssuanceImportDTO` | Toast setelah execute (jobId untuk poll) |
| `ResponseStatusIssuanceImportDTO` | Progress bar + result display |
| `IssuanceImportJobResult` | Final report (inserted/updated/skipped_* counts + errors sample) |
| `ImportJobStateSchema` | enum state untuk UI badge |
| `IssuanceType` (reuse parent) | Type picker di execute form |

---

## §2. Schema mirror (FE-side)

FE re-deklarasi schema **identik** BE (no auto-convert casing).

```ts
// app/src/features/inventory/fg/issuance/import/import.schema.ts
import { z } from "zod";
import { IssuanceTypeSchema } from "../issuance.schema";   // reuse parent

export const IssuanceImportPreviewRowSchema = z.object({
    row_index: z.number().int(),
    code: z.string(),
    product_name: z.string().nullable(),
    fg_type: z.string().nullable(),
    amount: z.number().int().nonnegative(),
    errors: z.array(z.string()),
});
export type IssuanceImportPreviewRowDTO = z.infer<typeof IssuanceImportPreviewRowSchema>;

export const RequestExecuteIssuanceImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib diisi"),
    year: z.number().int().min(2020).max(2099),
    month: z.number().int().min(1).max(12),
    type: IssuanceTypeSchema.default("ALL"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteIssuanceImportDTO = z.infer<typeof RequestExecuteIssuanceImportSchema>;

export const ResponsePreviewIssuanceImportSchema = z.object({
    import_id: z.string(),
    total: z.number().int().nonnegative(),
    valid: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
});
export type ResponsePreviewIssuanceImportDTO = z.infer<typeof ResponsePreviewIssuanceImportSchema>;

export const ResponseGetPreviewIssuanceImportSchema = ResponsePreviewIssuanceImportSchema.extend({
    createdAt: z.number().int(),
    rows: z.array(IssuanceImportPreviewRowSchema),
});
export type ResponseGetPreviewIssuanceImportDTO = z.infer<typeof ResponseGetPreviewIssuanceImportSchema>;

export const ResponseEnqueueIssuanceImportSchema = z.object({
    import_id: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueIssuanceImportDTO = z.infer<typeof ResponseEnqueueIssuanceImportSchema>;

export const IssuanceImportJobResultSchema = z.object({
    total: z.number().int().nonnegative(),
    inserted: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    skipped_existing: z.number().int().nonnegative(),
    skipped_locked: z.number().int().nonnegative(),
    skipped_invalid: z.number().int().nonnegative(),
    errors: z.array(z.object({
        code: z.string(),
        message: z.string(),
    })).optional(),
});
export type IssuanceImportJobResult = z.infer<typeof IssuanceImportJobResultSchema>;

export const ImportJobStateSchema = z.enum([
    "waiting", "active", "completed", "failed", "delayed", "queued", "unknown",
]);
export type ImportJobState = z.infer<typeof ImportJobStateSchema>;

export const ResponseStatusIssuanceImportSchema = z.object({
    import_id: z.string(),
    jobId: z.string().nullable(),
    state: ImportJobStateSchema,
    progress: z.number().int().min(0).max(100),
    result: IssuanceImportJobResultSchema.optional(),
    failedReason: z.string().nullable().optional(),
});
export type ResponseStatusIssuanceImportDTO = z.infer<typeof ResponseStatusIssuanceImportSchema>;
```

---

## §3. Service layer — FULL CODE

```ts
// app/src/features/inventory/fg/issuance/import/import.service.ts
import { apiClient } from "@/shared/api/client";
import type {
    RequestExecuteIssuanceImportDTO,
    ResponseEnqueueIssuanceImportDTO,
    ResponseGetPreviewIssuanceImportDTO,
    ResponsePreviewIssuanceImportDTO,
    ResponseStatusIssuanceImportDTO,
} from "./import.schema";

const BASE = "/api/app/inventory/fg/issuance/import";

export async function previewIssuanceImport(file: File): Promise<ResponsePreviewIssuanceImportDTO> {
    const form = new FormData();
    form.append("file", file);
    const { data } = await apiClient.post<{ data: ResponsePreviewIssuanceImportDTO }>(
        `${BASE}/preview`,
        form,
        { headers: { "Content-Type": "multipart/form-data" } },
    );
    return data.data;
}

export async function getPreviewIssuanceImport(
    import_id: string,
): Promise<ResponseGetPreviewIssuanceImportDTO> {
    const { data } = await apiClient.get<{ data: ResponseGetPreviewIssuanceImportDTO }>(
        `${BASE}/preview/${encodeURIComponent(import_id)}`,
    );
    return data.data;
}

export async function executeIssuanceImport(
    body: RequestExecuteIssuanceImportDTO,
): Promise<ResponseEnqueueIssuanceImportDTO> {
    const { data } = await apiClient.post<{ data: ResponseEnqueueIssuanceImportDTO }>(
        `${BASE}/execute`,
        body,
    );
    return data.data;
}

export async function getStatusIssuanceImport(
    import_id: string,
): Promise<ResponseStatusIssuanceImportDTO> {
    const { data } = await apiClient.get<{ data: ResponseStatusIssuanceImportDTO }>(
        `${BASE}/status/${encodeURIComponent(import_id)}`,
    );
    return data.data;
}
```

---

## §4. Query keys & queryOptions

```ts
// app/src/features/inventory/fg/issuance/import/import.keys.ts
import { queryOptions } from "@tanstack/react-query";
import { getPreviewIssuanceImport, getStatusIssuanceImport } from "./import.service";

export const issuanceImportKeys = {
    all:     ["inventory.transaction.issuance.import"] as const,
    preview: (id: string) => [...issuanceImportKeys.all, "preview", id] as const,
    status:  (id: string) => [...issuanceImportKeys.all, "status", id] as const,
};

export const previewIssuanceImportQueryOptions = (import_id: string) =>
    queryOptions({
        queryKey: issuanceImportKeys.preview(import_id),
        queryFn:  () => getPreviewIssuanceImport(import_id),
        enabled:  Boolean(import_id),
    });

export const statusIssuanceImportQueryOptions = (import_id: string) =>
    queryOptions({
        queryKey: issuanceImportKeys.status(import_id),
        queryFn:  () => getStatusIssuanceImport(import_id),
        enabled:  Boolean(import_id),
        refetchInterval: (q) => {
            const state = q.state.data?.state;
            // Poll setiap 2s saat job belum final
            return state === "waiting" || state === "active" || state === "delayed" ? 2000 : false;
        },
    });
```

---

## §5. Hooks — 5-split pattern (FULL CODE)

### §5.1 READ — `useIssuanceImportPreview`, `useIssuanceImportStatus`

```ts
// app/src/features/inventory/fg/issuance/import/hooks/use-import-read.ts
import { useSuspenseQuery } from "@tanstack/react-query";
import {
    previewIssuanceImportQueryOptions,
    statusIssuanceImportQueryOptions,
} from "../import.keys";

export function useIssuanceImportPreview(import_id: string) {
    return useSuspenseQuery(previewIssuanceImportQueryOptions(import_id));
}

export function useIssuanceImportStatus(import_id: string) {
    return useSuspenseQuery(statusIssuanceImportQueryOptions(import_id));
}
```

### §5.2 WRITE — `useUploadIssuanceImport`

```ts
// app/src/features/inventory/fg/issuance/import/hooks/use-import-write.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { previewIssuanceImport } from "../import.service";
import { issuanceImportKeys } from "../import.keys";

export function useUploadIssuanceImport() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (file: File) => previewIssuanceImport(file),
        onSuccess: async (data) => {
            // Pre-warm preview query untuk navigasi cepat ke preview screen
            await qc.invalidateQueries({ queryKey: issuanceImportKeys.preview(data.import_id) });
        },
    });
}
```

### §5.3 ACTION — `useExecuteIssuanceImport`

```ts
// app/src/features/inventory/fg/issuance/import/hooks/use-import-action.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { executeIssuanceImport } from "../import.service";
import { issuanceImportKeys } from "../import.keys";
import { issuanceKeys } from "../../issuance.keys";   // parent
import type { RequestExecuteIssuanceImportDTO } from "../import.schema";

export function useExecuteIssuanceImport() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestExecuteIssuanceImportDTO) => executeIssuanceImport(body),
        onSuccess: async (data) => {
            // Start polling status
            await qc.invalidateQueries({ queryKey: issuanceImportKeys.status(data.import_id) });
            // Invalidate parent Issuance list/rekap (data berubah setelah worker selesai)
            await qc.invalidateQueries({ queryKey: issuanceKeys.all });
        },
    });
}
```

### §5.4 TableState — `useIssuanceImportRouter` (URL state for import_id)

```ts
// app/src/features/inventory/fg/issuance/import/hooks/use-import-router.ts
import { useNavigate, useSearch } from "@tanstack/react-router";

type ImportRouterSearch = { import_id?: string; tab?: "upload" | "preview" | "result" };

export function useIssuanceImportRouter() {
    const search = useSearch({ from: "/_app/inventory/fg/issuance/import/" }) as ImportRouterSearch;
    const navigate = useNavigate({ from: "/_app/inventory/fg/issuance/import/" });
    return {
        state: search,
        gotoPreview: (id: string) => navigate({ search: { import_id: id, tab: "preview" } }),
        gotoResult:  (id: string) => navigate({ search: { import_id: id, tab: "result" } }),
        gotoUpload:  () => navigate({ search: { tab: "upload" } }),
    };
}
```

### §5.5 QueryWrapper

```tsx
// app/src/features/inventory/fg/issuance/import/hooks/IssuanceImportQueryWrapper.tsx
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { ImportSkeleton } from "../components/ImportSkeleton";
import { ImportErrorFallback } from "../components/ImportErrorFallback";

export function IssuanceImportQueryWrapper({ children }: { children: ReactNode }) {
    return (
        <ErrorBoundary FallbackComponent={ImportErrorFallback}>
            <Suspense fallback={<ImportSkeleton />}>{children}</Suspense>
        </ErrorBoundary>
    );
}
```

---

## §6. Flow per use case (Mermaid)

### §6.1 Upload + Preview

```mermaid
sequenceDiagram
    participant U  as Admin
    participant FU as UploadDropzone (FE)
    participant H  as useUploadIssuanceImport
    participant S  as import.service.ts (FE)
    participant BE as POST /api/app/inventory/fg/issuance/import/preview
    participant R  as Redis cache

    U->>FU: Drop CSV file
    FU->>H: mutate(file)
    H->>S: previewIssuanceImport(file)
    S->>BE: POST multipart file
    BE->>BE: ParseCSV + Zod row schema + batch findMany FG
    BE->>R: SAVE issuance:import:{uuid}
    BE-->>S: 201 { import_id, total, valid, invalid }
    S-->>H: data
    H-->>FU: success → navigate(preview screen)
```

### §6.2 Get Preview (table display)

```mermaid
sequenceDiagram
    participant U  as Admin
    participant PV as PreviewScreen (FE)
    participant H  as useIssuanceImportPreview
    participant S  as import.service.ts
    participant BE as GET /preview/:import_id
    participant R  as Redis cache

    PV->>H: query(import_id)
    H->>S: getPreviewIssuanceImport(import_id)
    S->>BE: GET /preview/{import_id}
    BE->>R: GET issuance:import:{import_id}
    BE-->>S: 200 { rows, counts, createdAt }
    S-->>H: data
    H-->>PV: render table dgn errors per row
```

### §6.3 Execute + Poll status

```mermaid
sequenceDiagram
    participant U  as Admin
    participant EX as ExecuteDialog (FE)
    participant HA as useExecuteIssuanceImport
    participant HS as useIssuanceImportStatus (refetch 2s)
    participant S  as import.service.ts
    participant BE as POST /execute & GET /status/:id
    participant Q  as BullMQ
    participant W  as Worker

    U->>EX: Pilih month/year/type/mode → Submit
    EX->>HA: mutate({import_id, year, month, type, mode})
    HA->>S: executeIssuanceImport(body)
    S->>BE: POST /execute
    BE->>BE: cutover I1/I2/I3 + lock Redis SET NX
    BE->>Q: queue.add(import job)
    BE-->>S: 202 { jobId, state:"queued" }
    S-->>HA: data
    HA->>HS: invalidate status query

    Note over W,Q: Worker pick job (async)
    W->>W: Re-fetch FG + existing + bucket + chunked upsert

    loop Polling 2s
        HS->>BE: GET /status/{import_id}
        BE->>Q: queue.getJob(jobId) + state + progress
        BE-->>HS: 200 { state, progress, result? }
        alt state ∈ {waiting, active, delayed}
            HS->>HS: refetch in 2s
        else state = completed
            HS->>HS: stop polling
        end
    end
```

---

## §7. Edge cases dari BE (yang harus di-handle FE)

| Skenario | BE behavior | FE handling |
|---|---|---|
| File > 5000 rows | 413 `File melebihi batas maksimum 5000 baris` | Drag-drop validate file size pre-upload; toast 413 jika lolos |
| MIME bukan csv/xlsx | 415 | Accept filter pada `<input type="file" accept=".csv,.xlsx">` |
| Periode legacy + type=OFFLINE | 400 I1 | Execute form: kalau `(year*12+month) ≤ 24318` → disable channel options, force `type=ALL` |
| Periode channeled + type=ALL | 400 I2 | Form: kalau `(year*12+month) > 24318` → disable `ALL` option |
| Periode > current+1 bulan | 400 I3 | Date picker max = `currentMonth + 1` |
| Cache state ≠ preview | 400 `sudah dieksekusi atau sedang diproses` | UI tampilkan status, disable execute button kalau sudah executed |
| Tidak ada baris valid | 400 `Tidak ada baris valid` | Preview screen: disable execute button kalau `valid === 0`; tampilkan summary errors |
| Non-admin POST /execute | 403 `Akses ditolak. Role admin diperlukan.` | Hide execute button untuk non-admin user (`useAuth().user.role`); 403 fallback toast |
| Concurrent execute | 409 `sedang diproses` | Disable button setelah submit; status polling akan trigger UI update |
| import_id tidak ada | 404 | Redirect ke upload screen + toast "Session kadaluarsa" |
| Worker fail | state="failed" + failedReason | Tampilkan error reason + retry/upload-ulang button |
| Worker progress | progress 0-100% per chunk | Progress bar smooth dgn updateProgress events |
| Result `skipped_locked > 0` | result includes count | Banner "5 row di-skip karena locked. Admin harus unlock dulu." |
| Result `skipped_invalid > 0` + errors[] | sample errors (cap 100) | Collapsible error list tampilkan code + message |

---

## §8. Cross-link

- [`./README.md`](./README.md) — BE scope contract.
- [`./TODO.md`](./TODO.md) — checklist Fase 0-7.
- [`../README.md`](../README.md) — Parent Issuance scope (manual entry).
- [`../../README.md`](../../README.md) — Transaction concept group.
- [Spec design](../../../../../superpowers/specs/2026-06-03-fg-issuance-import-design.md).
- [`api/docs/AUTH.md`](../../../../../AUTH.md) — Bearer PASETO + RBAC (saat lengkap).
- Pattern reference FE: `app/src/features/inventory/fg/import/` (jika sudah ada).
- Postman: folder `Inventory → Transaction → Issuance → Import` (4 items).
