import { z } from "zod";

export const OUTLET_POS_HEADERS = { sku: "SKU", qty: "QTY", soldAt: "SOLD_AT" } as const;

export const OUTLET_COUNT_STATUS = ["DRAFT", "COUNTING", "RECONCILING", "REVIEW", "APPROVED", "CANCELLED"] as const;
export const OutletCountStatusSchema = z.enum(OUTLET_COUNT_STATUS);
export type OutletCountStatusDTO = z.infer<typeof OutletCountStatusSchema>;

export const OUTLET_COUNT_ITEM_STATUS = ["PENDING", "COUNTED", "RECONCILED", "APPROVED", "REJECTED"] as const;
export const OutletCountItemStatusSchema = z.enum(OUTLET_COUNT_ITEM_STATUS);
export type OutletCountItemStatusDTO = z.infer<typeof OutletCountItemStatusSchema>;

export const RequestOutletCountSchema = z.object({
    location_id: z.number({ error: "Lokasi wajib diisi" }).int().positive("Lokasi wajib diisi"),
    pic_account_id: z.string({ error: "PIC wajib dipilih" }).uuid("PIC wajib dipilih"),
    scheduled_for: z.coerce.date().optional(),
    notes: z.string().max(1000).optional(),
});
export type RequestOutletCountDTO = z.input<typeof RequestOutletCountSchema>;

export const RequestSetItemQtySchema = z.object({
    qty_physical: z
        .number({ error: "Qty fisik harus >= 0" })
        .int("Qty harus bilangan bulat")
        .nonnegative("Qty fisik harus >= 0"),
});
export type RequestSetItemQtyDTO = z.input<typeof RequestSetItemQtySchema>;

export const RequestAddItemRowSchema = z.object({
    fg_id: z.number({ error: "FG wajib diisi" }).int().positive("FG wajib diisi"),
});
export type RequestAddItemRowDTO = z.input<typeof RequestAddItemRowSchema>;

export const RequestRejectItemSchema = z.object({
    note: z.string().min(1, "Alasan reject wajib diisi").max(255),
});
export type RequestRejectItemDTO = z.input<typeof RequestRejectItemSchema>;

export const RequestReasonSchema = z.object({
    reason: z.string().min(1, "Alasan wajib diisi").max(255),
});
export type RequestReasonDTO = z.input<typeof RequestReasonSchema>;

export const RequestApplyPOSImportSchema = z.object({
    import_id: z.string().uuid(),
});
export type RequestApplyPOSImportDTO = z.input<typeof RequestApplyPOSImportSchema>;

export const OUTLET_COUNT_SORT_KEYS = [
    "created_at", "updated_at", "approved_at", "doc_number", "scheduled_for",
] as const;

export const QueryOutletCountSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: OutletCountStatusSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    pic_account_id: z.string().uuid().optional(),
    period: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    sortBy: z.enum(OUTLET_COUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    id: z.coerce.number().int().positive().optional(),
});
export type QueryOutletCountDTO = z.infer<typeof QueryOutletCountSchema>;

const InlineFGSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

const InlineOutletSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const InlinePICAccountSchema = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
});

const InlinePOSImportSchema = z.object({
    import_id: z.string(),
    matched: z.number(),
    unmatched: z.number(),
    period_start: z.string().nullable(),
    period_end: z.string().nullable(),
});

export const ResponseOutletCountItemSchema = z.object({
    id: z.number(),
    fg: InlineFGSchema,
    qty_system_start: z.number().int(),
    qty_physical: z.number().int().nullable(),
    qty_pos_sold: z.number().int().nullable(),
    qty_expected: z.number().int().nullable(),
    qty_variance: z.number().int().nullable(),
    status: OutletCountItemStatusSchema,
    note: z.string().nullable(),
    counted_by: z.string().nullable(),
    counted_at: z.coerce.date().nullable(),
    approved_by: z.string().nullable(),
    approved_at: z.coerce.date().nullable(),
    rejected_at: z.coerce.date().nullable(),
    reject_reason: z.string().nullable(),
    movement_id: z.number().nullable(),
});
export type ResponseOutletCountItemDTO = z.infer<typeof ResponseOutletCountItemSchema>;

export const ResponseOutletCountListItemSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    location: InlineOutletSchema,
    status: OutletCountStatusSchema,
    items_count: z.number(),
    counted_count: z.number(),
    reconciled_count: z.number(),
    approved_count: z.number(),
    rejected_count: z.number(),
    variance_total: z.coerce.number(),
    scheduled_for: z.coerce.date().nullable(),
    period: z.string().nullable(),
    pic_account: InlinePICAccountSchema.nullable(),
    revision_count: z.number(),
    accuracy_rate: z.number().nullable(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
});
export type ResponseOutletCountListItemDTO = z.infer<typeof ResponseOutletCountListItemSchema>;

export const ResponseOutletCountSchema = ResponseOutletCountListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseOutletCountItemSchema),
    counting_started_at: z.coerce.date().nullable(),
    counting_started_by: z.string().nullable(),
    reconciling_started_at: z.coerce.date().nullable(),
    reconciling_started_by: z.string().nullable(),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    approved_by: z.string().nullable(),
    pos_import: InlinePOSImportSchema.nullable(),
    created_by: z.string(),
    updated_at: z.coerce.date(),
});
export type ResponseOutletCountDTO = z.infer<typeof ResponseOutletCountSchema>;

export const ResponsePOSPreviewSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
    matched: z.number(),
    unmatched: z.number(),
    period_start: z.string().nullable(),
    period_end: z.string().nullable(),
});
export type ResponsePOSPreviewDTO = z.infer<typeof ResponsePOSPreviewSchema>;

export const ResponsePOSPreviewRowSchema = z.object({
    index: z.number(),
    sku: z.string(),
    qty: z.number(),
    sold_at: z.string().nullable(),
    matched_fg_id: z.number().nullable(),
    errors: z.array(z.string()),
});

export const ResponsePOSPreviewRowsSchema = z.object({
    import_id: z.string(),
    created_at: z.coerce.date(),
    rows: z.array(ResponsePOSPreviewRowSchema),
});
export type ResponsePOSPreviewRowsDTO = z.infer<typeof ResponsePOSPreviewRowsSchema>;

export const ResponsePOSApplySchema = z.object({
    matched: z.number(),
    unmatched: z.number(),
    summary: z.array(
        z.object({
            fg_id: z.number(),
            fg_code: z.string(),
            qty_pos_sold: z.number(),
            qty_expected: z.number(),
            qty_variance: z.number(),
        }),
    ),
    unmatched_skus: z.array(z.object({ sku: z.string(), qty: z.number() })),
});
export type ResponsePOSApplyDTO = z.infer<typeof ResponsePOSApplySchema>;
