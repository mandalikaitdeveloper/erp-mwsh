# Adjustment · RM — Frontend Integration

**Status:** 🚧 BE/FE TBD
**BE scope doc:** [`./README.md`](./README.md)
**Base path:** `/api/app/inventory/transaction/adjustment/rm`

---

## 1. Schema Mirror (FE)

FE wajib mirror 1:1 dari BE `adjustment.schema.ts`. Diff vs BE = empty.

```ts
// import enums from shared types
import { AdjustmentEntityType, AdjustmentStatus, AdjustmentItemStatus } from "@/shared/types";

export const AdjustmentEntityTypeSchema = z.enum(["RM", "FG"]);
export type AdjustmentEntityTypeDTO = z.infer<typeof AdjustmentEntityTypeSchema>;

export const AdjustmentStatusSchema = z.enum([
    "DRAFT",
    "PENDING",
    "APPROVED",
    "REJECTED",
    "CANCELLED",
]);
export type AdjustmentStatusDTO = z.infer<typeof AdjustmentStatusSchema>;

export const AdjustmentItemStatusSchema = z.enum(["PENDING", "SUBMITTED", "APPROVED", "REJECTED"]);
export type AdjustmentItemStatusDTO = z.infer<typeof AdjustmentItemStatusSchema>;

export const AdjustmentParamSchema = z.object({
    id: z.coerce.number().int().positive("ID sesi tidak valid"),
});
export type AdjustmentParamDTO = z.infer<typeof AdjustmentParamSchema>;

export const AdjustmentItemParamSchema = z.object({
    id: z.coerce.number().int().positive("ID sesi tidak valid"),
    item_id: z.coerce.number().int().positive("ID item tidak valid"),
});
export type AdjustmentItemParamDTO = z.infer<typeof AdjustmentItemParamSchema>;

export const RequestAdjustmentSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    reason: z.string().trim().min(1, "Alasan wajib diisi").max(255),
    notes: z.string().max(5000).optional(),
});
export type RequestAdjustmentDTO = z.infer<typeof RequestAdjustmentSchema>;

export const RequestAdjustmentItemSchema = z.object({
    entity_id: z.number().int().positive("Item wajib diisi"),
    qty_after: z.number().nonnegative("Qty harus >= 0").multipleOf(0.01, "Maks 2 desimal"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestAdjustmentItemDTO = z.infer<typeof RequestAdjustmentItemSchema>;

export const RequestUpdateAdjustmentItemSchema = z.object({
    qty_after: z.number().nonnegative("Qty harus >= 0").multipleOf(0.01, "Maks 2 desimal"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestUpdateAdjustmentItemDTO = z.infer<typeof RequestUpdateAdjustmentItemSchema>;

export const RequestReasonSchema = z.object({
    reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(255),
});
export type RequestReasonDTO = z.infer<typeof RequestReasonSchema>;

export const ADJUSTMENT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "code",
    "status",
] as const;

export const QueryAdjustmentSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: AdjustmentStatusSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")
        .optional(),
    sortBy: z.enum(ADJUSTMENT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryAdjustmentDTO = z.infer<typeof QueryAdjustmentSchema>;

export const InlineEntitySchema = z.object({
    id: z.number(),
    code: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
});
export type InlineEntityDTO = z.infer<typeof InlineEntitySchema>;

export const ResponseAdjustmentItemSchema = z.object({
    id: z.number(),
    entity_type: AdjustmentEntityTypeSchema,
    entity_id: z.number(),
    entity: InlineEntitySchema,
    qty_before: z.coerce.number(),
    qty_after: z.coerce.number(),
    delta: z.coerce.number(),
    mode: z.enum(["IN", "OUT"]),
    item_reason: z.string().nullable(),
    status: AdjustmentItemStatusSchema,
    movement_id: z.number().nullable(),
});
export type ResponseAdjustmentItemDTO = z.infer<typeof ResponseAdjustmentItemSchema>;

export const ResponseAdjustmentListItemSchema = z.object({
    id: z.number(),
    code: z.string(),
    entity_type: AdjustmentEntityTypeSchema,
    location: z.object({ id: z.number(), code: z.string(), name: z.string() }),
    status: AdjustmentStatusSchema,
    reason: z.string(),
    items_count: z.number(),
    total_delta_in: z.coerce.number(),
    total_delta_out: z.coerce.number(),
    created_by: z.string(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
    revision_count: z.number(),
});
export type ResponseAdjustmentListItemDTO = z.infer<typeof ResponseAdjustmentListItemSchema>;

export const ResponseAdjustmentSchema = ResponseAdjustmentListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseAdjustmentItemSchema),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    approved_by: z.string().nullable(),
    rejected_at: z.coerce.date().nullable(),
    rejected_by: z.string().nullable(),
    reject_reason: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    updated_at: z.coerce.date(),
});
export type ResponseAdjustmentDTO = z.infer<typeof ResponseAdjustmentSchema>;
```

> **RM-specific:** `qty_after` in FE schema adds `.multipleOf(0.01)` — this validation is at controller level in BE but at schema level in FE for immediate UX feedback.

---

## 2. Endpoint Table

| #   | Method | Path                  | Status | Body / Query                        | Notes                        |
| --- | ------ | --------------------- | ------ | ----------------------------------- | ---------------------------- |
| 1   | POST   | `/`                   | 201    | `RequestAdjustmentSchema`           | Create session               |
| 2   | GET    | `/`                   | 200    | `QueryAdjustmentSchema`             | List sessions                |
| 3   | GET    | `/:id`                | 200    | —                                   | Detail session               |
| 4   | POST   | `/:id/items`          | 201    | `RequestAdjustmentItemSchema`       | Add item (entity_id = rm_id) |
| 5   | PATCH  | `/:id/items/:item_id` | 200    | `RequestUpdateAdjustmentItemSchema` | Update item qty              |
| 6   | DELETE | `/:id/items/:item_id` | 200    | —                                   | Remove item                  |
| 7   | POST   | `/:id/submit`         | 200    | —                                   | Submit for approval          |
| 8   | POST   | `/:id/approve`        | 200    | —                                   | MANAGER only                 |
| 9   | POST   | `/:id/reject`         | 200    | `RequestReasonSchema`               | MANAGER only                 |
| 10  | POST   | `/:id/revise`         | 200    | —                                   | Back to DRAFT                |
| 11  | POST   | `/:id/cancel`         | 200    | `RequestReasonSchema`               | Void session                 |
| 12  | GET    | `/:id/export`         | 200    | —                                   | text/csv                     |

---

## 3. Service (FULL CODE)

```ts
// app/src/features/inventory/transaction/adjustment/rm/rm-adjustment.service.ts

import { apiClient } from "@/shared/lib/api-client";
import type {
    RequestAdjustmentDTO,
    RequestAdjustmentItemDTO,
    RequestUpdateAdjustmentItemDTO,
    RequestReasonDTO,
    QueryAdjustmentDTO,
    ResponseAdjustmentDTO,
    ResponseAdjustmentListItemDTO,
} from "./rm-adjustment.schema";

const BASE = "/inventory/transaction/adjustment/rm";

export const rmAdjustmentService = {
    create: async (body: RequestAdjustmentDTO) => apiClient.post<ResponseAdjustmentDTO>(BASE, body),

    list: async (query?: QueryAdjustmentDTO) =>
        apiClient.get<{ data: ResponseAdjustmentListItemDTO[]; len: number }>(BASE, {
            params: query,
        }),

    detail: async (id: number) => apiClient.get<ResponseAdjustmentDTO>(`${BASE}/${id}`),

    addItem: async (id: number, body: RequestAdjustmentItemDTO) =>
        apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/items`, body),

    updateItem: async (id: number, itemId: number, body: RequestUpdateAdjustmentItemDTO) =>
        apiClient.patch<ResponseAdjustmentDTO>(`${BASE}/${id}/items/${itemId}`, body),

    removeItem: async (id: number, itemId: number) =>
        apiClient.delete(`${BASE}/${id}/items/${itemId}`),

    submit: async (id: number) => apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/submit`),

    approve: async (id: number) => apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/approve`),

    reject: async (id: number, body: RequestReasonDTO) =>
        apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/reject`, body),

    revise: async (id: number) => apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/revise`),

    cancel: async (id: number, body: RequestReasonDTO) =>
        apiClient.post<ResponseAdjustmentDTO>(`${BASE}/${id}/cancel`, body),

    exportCsv: async (id: number) =>
        apiClient.get<Blob>(`${BASE}/${id}/export`, { responseType: "blob" }),
};
```

---

## 4. Hooks (5-split)

### 4.1 READ hook — detail

```ts
// app/src/features/inventory/transaction/adjustment/rm/hooks/use-rm-adjustment.ts

import { queryOptions, useQuery } from "@tanstack/react-query";
import { rmAdjustmentService } from "../rm-adjustment.service";

export const rmAdjustmentQueryOptions = (id: number) =>
    queryOptions({
        queryKey: ["inventory", "transaction", "adjustment", "rm", id],
        queryFn: () => rmAdjustmentService.detail(id),
    });

export const useRMAdjustment = (id: number) => useQuery(rmAdjustmentQueryOptions(id));
```

### 4.2 WRITE hooks — create / add-item / update-item

```ts
// app/src/features/inventory/transaction/adjustment/rm/hooks/use-rm-adjustment-write.ts

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { rmAdjustmentService } from "../rm-adjustment.service";
import type {
    RequestAdjustmentDTO,
    RequestAdjustmentItemDTO,
    RequestUpdateAdjustmentItemDTO,
} from "../rm-adjustment.schema";

export const useCreateRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestAdjustmentDTO) => rmAdjustmentService.create(body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "transaction", "adjustment", "rm"] });
        },
    });
};

export const useAddRMAdjustmentItem = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: RequestAdjustmentItemDTO }) =>
            rmAdjustmentService.addItem(id, body),
        onSuccess: (_data, { id }) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useUpdateRMAdjustmentItem = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            id,
            itemId,
            body,
        }: {
            id: number;
            itemId: number;
            body: RequestUpdateAdjustmentItemDTO;
        }) => rmAdjustmentService.updateItem(id, itemId, body),
        onSuccess: (_data, { id }) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useRemoveRMAdjustmentItem = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, itemId }: { id: number; itemId: number }) =>
            rmAdjustmentService.removeItem(id, itemId),
        onSuccess: (_data, { id }) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};
```

### 4.3 ACTION hooks — submit / approve / reject / revise / cancel

```ts
// app/src/features/inventory/transaction/adjustment/rm/hooks/use-rm-adjustment-action.ts

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { rmAdjustmentService } from "../rm-adjustment.service";
import type { RequestReasonDTO } from "../rm-adjustment.schema";

export const useSubmitRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => rmAdjustmentService.submit(id),
        onSuccess: (_data, id) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useApproveRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => rmAdjustmentService.approve(id),
        onSuccess: (_data, id) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useRejectRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: RequestReasonDTO }) =>
            rmAdjustmentService.reject(id, body),
        onSuccess: (_data, { id }) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useReviseRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => rmAdjustmentService.revise(id),
        onSuccess: (_data, id) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
        },
    });
};

export const useCancelRMAdjustment = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: RequestReasonDTO }) =>
            rmAdjustmentService.cancel(id, body),
        onSuccess: (_data, { id }) => {
            qc.invalidateQueries({
                queryKey: ["inventory", "transaction", "adjustment", "rm", id],
            });
            qc.invalidateQueries({ queryKey: ["inventory", "transaction", "adjustment", "rm"] });
        },
    });
};
```

### 4.4 TableState hook — list with filters

```ts
// app/src/features/inventory/transaction/adjustment/rm/hooks/use-rm-adjustment-table.ts

import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { rmAdjustmentService } from "../rm-adjustment.service";
import type { QueryAdjustmentDTO } from "../rm-adjustment.schema";

export const useRMAdjustmentTable = () => {
    const search = useSearch({ strict: false }) as QueryAdjustmentDTO;
    return useQuery({
        queryKey: ["inventory", "transaction", "adjustment", "rm", "list", search],
        queryFn: () => rmAdjustmentService.list(search),
    });
};
```

### 4.5 QueryWrapper — route loader

```ts
// app/src/features/inventory/transaction/adjustment/rm/hooks/use-rm-adjustment-query-wrapper.ts

import { rmAdjustmentQueryOptions } from "./use-rm-adjustment";

export const rmAdjustmentDetailLoader = (id: number) => ({
    queryKey: rmAdjustmentQueryOptions(id).queryKey,
    queryFn: rmAdjustmentQueryOptions(id).queryFn,
});
```

---

## 5. Flow Diagram

### Create → Approve flow

```mermaid
flowchart TD
    A[User creates adjustment session] --> B[DRAFT: Add items]
    B --> C[DRAFT: Submit]
    C --> D[PENDING: Manager reviews]
    D --> E{Manager decision}
    E -->|Approve| F[Stock committed + StockMovement created]
    E -->|Reject| G[REJECTED: reason recorded]
    G --> H[Creator revises]
    H --> B
    E -->|Cancel| I[CANCELLED: no stock impact]
```

---

## 6. Edge Cases (from BE)

| Case                                       | UX handling                                            |
| ------------------------------------------ | ------------------------------------------------------ |
| 409 drift at approval                      | Toast "Stok berubah sejak diajukan" + prompt to revise |
| 409 active count at create                 | Toast "Lokasi sedang opname" + link to count session   |
| 409 active adjustment at monitoring adjust | Toast "Lokasi sedang dalam sesi adjustment" + link     |
| 409 duplicate entity in session            | Toast "Item sudah ada di sesi ini"                     |
| 400 non-DRAFT add item                     | Disable add button when not DRAFT                      |
| 403 non-MANAGER approve/reject             | Hide action buttons for non-MANAGER                    |
