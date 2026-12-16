import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import {
  PurchaseRejectFollowupOutcomeEnumSchema,
  PurchaseRejectFollowupStatusEnumSchema,
} from "../../../enums.js";
import { ResponseQCDecisionDefectSchema } from "../../../qc/incoming/decision-defect.schema.js";

// Reject follow-up wire contract (docs/modules/purchase/receipt-flow/api.md).
// POST /api/app/purchase/po/:slug/reject-followups/:followupSlug records the outcome of one REJECT decision.

export const ParamPurchaseRejectFollowupSchema = z.strictObject({
  slug: z.string().trim().min(1).max(255),
  followupSlug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseRejectFollowupDTO = z.infer<typeof ParamPurchaseRejectFollowupSchema>;

// REPLACE lowers the received quantity by the rejected quantity; CLOSE_SHORT keeps it. The server sets status and actors.
export const RequestPurchaseRejectFollowupSchema = z.strictObject({
  idempotency_key: z.uuid("Kunci perintah harus UUID"),
  expected_version: z.number({ error: "Versi PO harus berupa angka" }).int("Versi PO harus bilangan bulat").positive("Versi PO harus > 0"),
  outcome: PurchaseRejectFollowupOutcomeEnumSchema,
  reason: z.string({ error: "Catatan wajib diisi" }).trim().min(1, "Catatan wajib diisi").max(500, "Catatan maksimal 500 karakter"),
});
export type RequestPurchaseRejectFollowupDTO = z.input<typeof RequestPurchaseRejectFollowupSchema>;

// One row of the PO detail. A VOIDED row is history: the UI shows it without actions.
export const ResponsePurchaseRejectFollowupSchema = z.object({
  slug: z.string(),
  po_item_slug: z.string(),
  lot_code: z.string(),
  qc_incoming_code: z.string(),
  reject_qty: z.number().positive(),
  // The server joins the baris cacat of a new decision; a decision from before lot-inspection keeps its typed text.
  qc_reason: z.string().nullable(),
  // Additive (lot-inspection BR48): the baris cacat of the decision; empty for an older decision.
  defects: z.array(ResponseQCDecisionDefectSchema).optional(),
  status: PurchaseRejectFollowupStatusEnumSchema,
  outcome: PurchaseRejectFollowupOutcomeEnumSchema.nullable(),
  reason: z.string().nullable(),
  decided_by: z.string().nullable(),
  decided_at: zDate.nullable(),
  voided_by: z.string().nullable(),
  voided_at: zDate.nullable(),
  // The reason of the QC decision correction that voided the follow-up.
  voided_reason: z.string().nullable(),
  // Server-computed (BR16): PENDING, the viewer holds the order key of the PO category, and did not make the QC decision.
  viewer_can_follow_up: z.boolean(),
});
export type ResponsePurchaseRejectFollowupDTO = z.infer<typeof ResponsePurchaseRejectFollowupSchema>;

// Command response: the decided follow-up and the new PO version.
export const ResponsePurchaseRejectFollowupDecisionSchema = z.object({
  followup: z.object({
    slug: z.string(),
    status: z.literal("DONE"),
    outcome: PurchaseRejectFollowupOutcomeEnumSchema,
    reason: z.string(),
    decided_by: z.string(),
    decided_at: zDate,
  }),
  version: z.number().int().positive(),
  // True when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponsePurchaseRejectFollowupDecisionDTO = z.infer<typeof ResponsePurchaseRejectFollowupDecisionSchema>;
