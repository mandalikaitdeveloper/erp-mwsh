# RM Sheet Sync — Frontend Integration

> BE→FE contract. Diff vs BE = empty (all fields match verbatim).
> Global conventions: [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)

---

## BE Zod Schemas (verbatim)

```ts
// src/modules/application/inventory/rm/sheet/sheet.schema.ts

export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});

// Response types (TS-only on BE — mirror with z.object on FE)
// ResponseEnqueueRMSheetSyncDTO
// ResponseResyncFailedRMSheetDTO
// ResponseResyncAllRMSheetDTO
// ResponseRMSheetResyncAllStatusDTO
```

---

## FE Mirror Schemas

```ts
// app/src/features/inventory/rm/sheet/sheet.schema.ts

import { z } from "zod";

export const ResyncRMSheetResSchema = z.object({
    rawMaterialId: z.string(),
    jobId:         z.string(),
    state:         z.literal("queued"),
});
export type ResyncRMSheetResDTO = z.infer<typeof ResyncRMSheetResSchema>;

export const ResyncFailedRMSheetResSchema = z.object({
    enqueued: z.number(),
    total:    z.number(),
});
export type ResyncFailedRMSheetResDTO = z.infer<typeof ResyncFailedRMSheetResSchema>;

export const ResyncAllRMSheetResSchema = z.object({
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResyncAllRMSheetResDTO = z.infer<typeof ResyncAllRMSheetResSchema>;

export const RMSheetResyncStateSchema = z.enum([
    "queued", "active", "completed", "failed",
    "delayed", "waiting-children", "prioritized", "unknown",
]);
export type RMSheetResyncState = z.infer<typeof RMSheetResyncStateSchema>;

export const ResyncAllRMSheetStatusResSchema = z.object({
    jobId:   z.string(),
    state:   RMSheetResyncStateSchema,
    synced:  z.number(),
    total:   z.number(),
    percent: z.number(),
});
export type ResyncAllRMSheetStatusResDTO = z.infer<typeof ResyncAllRMSheetStatusResSchema>;
```

---

## Endpoint Table

| Method | Path | Auth | 202 body | Errors |
|---|---|---|---|---|
| `POST` | `/api/app/inventory/rm/sheet/resync/:slug` | `inventory:rm:write` | `ResyncRMSheetResDTO` | 404 RM not found, 503 disabled |
| `POST` | `/api/app/inventory/rm/sheet/resync-failed` | `inventory:rm:write` | `ResyncFailedRMSheetResDTO` | 503 disabled |
| `POST` | `/api/app/inventory/rm/sheet/resync-all` | `inventory:rm:write` | `ResyncAllRMSheetResDTO` | 409 running, 503 disabled |
| `GET` | `/api/app/inventory/rm/sheet/resync-all/status` | `inventory:rm:read` | `ResyncAllRMSheetStatusResDTO` | 404 job not found |

---

## Service Functions

```ts
// app/src/features/inventory/rm/sheet/sheet.service.ts

import type {
    ResyncRMSheetResDTO,
    ResyncFailedRMSheetResDTO,
    ResyncAllRMSheetResDTO,
    ResyncAllRMSheetStatusResDTO,
} from "./sheet.schema";
import { apiClient } from "@/lib/api-client";

export async function resyncRMSheet(slug: string): Promise<ResyncRMSheetResDTO> {
    const res = await apiClient.post(`/api/app/inventory/rm/sheet/resync/${slug}`);
    return res.data.data as ResyncRMSheetResDTO;
}

export async function resyncFailedRMSheet(): Promise<ResyncFailedRMSheetResDTO> {
    const res = await apiClient.post("/api/app/inventory/rm/sheet/resync-failed");
    return res.data.data as ResyncFailedRMSheetResDTO;
}

export async function resyncAllRMSheet(): Promise<ResyncAllRMSheetResDTO> {
    const res = await apiClient.post("/api/app/inventory/rm/sheet/resync-all");
    return res.data.data as ResyncAllRMSheetResDTO;
}

export async function getRMSheetResyncAllStatus(): Promise<ResyncAllRMSheetStatusResDTO> {
    const res = await apiClient.get("/api/app/inventory/rm/sheet/resync-all/status");
    return res.data.data as ResyncAllRMSheetStatusResDTO;
}
```

---

## Query Hooks

```ts
// app/src/features/inventory/rm/sheet/sheet.hooks.ts

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    resyncRMSheet,
    resyncFailedRMSheet,
    resyncAllRMSheet,
    getRMSheetResyncAllStatus,
} from "./sheet.service";

export const rmSheetKeys = {
    resyncAllStatus: ["rm-sheet", "resync-all", "status"] as const,
};

// WRITE — resync one RM
export function useResyncRMSheet() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => resyncRMSheet(slug),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["rm-list"] });
        },
    });
}

// WRITE — resync failed
export function useResyncFailedRMSheet() {
    return useMutation({
        mutationFn: resyncFailedRMSheet,
    });
}

// ACTION — resync all (triggers polling)
export function useResyncAllRMSheet() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: resyncAllRMSheet,
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: rmSheetKeys.resyncAllStatus });
        },
    });
}

// READ — resync-all status (poll while active)
export function useRMSheetResyncAllStatus(enabled: boolean) {
    return useQuery({
        queryKey: rmSheetKeys.resyncAllStatus,
        queryFn:  getRMSheetResyncAllStatus,
        enabled,
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            if (state === "completed" || state === "failed") return false;
            return 2000; // poll 2s saat active/queued/delayed
        },
    });
}
```

---

## CRUD Flows (Mermaid)

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant WK as BullMQ Worker
    participant GS as Google Sheet

    U->>FE: Klik "Resync All"
    FE->>BE: POST /resync-all
    BE-->>FE: 202 { jobId, state:"queued" }
    FE->>FE: start polling status (2s interval)
    loop poll sampai completed/failed
        FE->>BE: GET /resync-all/status
        BE-->>FE: { state:"active", synced:5000, total:12000, percent:41.7 }
    end
    WK->>GS: writeRange batch (chunk 5000)
    WK-->>BE: job.updateProgress
    FE->>BE: GET /resync-all/status
    BE-->>FE: { state:"completed", synced:12000, total:12000, percent:100 }
    FE->>U: Selesai ✓
```

---

## BE Edge Cases

| Case | BE behavior | FE handling |
|---|---|---|
| `RM_SHEET_SYNC_ENABLED=false` | semua endpoint 503 | Sembunyikan tombol resync atau tampilkan "Sync nonaktif" |
| Resync-all sedang berjalan | 409 `Resync sedang berjalan` | Langsung poll status tanpa show error; tombol disabled |
| RM sudah di-forceDelete | `resync/:slug` → 404 | Toast "RM tidak ditemukan" |
| Job status 404 | `/resync-all/status` → 404 | Stop polling; reset UI |
| Header mismatch | Job fails → `RawMaterialSheetSyncFailure` row created | Tampilkan di failure count; trigger admin alert |
| `percent` saat job queued/waiting | `synced=0, total=0, percent=0` | Progress bar 0% sampai first chunk |
| `resync-failed` total=0 | `{ enqueued: 0, total: 0 }` — 202 (bukan error) | Toast "Tidak ada failure yang perlu di-resync" |
