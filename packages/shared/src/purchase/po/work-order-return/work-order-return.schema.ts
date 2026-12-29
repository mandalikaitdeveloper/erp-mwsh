import { z } from "zod";
import { PurchaseOrderDecimalStringSchema, PurchaseOrderRevisionReasonSchema } from "../revision/revision.schema.js";

// Return of WOs of a draft PO to PPIC (transaction-control README BR9–BR11; api.md → Work order return).
// This file imports no PO schema; the routes mount under the PO resource (`/:slug/work-order-returns`).

/** BR9, data.md → Bounds: the PU1 line bound. */
export const PURCHASE_WORK_ORDER_RETURN_MAX_WORK_ORDERS = 100;

/** The outcome of one WO in the preview: its allocation leaves the draft, or stays (api.md → Work order return). */
export const PURCHASE_WORK_ORDER_RETURN_OUTCOME = ["RETURNED", "KEPT"] as const;
export type PurchaseWorkOrderReturnOutcomeDTO = (typeof PURCHASE_WORK_ORDER_RETURN_OUTCOME)[number];

const workOrderIds = z.array(z.number().int().positive())
  .min(1, "Pilih minimal 1 WO")
  .max(PURCHASE_WORK_ORDER_RETURN_MAX_WORK_ORDERS, "Maksimal 100 WO sekali kembali")
  .superRefine((ids, ctx) => {
    const seen = new Set<number>();
    ids.forEach((id, index) => {
      if (seen.has(id)) ctx.addIssue({ code: "custom", path: [index], message: "WO tidak boleh duplikat" });
      seen.add(id);
    });
  });

/** `POST /:slug/work-order-returns/preview`: writes nothing. Another version than the stored one answers 409. */
export const RequestPurchaseOrderWorkOrderReturnPreviewSchema = z.object({
  expected_version: z.number().int().positive(),
  work_order_ids: workOrderIds,
}).strict();
export type RequestPurchaseOrderWorkOrderReturnPreviewDTO = z.input<typeof RequestPurchaseOrderWorkOrderReturnPreviewSchema>;

/** `POST /:slug/work-order-returns` (BR9): the preview body plus the reason and the key of one attempt (S11). */
export const RequestPurchaseOrderWorkOrderReturnSchema = RequestPurchaseOrderWorkOrderReturnPreviewSchema.extend({
  reason: PurchaseOrderRevisionReasonSchema,
  idempotency_key: z.uuid("Idempotency key harus UUID"),
}).strict();
export type RequestPurchaseOrderWorkOrderReturnDTO = z.input<typeof RequestPurchaseOrderWorkOrderReturnSchema>;

/** The impact of a return (BR10). Quantities are decimal strings in the line unit. */
export const ResponsePurchaseOrderWorkOrderReturnPreviewSchema = z.object({
  work_orders: z.array(z.object({
    work_order_id: z.number().int().positive(),
    item_name: z.string(),
    unit: z.string(),
    allocated_qty: PurchaseOrderDecimalStringSchema,
    outcome: z.enum(PURCHASE_WORK_ORDER_RETURN_OUTCOME),
  }).strict()),
  lines: z.array(z.object({
    line_slug: z.string(),
    item_name: z.string(),
    ordered_qty_before: PurchaseOrderDecimalStringSchema,
    ordered_qty_after: PurchaseOrderDecimalStringSchema,
    removed: z.boolean(),
  }).strict()),
  draft_deleted: z.boolean(),
}).strict();
export type ResponsePurchaseOrderWorkOrderReturnPreviewDTO = z.infer<typeof ResponsePurchaseOrderWorkOrderReturnPreviewSchema>;

/** Slugs and ids only (L648). `version` is null when the draft was deleted by the return. */
export const ResponsePurchaseOrderWorkOrderReturnSchema = z.object({
  po: z.object({
    slug: z.string(),
    version: z.number().int().positive().nullable(),
    deleted: z.boolean(),
  }).strict(),
  returned_work_order_ids: z.array(z.number().int().positive()).min(1),
  replayed: z.boolean(),
}).strict();
export type ResponsePurchaseOrderWorkOrderReturnDTO = z.infer<typeof ResponsePurchaseOrderWorkOrderReturnSchema>;
