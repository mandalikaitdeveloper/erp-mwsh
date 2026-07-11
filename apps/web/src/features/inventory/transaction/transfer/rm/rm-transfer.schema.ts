import { z } from "zod";

export const RMTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);

export const RequestRMTransferItemSchema = z.object({
    rm_id: z.number().int().positive(),
    qty_requested: z.number().positive(),
});

export const RequestRMTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        notes: z.string().max(500).optional(),
        items: z.array(RequestRMTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateRMTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestRMTransferItemSchema).min(1).optional(),
});

export const RequestUpdateRMTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().nonnegative().optional(),
    qty_fulfilled: z.number().nonnegative().optional(),
    qty_missing: z.number().nonnegative().optional(),
    qty_rejected: z.number().nonnegative().optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateRMTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateRMTransferStatusSchema = z.object({
    status: RMTransferStatusSchema,
    items: z.array(RequestUpdateRMTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateRMTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});

export const RMTransferParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

export const QueryRMTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: RMTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const ResponseRMTransferItemSchema = z.object({
    id: z.number(),
    rm_id: z.number(),
    rm_barcode: z.string().nullable(),
    rm_name: z.string(),
    unit: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseRMTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseRMTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: RMTransferStatusSchema.nullable(),
    to_status: RMTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseRMTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseRMTransferLocationSchema,
    dest: ResponseRMTransferLocationSchema,
    status: RMTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseRMTransferItemSchema),
    photos: z.array(ResponseRMTransferPhotoSchema),
    history: z.array(ResponseTransferHistoryEntrySchema),
    approved_at: z.string().nullable(),  approved_by: z.string().nullable(),
    shipped_at: z.string().nullable(),   shipped_by: z.string().nullable(),
    received_at: z.string().nullable(),  received_by: z.string().nullable(),
    fulfilled_at: z.string().nullable(), fulfilled_by: z.string().nullable(),
    cancelled_at: z.string().nullable(), cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    created_by: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
});

export type RequestRMTransferDTO = z.infer<typeof RequestRMTransferSchema>;
export type RequestRMTransferItemDTO = z.infer<typeof RequestRMTransferItemSchema>;
export type RequestUpdateRMTransferDTO = z.infer<typeof RequestUpdateRMTransferSchema>;
export type RequestUpdateRMTransferStatusDTO = z.infer<typeof RequestUpdateRMTransferStatusSchema>;
export type RequestUpdateRMTransferStatusItemDTO = z.infer<typeof RequestUpdateRMTransferStatusItemSchema>;
export type RequestUpdateRMTransferStatusPhotoDTO = z.infer<typeof RequestUpdateRMTransferStatusPhotoSchema>;
export type QueryRMTransferDTO = z.infer<typeof QueryRMTransferSchema>;
export type RMTransferParamDTO = z.infer<typeof RMTransferParamSchema>;
export type ResponseRMTransferDTO = z.infer<typeof ResponseRMTransferSchema>;
export type ResponseRMTransferItemDTO = z.infer<typeof ResponseRMTransferItemSchema>;
export type ResponseRMTransferPhotoDTO = z.infer<typeof ResponseRMTransferPhotoSchema>;
export type ResponseRMTransferLocationDTO = z.infer<typeof ResponseRMTransferLocationSchema>;
export type ResponseTransferHistoryEntryDTO = z.infer<typeof ResponseTransferHistoryEntrySchema>;
export type RMTransferStatus = z.infer<typeof RMTransferStatusSchema>;
export type TransferPhotoStage = z.infer<typeof TransferPhotoStageSchema>;
