import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { withoutControlText } from "../../../lib/control-text.js";
import {
  PurchaseOrderChargeTypeEnumSchema,
  PurchaseOrderRevisionStatusEnumSchema,
  PurchaseOrderRevisionTypeEnumSchema,
  PurchaseOrderStatusEnumSchema,
} from "../../../enums.js";

// PO Revision (transaction-control README BR19–BR25, BR29; api.md → Revision read, Revision approve and return, Revision withdraw).
// This file imports no PO schema: po.schema.ts, amend.schema.ts, and approval.schema.ts import it.

/** data.md → Bounds: at most 100 revisions per PO (the 101st request answers 422 `PO_REVISION_LIMIT`); the list has no paging. */
export const PURCHASE_ORDER_REVISION_MAX = 100;

/** The kind of an approval inbox row (api.md → Response fields): a new PO, or the type of the pending revision. */
export const PURCHASE_ORDER_APPROVAL_KIND = ["NEW_PO", "REVISION", "SPLIT", "CANCEL_REMAINDER"] as const;
export const PurchaseOrderApprovalKindSchema = z.enum(PURCHASE_ORDER_APPROVAL_KIND);
export type PurchaseOrderApprovalKindDTO = z.infer<typeof PurchaseOrderApprovalKindSchema>;

/** The group of one compare row (api.md → Revision read). */
export const PURCHASE_ORDER_REVISION_CHANGE_GROUP = ["HEADER", "LINE", "CHARGE", "TERM"] as const;
export type PurchaseOrderRevisionChangeGroupDTO = (typeof PURCHASE_ORDER_REVISION_CHANGE_GROUP)[number];

/** A quantity on the wire that keeps the column scale: a non-negative decimal string (data.md → History row shape). */
export const PurchaseOrderDecimalStringSchema = z.string().max(40).regex(/^\d+(\.\d+)?$/, "Angka desimal tidak valid");
export type PurchaseOrderDecimalStringDTO = z.infer<typeof PurchaseOrderDecimalStringSchema>;

/**
 * A reason of a return or a withdraw (BR21, BR29): the control characters go before the length check (S26), then the trim,
 * so a reason of such characters is empty (400) and no stored reason holds a character that splits a log line.
 */
export const PurchaseOrderRevisionReasonSchema = z.string({ error: "Alasan wajib diisi" })
  .transform(withoutControlText)
  .pipe(z.string().trim().min(1, "Alasan wajib diisi").max(500, "Alasan maksimal 500 karakter"));
export type PurchaseOrderRevisionReasonDTO = z.infer<typeof PurchaseOrderRevisionReasonSchema>;

// S11: one key per attempt. The service lowercases it before the lookup, the hash, and the stored row (L469).
const RevisionIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");

/** The text parts of `POST /:slug/revisions/:revision_slug/approve`. The file parts `document` and `document_b` are read by the controller. */
export const RequestPurchaseOrderRevisionApproveFormSchema = z.object({
  idempotency_key: RevisionIdempotencyKeySchema,
}).strict();
export type RequestPurchaseOrderRevisionApproveFormDTO = z.input<typeof RequestPurchaseOrderRevisionApproveFormSchema>;

/** `POST /:slug/revisions/:revision_slug/return` (BR21). */
export const RequestPurchaseOrderRevisionReturnSchema = z.object({
  reason: PurchaseOrderRevisionReasonSchema,
  idempotency_key: RevisionIdempotencyKeySchema,
}).strict();
export type RequestPurchaseOrderRevisionReturnDTO = z.input<typeof RequestPurchaseOrderRevisionReturnSchema>;

/** `POST /:slug/revisions/:revision_slug/withdraw` (BR29). */
export const RequestPurchaseOrderRevisionWithdrawSchema = z.object({
  reason: PurchaseOrderRevisionReasonSchema,
  idempotency_key: RevisionIdempotencyKeySchema,
}).strict();
export type RequestPurchaseOrderRevisionWithdrawDTO = z.input<typeof RequestPurchaseOrderRevisionWithdrawSchema>;

export const ParamPurchaseOrderRevisionSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  revision_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderRevisionDTO = z.infer<typeof ParamPurchaseOrderRevisionSchema>;

/** The `revision_outcome` of an amend or cancel response: APPLIED holds the number, PENDING holds null (api.md → Revision classification). */
export const PurchaseOrderRevisionOutcomeSchema = z.object({
  revision_slug: z.string(),
  type: PurchaseOrderRevisionTypeEnumSchema,
  status: z.enum(["APPLIED", "PENDING"]),
  revision_no: z.number().int().min(1).nullable(),
}).strict().superRefine((value, ctx) => {
  if ((value.status === "APPLIED") !== (value.revision_no !== null)) {
    ctx.addIssue({ code: "custom", path: ["revision_no"], message: "Nomor revisi hanya untuk revisi yang berlaku" });
  }
});
export type PurchaseOrderRevisionOutcomeDTO = z.infer<typeof PurchaseOrderRevisionOutcomeSchema>;

/** The waiting revision on the PO detail and the approval row (api.md → Response fields). */
export const PurchaseOrderPendingRevisionSchema = z.object({
  slug: z.string(),
  type: PurchaseOrderRevisionTypeEnumSchema,
  reason: z.string(),
  requested_by: z.string(),
  requested_by_name: z.string().nullable(),
  requested_at: zDate,
  viewer_can_decide: z.boolean(),
  viewer_can_withdraw: z.boolean(),
}).strict();
export type PurchaseOrderPendingRevisionDTO = z.infer<typeof PurchaseOrderPendingRevisionSchema>;

/** The split family on the PO detail: the base number, the suffix of this PO, and every PO of the family ordered by suffix (BR26). */
export const PurchaseOrderSplitFamilySchema = z.object({
  base_number: z.string().min(1),
  suffix: z.string().regex(/^[A-Z]$/, "Akhiran split harus satu huruf besar"),
  family: z.array(z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    status: PurchaseOrderStatusEnumSchema,
  }).strict()).min(1),
}).strict();
export type PurchaseOrderSplitFamilyDTO = z.infer<typeof PurchaseOrderSplitFamilySchema>;

/** One row of `GET /:slug/revisions` (api.md → Revision read). `decided_*` names the actor that closed the row. */
export const ResponsePurchaseOrderRevisionSchema = z.object({
  slug: z.string(),
  type: PurchaseOrderRevisionTypeEnumSchema,
  status: PurchaseOrderRevisionStatusEnumSchema,
  revision_no: z.number().int().min(1).nullable(),
  reason: z.string(),
  requested_by: z.string(),
  requested_by_name: z.string().nullable(),
  requested_at: zDate,
  decided_by: z.string().nullable(),
  decided_by_name: z.string().nullable(),
  decided_at: zDate.nullable(),
  // The reason of a return or a withdraw; null otherwise.
  close_reason: z.string().nullable(),
  child_po: z.object({ slug: z.string(), po_number: z.string() }).strict().nullable(),
}).strict();
export type ResponsePurchaseOrderRevisionDTO = z.infer<typeof ResponsePurchaseOrderRevisionSchema>;

export const ResponsePurchaseOrderRevisionListSchema = z.object({
  items: z.array(ResponsePurchaseOrderRevisionSchema).max(PURCHASE_ORDER_REVISION_MAX),
}).strict();
export type ResponsePurchaseOrderRevisionListDTO = z.infer<typeof ResponsePurchaseOrderRevisionListSchema>;

const CompareValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** One compare row (before, after) of a changed field (BR19). `line_slug` is null outside the LINE group. */
export const PurchaseOrderRevisionChangeSchema = z.object({
  group: z.enum(PURCHASE_ORDER_REVISION_CHANGE_GROUP),
  key: z.string().min(1),
  label: z.string(),
  line_slug: z.string().nullable(),
  before: CompareValueSchema,
  after: CompareValueSchema,
}).strict();
export type PurchaseOrderRevisionChangeDTO = z.infer<typeof PurchaseOrderRevisionChangeSchema>;

/**
 * The print model of a proposed state: header, lines, charges, and payment terms (data.md → Snapshot shape). The rows are JSON
 * objects on purpose: the BE track owns the key set of the print, and the screen reads them by name.
 */
export const PurchaseOrderRevisionPrintModelSchema = z.object({
  header: z.record(z.string(), z.json()),
  lines: z.array(z.record(z.string(), z.json())),
  charges: z.array(z.record(z.string(), z.json())),
  payment_terms: z.array(z.record(z.string(), z.json())),
}).strict();
export type PurchaseOrderRevisionPrintModelDTO = z.infer<typeof PurchaseOrderRevisionPrintModelSchema>;

/** The wire choices of a split (data.md → Enums): what happens to a FIXED charge, and where PO B takes its payment terms (BR24, BR28). */
export const PURCHASE_SPLIT_CHARGE_MODE = ["KEEP_ON_A", "MOVE_TO_B", "DIVIDE"] as const;
export type PurchaseSplitChargeModeDTO = (typeof PURCHASE_SPLIT_CHARGE_MODE)[number];
export const PURCHASE_SPLIT_TERMS_B_MODE = ["COPY_PATTERN", "MANUAL"] as const;
export type PurchaseSplitTermsBModeDTO = (typeof PURCHASE_SPLIT_TERMS_B_MODE)[number];

/** The read of a pending or applied `SPLIT` row (api.md → Revision read, `split`). Percent charges have `mode` null. */
export const PurchaseOrderRevisionSplitReadSchema = z.object({
  lines: z.array(z.object({
    item_slug: z.string(),
    item_name: z.string(),
    unit: z.string(),
    quantity_a: PurchaseOrderDecimalStringSchema,
    quantity_b: PurchaseOrderDecimalStringSchema,
  }).strict()),
  charges: z.array(z.object({
    charge_slug: z.string(),
    label: z.string(),
    charge_type: PurchaseOrderChargeTypeEnumSchema,
    mode: z.enum(PURCHASE_SPLIT_CHARGE_MODE).nullable(),
    amount_a: z.number().nonnegative(),
    amount_b: z.number().nonnegative(),
  }).strict()),
  terms_b_mode: z.enum(PURCHASE_SPLIT_TERMS_B_MODE),
  terms_b: z.array(z.object({
    percent_of_total: z.number(),
    due_date: zDate,
    amount: z.number().nonnegative(),
  }).strict()),
  proposed_b: PurchaseOrderRevisionPrintModelSchema,
}).strict();
export type PurchaseOrderRevisionSplitReadDTO = z.infer<typeof PurchaseOrderRevisionSplitReadSchema>;

/** `GET /:slug/revisions/:revision_slug`: the list row plus the compare rows, the proposed state, the split, and the viewer flags. */
export const ResponsePurchaseOrderRevisionDetailSchema = ResponsePurchaseOrderRevisionSchema.extend({
  changes: z.array(PurchaseOrderRevisionChangeSchema),
  // Null for APPLIED, RETURNED, WITHDRAWN, and CANCEL_REMAINDER rows.
  proposed: PurchaseOrderRevisionPrintModelSchema.nullable(),
  // Null unless the type is SPLIT.
  split: PurchaseOrderRevisionSplitReadSchema.nullable(),
  viewer_can_decide: z.boolean(),
  viewer_can_withdraw: z.boolean(),
}).strict();
export type ResponsePurchaseOrderRevisionDetailDTO = z.infer<typeof ResponsePurchaseOrderRevisionDetailSchema>;
