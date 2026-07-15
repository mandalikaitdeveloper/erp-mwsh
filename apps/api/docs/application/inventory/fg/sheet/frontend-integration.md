# FG Sheet Sync — Frontend Integration Contract

> **§C Gate:** Setiap endpoint di-implementasi FE hanya setelah semua baris §C terpenuhi.
>
> Ref global: [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)

---

## BE Zod Schema (Verbatim)

```ts
// src/modules/application/inventory/fg/sheet/sheet.schema.ts
import { z } from "zod";

export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), fgId: z.string().guid() }),
    z.object({ action: z.literal("delete"), fgId: z.string().guid() }),
    z.object({ action: z.literal("resync_all") }),
]);
export type FGSheetSyncJobDTO = z.infer<typeof FGSheetSyncJobSchema>;
export type FGSheetRecordSyncJobDTO = Exclude<
    FGSheetSyncJobDTO,
    { action: "resync_all" }
>;

export type FGSheetResyncState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type ResyncAllProgress = {
    synced: number;
    total: number;
    percent: number;
};

export type ResponseResyncAllFGSheetDTO = { jobId: string; state: "queued" };

export type ResponseFGSheetResyncAllStatusDTO = {
    jobId: string;
    state: FGSheetResyncState;
    synced: number;
    total: number;
    percent: number;
};

export const ParamResyncFGSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncFGSheetDTO = z.input<typeof ParamResyncFGSheetSchema>;

export type ResponseEnqueueFGSheetSyncDTO = {
    fgId: string;
    jobId: string; // "${action}-${fgId}"
    state: "queued";
};

export type ResponseResyncFailedFGSheetDTO = {
    enqueued: number;
    total: number;
};
```

---

## Endpoint Table

| #   | Method | Full Path                                       | Perm                 | Body / Param  | Status | Errors                     |
| --- | ------ | ----------------------------------------------- | -------------------- | ------------- | ------ | -------------------------- |
| 1   | `POST` | `/api/app/inventory/fg/sheet/resync-failed`     | `inventory:fg:write` | —             | `202`  | `401`, `403`, `503`        |
| 2   | `POST` | `/api/app/inventory/fg/sheet/resync-all`        | `inventory:fg:write` | —             | `202`  | `401`, `403`, `409`, `503` |
| 3   | `GET`  | `/api/app/inventory/fg/sheet/resync-all/status` | `inventory:fg:read`  | —             | `200`  | `401`, `403`, `404`        |
| 4   | `POST` | `/api/app/inventory/fg/sheet/resync/:slug`      | `inventory:fg:write` | param: `slug` | `202`  | `401`, `403`, `404`, `503` |

---

## FE Mirror Schema

```ts
// app/src/features/inventory/fg/sheet/sheet.schema.ts
import { z } from "zod";

// Params
export const ResyncFGSheetParamSchema = z.object({
    slug: z.string().min(1),
});
export type ResyncFGSheetParam = z.input<typeof ResyncFGSheetParamSchema>;

// Responses (mirror BE verbatim — snake_case, no transform)
export const ResponseEnqueueFGSheetSyncSchema = z.object({
    fgId: z.string().guid(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueFGSheetSync = z.infer<
    typeof ResponseEnqueueFGSheetSyncSchema
>;

export const ResponseResyncFailedFGSheetSchema = z.object({
    enqueued: z.number().int(),
    total: z.number().int(),
});
export type ResponseResyncFailedFGSheet = z.infer<
    typeof ResponseResyncFailedFGSheetSchema
>;

export type FGSheetResyncState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export const ResponseResyncAllFGSheetSchema = z.object({
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseResyncAllFGSheet = z.infer<
    typeof ResponseResyncAllFGSheetSchema
>;

export const ResponseFGSheetResyncAllStatusSchema = z.object({
    jobId: z.string(),
    state: z.enum([
        "queued",
        "active",
        "completed",
        "failed",
        "delayed",
        "waiting-children",
        "prioritized",
        "unknown",
    ]),
    synced: z.number().int(),
    total: z.number().int(),
    percent: z.number(),
});
export type ResponseFGSheetResyncAllStatus = z.infer<
    typeof ResponseFGSheetResyncAllStatusSchema
>;
```

**Diff vs BE = empty.** Semua field, type, dan cardinality identik.

---

## Service (Full Code)

```ts
// app/src/features/inventory/fg/sheet/sheet.service.ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueFGSheetSync,
    ResponseResyncFailedFGSheet,
    ResponseResyncAllFGSheet,
    ResponseFGSheetResyncAllStatus,
} from "./sheet.schema";

const BASE = "/inventory/fg/sheet";

export const resyncOne = (slug: string): Promise<ResponseEnqueueFGSheetSync> =>
    apiFetch(`${BASE}/resync/${slug}`, { method: "POST" });

export const resyncFailed = (): Promise<ResponseResyncFailedFGSheet> =>
    apiFetch(`${BASE}/resync-failed`, { method: "POST" });

export const resyncAll = (): Promise<ResponseResyncAllFGSheet> =>
    apiFetch(`${BASE}/resync-all`, { method: "POST" });

export const getResyncAllStatus = (): Promise<ResponseFGSheetResyncAllStatus> =>
    apiFetch(`${BASE}/resync-all/status`);
```

---

## queryOptions Factory + polling

```ts
// app/src/features/inventory/fg/sheet/sheet.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as sheetService from "./sheet.service";

const TERMINAL = new Set(["completed", "failed"]);

export const inventoryFgSheetQueries = {
    resyncAllStatus: () =>
        queryOptions({
            queryKey: ["inventory.fg.sheet", "resync-all", "status"],
            queryFn: () => sheetService.getResyncAllStatus(),
            // poll tiap 2s sampai state terminal; hentikan juga saat 404 (job expired)
            refetchInterval: (q) =>
                q.state.data && TERMINAL.has(q.state.data.state) ? false : 2000,
            retry: (count, err: any) => err?.status !== 404 && count < 2,
        }),
};
```

---

## Hooks (Full Code)

### ACTION: resync satu FG

```ts
// app/src/features/inventory/fg/sheet/use.sheet.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryFgSheetQueries } from "./sheet.queries";
import * as sheetService from "./sheet.service";
import type {
    ResponseEnqueueFGSheetSync,
    ResponseResyncAllFGSheet,
} from "./sheet.schema";

export function useFGSheetResyncOne() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<ResponseEnqueueFGSheetSync, ApiClientError, string>({
        mutationFn: (slug) => sheetService.resyncOne(slug),
        onSuccess: () => {
            setNotif({
                title: "Sheet Sync",
                message: "FG diqueue ulang ke sheet",
            });
            qc.invalidateQueries({
                queryKey: ["inventory.fg.sheet", "resync-all", "status"],
            });
        },
        onError: (err) => {
            if (err.status !== 503) return;
            setNotif({
                title: "Sheet Sync",
                message: "Sheet sync sedang nonaktif",
            });
        },
    });
}
```

### ACTION: resync semua failure

```ts
export function useFGSheetResyncFailed() {
    const setNotif = useSetAtom(notificationAtom);
    return useMutation({
        mutationFn: () => sheetService.resyncFailed(),
        onSuccess: (r) =>
            setNotif({
                title: "Sheet Sync",
                message: `${r.enqueued}/${r.total} failure di-enqueue ulang`,
            }),
        onError: (err: ApiClientError) => {
            if (err.status === 503)
                setNotif({
                    title: "Sheet Sync",
                    message: "Sheet sync sedang nonaktif",
                });
        },
    });
}
```

### ACTION: resync-all (tombol "Sync ulang seluruh sheet")

```ts
export function useFGSheetResyncAll() {
    const setNotif = useSetAtom(notificationAtom);
    return useMutation<ResponseResyncAllFGSheet, ApiClientError, void>({
        mutationFn: () => sheetService.resyncAll(),
        onError: (err) => {
            // 409 = sudah berjalan — bukan error, FE langsung mulai poll
            if (err.status !== 409)
                setNotif({ title: "Sheet Sync", message: err.message });
        },
    });
}
```

### READ: polling progress resync-all

```ts
export function useFGSheetResyncAllStatus(enabled: boolean) {
    const q = useQuery({
        ...inventoryFgSheetQueries.resyncAllStatus(),
        enabled,
    });
    return {
        ...q,
        done: q.data?.state === "completed",
        failed: q.data?.state === "failed",
        percent: q.data?.percent ?? 0,
        synced: q.data?.synced ?? 0,
        total: q.data?.total ?? 0,
    };
}
```

> **Pola UI**: klik "Sync ulang sheet" → `resyncAll.mutate()` → saat `isSuccess` **atau** `isError && err.status === 409` → `enabled=true` → poll `useFGSheetResyncAllStatus`. Stop poll otomatis saat `done` atau `failed`.

---

## CRUD Flow Diagrams

### Resync-all (progress bar)

```mermaid
sequenceDiagram
    autonumber
    actor U as User/Import
    participant FE as Frontend
    participant BE as Backend
    participant W as sheet.worker

    U->>FE: klik "Sync ulang sheet" (atau import selesai → auto)
    FE->>BE: POST /sheet/resync-all
    alt job belum ada
        BE-->>FE: 202 {jobId, state:"queued"}
    else sudah berjalan
        BE-->>FE: 409 "Resync sedang berjalan"
    end
    loop poll ±2s sampai completed/failed
        FE->>BE: GET /sheet/resync-all/status
        BE-->>FE: 200 {state, synced, total, percent}
    end
    Note over W: chunk 5.000/writeRange + updateProgress<br/>clearRange sisa + resolve failures
```

### Resync satu FG

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE
    participant Q as BullMQ
    User->>FE: Klik "Sync ke Sheet" pada FG
    FE->>BE: POST /fg/sheet/resync/:slug
    BE->>Q: enqueue job upsert:<uuid>
    BE-->>FE: 202 { fgId, jobId, state:"queued" }
    FE-->>User: Toast "Sync dijadwalkan"
    Note over Q,BE: Worker proses async
```

---

## BE Edge Cases

| Case                                                   | Behavior BE                                     | Yang FE handle                                 |
| ------------------------------------------------------ | ----------------------------------------------- | ---------------------------------------------- |
| `FG_SHEET_SYNC_ENABLED=false`                          | `503 SERVICE_UNAVAILABLE` "Sheet sync nonaktif" | Disable tombol resync + tooltip                |
| `slug` tidak ditemukan                                 | `404 NOT_FOUND` "Finish Goods tidak ditemukan"  | Toast error; refetch list                      |
| POST /resync-all saat job running                      | `409 CONFLICT` "Resync sedang berjalan"         | Bukan error — langsung poll status             |
| GET /resync-all/status: job belum ada / expired >1 jam | `404 NOT_FOUND` "Job resync tidak ditemukan"    | Sembunyikan progress bar                       |
| `resync-failed` total=0                                | `{ enqueued: 0, total: 0 }`                     | Toast "Tidak ada failure yang perlu di-resync" |
| Orphan failure (FG sudah di-hard-delete)               | `resyncFailed` auto-resolve, tidak di-enqueue   | Tercermin di `enqueued < total`                |
| Import FG sukses → BE auto-enqueue resync-all          | POST /resync-all berikutnya → 409               | FE langsung poll status                        |

---

## §C Integration-Ready Gate

| #   | Gate                                                                     | Status                                  |
| --- | ------------------------------------------------------------------------ | --------------------------------------- |
| 1   | Documented — request + response schema in `frontend-integration.md`      | ✅                                      |
| 2   | Diff = 0 — fields, enums, optional/required, defaults identik BE↔FE      | ✅ (lihat "Diff vs BE = empty" di atas) |
| 3   | Parse test passes — real BE response passes `ResponseSchema.safeParse()` | ⬜ FE TBD                               |
| 4   | Postman entry — `Inventory/FG/Sheet Sync/` folder di collection          | ✅                                      |
| 5   | FE mock (opsional)                                                       | N/A                                     |
