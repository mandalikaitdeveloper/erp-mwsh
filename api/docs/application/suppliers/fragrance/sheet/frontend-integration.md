# Fragrance Supplier Sheet Sync — Frontend Integration Contract

**Status:** 🚧 Contract terkunci, FE belum diimplementasi

> **§C Gate:** Setiap endpoint di-implementasi FE hanya setelah semua baris §C terpenuhi.
>
> Ref global: [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
> Sibling non-fragrance: [`../../sheet/frontend-integration.md`](../../sheet/frontend-integration.md)

---

## BE Zod Schema (Verbatim — re-export)

```ts
// src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts
export {
    SupplierSheetSyncJobSchema        as SupplierFragranceSheetSyncJobSchema,
    type SupplierSheetSyncJobDTO      as SupplierFragranceSheetSyncJobDTO,
    ParamSupplierSheetSchema          as ParamSupplierFragranceSheetSchema,
    type ParamSupplierSheetDTO        as ParamSupplierFragranceSheetDTO,
    type ResponseEnqueueSupplierSheetSyncDTO  as ResponseEnqueueSupplierFragranceSheetSyncDTO,
    type ResponseResyncFailedSupplierSheetDTO as ResponseResyncFailedSupplierFragranceSheetDTO,
} from "../../sheet/sheet.schema.js";
```

Underlying shape (identik sibling):

```ts
// Param
{ slug: z.string().trim().min(1, "Slug supplier tidak valid") }

// ResponseEnqueueSupplierFragranceSheetSyncDTO
{ slug: string; jobId: string; state: "queued" }

// ResponseResyncFailedSupplierFragranceSheetDTO
{ enqueued: number; total: number }
```

---

## Endpoint Table

| Method | Full Path | Perm | Body / Param | Status sukses | Errors |
|---|---|---|---|---|---|
| `POST` | `/api/app/suppliers/fragrance/sheet/resync/:slug` | `supplier:fragrance:update` | param: `slug` (string) | `202` | `400`, `401`, `403`, `404`, `503` |
| `POST` | `/api/app/suppliers/fragrance/sheet/resync-failed` | `supplier:fragrance:update` | — | `202` | `401`, `403`, `503` |

---

## FE Mirror Schema

```ts
// app/src/features/suppliers/fragrance/sheet/sheet.schema.ts
import { z } from "zod";

export const ResyncFragranceSupplierSheetParamSchema = z.object({
    slug: z.string().min(1),
});
export type ResyncFragranceSupplierSheetParam = z.input<typeof ResyncFragranceSupplierSheetParamSchema>;

export const ResponseEnqueueFragranceSupplierSheetSyncSchema = z.object({
    slug:  z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueFragranceSupplierSheetSync = z.infer<typeof ResponseEnqueueFragranceSupplierSheetSyncSchema>;

export const ResponseResyncFailedFragranceSupplierSheetSchema = z.object({
    enqueued: z.number().int(),
    total:    z.number().int(),
});
export type ResponseResyncFailedFragranceSupplierSheet = z.infer<typeof ResponseResyncFailedFragranceSupplierSheetSchema>;
```

**Diff vs BE = empty.** Semua field, type, dan cardinality identik.

---

## Service (Full Code)

```ts
// app/src/features/suppliers/fragrance/sheet/sheet.service.ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueFragranceSupplierSheetSync,
    ResponseResyncFailedFragranceSupplierSheet,
} from "./sheet.schema";

export const resyncFragranceSupplierSheet = async (
    slug: string,
): Promise<ResponseEnqueueFragranceSupplierSheetSync> => {
    const { data } = await apiFetch<{ data: ResponseEnqueueFragranceSupplierSheetSync }>(
        `/api/app/suppliers/fragrance/sheet/resync/${slug}`,
        { method: "POST" },
    );
    return data.data;
};

export const resyncFailedFragranceSupplierSheet = async (): Promise<ResponseResyncFailedFragranceSupplierSheet> => {
    const { data } = await apiFetch<{ data: ResponseResyncFailedFragranceSupplierSheet }>(
        "/api/app/suppliers/fragrance/sheet/resync-failed",
        { method: "POST" },
    );
    return data.data;
};
```

---

## Hooks (Full Code)

### ACTION: resync satu fragrance supplier

```ts
// app/src/features/suppliers/fragrance/sheet/use-resync-fragrance-supplier-sheet.ts
import { useMutation } from "@tanstack/react-query";
import { resyncFragranceSupplierSheet } from "./sheet.service";

export function useResyncFragranceSupplierSheet() {
    return useMutation({
        mutationFn: (slug: string) => resyncFragranceSupplierSheet(slug),
        onSuccess: () => {
            // 202 = queued — jangan invalidate list fragrance (data DB tidak berubah)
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
// app/src/features/suppliers/fragrance/sheet/use-resync-failed-fragrance-supplier-sheet.ts
import { useMutation } from "@tanstack/react-query";
import { resyncFailedFragranceSupplierSheet } from "./sheet.service";

export function useResyncFailedFragranceSupplierSheet() {
    return useMutation({
        mutationFn: () => resyncFailedFragranceSupplierSheet(),
        onSuccess: (data) => {
            // toast `Menjadwalkan ${data.enqueued} dari ${data.total} sync`
        },
        onError: () => {
            // 503 → toast "Sheet sync sedang nonaktif"
        },
    });
}
```

> READ/TableState/QueryWrapper hooks tidak ada — sub-module action-only, tanpa list endpoint.

---

## Flow Diagram

```mermaid
sequenceDiagram
    actor User
    participant FE
    participant BE
    participant Q as BullMQ
    User->>FE: Klik "Sync ke Sheet" pada fragrance supplier
    FE->>BE: POST /suppliers/fragrance/sheet/resync/:slug
    BE->>Q: enqueue job (queue supplier-fragrance-sheet-sync)
    BE-->>FE: 202 { slug, jobId, state:"queued" }
    FE-->>User: Toast "Sync dijadwalkan"
    Note over Q,BE: Worker async — sheet eventual consistent (detik)
```

---

## BE Edge Cases

| Case | Behavior BE | Yang perlu FE handle |
|---|---|---|
| `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false` | `503` "Sheet sync nonaktif" | Toast error; jangan retry otomatis |
| `slug` tidak ditemukan / **non-fragrance** | `404` "Supplier tidak ditemukan" | Toast error — jangan pakai endpoint ini untuk supplier non-fragrance |
| `slug` whitespace | `400` Validation failed | Tidak terjadi bila slug dari response BE |
| Job diantre tapi worker gagal | 202 tetap — failure tercatat `is_fragrance: true` | FE tidak perlu tahu; ops pakai resync-failed |
| `resync-failed` total=0 | `{ enqueued: 0, total: 0 }` | Toast "Tidak ada failure" |
| Orphan failure (cleanTrash / anomali polarity) | auto-resolve, tidak enqueue | Tercermin `enqueued < total` |

---

## §C Integration-Ready Gate

| # | Gate | Status |
|---|---|---|
| 1 | Documented — request + response schema | ✅ |
| 2 | Diff = 0 — fields, enums, optional/required identik BE↔FE | ✅ ("Diff vs BE = empty" di atas) |
| 3 | Parse test — real BE response passes `ResponseSchema.safeParse()` | ⬜ Saat implementasi FE |
| 4 | Postman entry — `Suppliers/Fragrance/Sheet Sync/` folder | ✅ |
| 5 | FE mock (opsional) | N/A — BE selesai duluan |
