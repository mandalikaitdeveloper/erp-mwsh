import { z } from "zod";

export const FGTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferDestKindSchema = z.enum(["WAREHOUSE", "OUTLET"]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);

export const RequestFGTransferItemSchema = z.object({
    fg_id: z.number().int().positive(),
    qty_requested: z.number().int().positive(),
});

export const RequestFGTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        dest_kind: TransferDestKindSchema,
        notes: z.string().max(500).optional(),
        items: z.array(RequestFGTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateFGTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestFGTransferItemSchema).min(1).optional(),
});

export const RequestUpdateFGTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().int().min(0).optional(),
    qty_fulfilled: z.number().int().min(0).optional(),
    qty_missing: z.number().int().min(0).optional(),
    qty_rejected: z.number().int().min(0).optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateFGTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateFGTransferStatusSchema = z.object({
    status: FGTransferStatusSchema,
    items: z.array(RequestUpdateFGTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateFGTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});

export const QueryFGTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: FGTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    dest_kind: TransferDestKindSchema.optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const ResponseFGTransferItemSchema = z.object({
    id: z.number(),
    fg_id: z.number(),
    fg_code: z.string(),
    fg_name: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseFGTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseFGTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseFGTransferDestSchema = ResponseFGTransferLocationSchema.extend({
    kind: TransferDestKindSchema,
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: FGTransferStatusSchema.nullable(),
    to_status: FGTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseFGTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseFGTransferLocationSchema,
    dest: ResponseFGTransferDestSchema,
    status: FGTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseFGTransferItemSchema),
    photos: z.array(ResponseFGTransferPhotoSchema),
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

export type RequestFGTransferDTO = z.infer<typeof RequestFGTransferSchema>;
export type RequestFGTransferItemDTO = z.infer<typeof RequestFGTransferItemSchema>;
export type RequestUpdateFGTransferDTO = z.infer<typeof RequestUpdateFGTransferSchema>;
export type RequestUpdateFGTransferStatusDTO = z.infer<typeof RequestUpdateFGTransferStatusSchema>;
export type RequestUpdateFGTransferStatusItemDTO = z.infer<typeof RequestUpdateFGTransferStatusItemSchema>;
export type QueryFGTransferDTO = z.infer<typeof QueryFGTransferSchema>;
export type ResponseFGTransferDTO = z.infer<typeof ResponseFGTransferSchema>;
export type ResponseFGTransferItemDTO = z.infer<typeof ResponseFGTransferItemSchema>;
export type ResponseFGTransferPhotoDTO = z.infer<typeof ResponseFGTransferPhotoSchema>;
export type ResponseTransferHistoryEntryDTO = z.infer<typeof ResponseTransferHistoryEntrySchema>;
export type FGTransferStatus = z.infer<typeof FGTransferStatusSchema>;
export type TransferDestKind = z.infer<typeof TransferDestKindSchema>;
export type TransferPhotoStage = z.infer<typeof TransferPhotoStageSchema>;
