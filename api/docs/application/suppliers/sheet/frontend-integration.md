# Suppliers Sheet Sync — Frontend Integration Contract

**Status:** 🚧 Contract terkunci, FE belum diimplementasi

> **§C Gate:** Setiap endpoint di-implementasi FE hanya setelah semua baris §C terpenuhi.
>
> Ref global: [`docs/CONVENTIONS.md`](../../../CONVENTIONS.md) · [`docs/ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)

---

## BE Zod Schema (Verbatim)

```ts
// src/modules/application/suppliers/sheet/sheet.schema.ts
import { z } from "zod";

export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;      // `${action}-${slug}` — dedupe BullMQ
    state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};
```

> `SupplierSheetSyncJobSchema` (payload BullMQ internal) tidak masuk kontrak FE — tidak pernah keluar API. Int `id` supplier tidak pernah di-expose; response pakai `slug`.

---

## Endpoint Table

| Method | Full Path | Perm | Body / Param | Status sukses | Errors |
|---|---|---|---|---|---|
| `POST` | `/api/app/suppliers/sheet/resync/:slug` | `supplier:update` | param: `slug` (string) | `202` | `400`, `401`, `403`, `404`, `503` |
| `POST` | `/api/app/suppliers/sheet/resync-failed` | `supplier:update` | — | `202` | `401`, `403`, `503` |

---

## FE Mirror Schema

```ts
// app/src/features/suppliers/sheet/sheet.schema.ts
import { z } from "zod";

// Param
export const ResyncSupplierSheetParamSchema = z.object({
    slug: z.string().min(1),
});
export type ResyncSupplierSheetParam = z.input<typeof ResyncSupplierSheetParamSchema>;

// Responses (mirror BE verbatim — no transform)
export const ResponseEnqueueSupplierSheetSyncSchema = z.object({
    slug:  z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueSupplierSheetSync = z.infer<typeof ResponseEnqueueSupplierSheetSyncSchema>;

export const ResponseResyncFailedSupplierSheetSchema = z.object({
    enqueued: z.number().int(),
    total:    z.number().int(),
});
export type ResponseResyncFailedSupplierSheet = z.infer<typeof ResponseResyncFailedSupplierSheetSchema>;
```

**Diff vs BE = empty.** Semua field, type, dan cardinality identik.

---

## Service (Full Code)

```ts
// app/src/features/suppliers/sheet/sheet.service.ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueSupplierSheetSync,
    ResponseResyncFailedSupplierSheet,
} from "./sheet.schema";

export const resyncSupplierSheet = async (slug: string): Promise<ResponseEnqueueSupplierSheetSync> => {
    const { data } = await apiFetch<{ data: ResponseEnqueueSupplierSheetSync }>(
        `/api/app/suppliers/sheet/resync/${slug}`,
        { method: "POST" },
    );
    return data.data;
};

export const resyncFailedSupplierSheet = async (): Promise<ResponseResyncFailedSupplierSheet> => {
    const { data } = await apiFetch<{ data: ResponseResyncFailedSupplierSheet }>(
        "/api/app/suppliers/sheet/resync-failed",
        { method: "POST" },
    );
    return data.data;
};
```

---

## Hooks (Full Code)

### ACTION: resync satu supplier

```ts
// app/src/features/suppliers/sheet/use-resync-supplier-sheet.ts
import { useMutation } from "@tanstack/react-query";
import { resyncSupplierSheet } from "./sheet.service";

export function useResyncSupplierSheet() {
    return useMutation({
        mutationFn: (slug: string) => resyncSupplierSheet(slug),
        onSuccess: () => {
            // 202 = queued — jangan invalidate supplier list (data DB tidak berubah)
            // toast "Sync ke sheet dijadwalkan"
        },
        onError: () => {
            // 503 → toast "Sheet sync sedang nonaktif"; jangan retry otomatis
        },
    });
}
```

### ACTION: resync semua failure

```ts
// app/src/features/suppliers/sheet/use-resync-failed-supplier-sheet.ts
import { useMutation } from "@tanstack/react-query";
import { resyncFailedSupplierSheet } from "./sheet.service";

export function useResyncFailedSupplierSheet() {
    return useMutation({
        mutationFn: () => resyncFailedSupplierSheet(),
        onSuccess: (data) => {
            // toast `Menjadwalkan ${data.enqueued} dari ${data.total} sync`
        },
        onError: () => {
            // 503 → toast "Sheet sync sedang nonaktif"
        },
    });
}
```

> READ/TableState/QueryWrapper hooks tidak ada — sub-module ini action-only (2 mutation), tanpa list endpoint.

---

## Flow Diagram

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE
    participant Q as BullMQ
    User->>FE: Klik "Sync ke Sheet" pada supplier
    FE->>BE: POST /suppliers/sheet/resync/:slug
    BE->>Q: enqueue job (jobId action-slug, dedupe)
    BE-->>FE: 202 { slug, jobId, state:"queued" }
    FE-->>User: Toast "Sync dijadwalkan"
    Note over Q,BE: Worker async — sheet eventual consistent (detik)
```

---

## BE Edge Cases

| Case | Behavior BE | Yang perlu FE handle |
|---|---|---|
| `SUPPLIER_SHEET_SYNC_ENABLED=false` | `503` "Sheet sync nonaktif" | Toast error; jangan retry otomatis |
| `slug` tidak ditemukan / fragrance | `404` "Supplier tidak ditemukan" | Toast error |
| `slug` whitespace | `400` Validation failed | Tidak terjadi bila FE kirim slug dari response BE |
| Job diantre tapi worker gagal | 202 tetap — failure tercatat di `SupplierSheetSyncFailure` | FE tidak perlu tahu; ops pakai resync-failed |
| `resync-failed` total=0 | `{ enqueued: 0, total: 0 }` | Toast "Tidak ada failure" |
| Orphan failure (supplier di-cleanTrash) | auto-resolve, tidak enqueue | Tercermin `enqueued < total` |
| Update beruntun cepat | jobId dedupe — 1 job aktif | Tidak ada penanganan khusus |

---

## §C Integration-Ready Gate

| # | Gate | Status |
|---|---|---|
| 1 | Documented — request + response schema | ✅ |
| 2 | Diff = 0 — fields, enums, optional/required identik BE↔FE | ✅ ("Diff vs BE = empty" di atas) |
| 3 | Parse test — real BE response passes `ResponseSchema.safeParse()` | ⬜ Saat implementasi FE |
| 4 | Postman entry — `Suppliers/Sheet Sync/` folder | ✅ |
| 5 | FE mock (opsional) | N/A — BE selesai duluan |
