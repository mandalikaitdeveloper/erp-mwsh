import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { withoutControlText } from "../../lib/control-text.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { UnitPriceSchema } from "../../lib/unit-price.js";
import { ResponsePurchaseApprovalSchema } from "../approval/approval.schema.js";
import { PurchaseOrderDateRuleSchema, PurchaseOrderNumberSchema } from "./po-date-rule.js";
import { PurchaseOrderNumberSeriesSchema } from "./po-number-series.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderSource,
  PurchaseOrderStatus,
  PurchaseReceiptType,
  RM_WORK_ORDER_PRIORITY,
  SupplierCurrency,
  PurchaseOrderChargeTypeEnumSchema,
  PurchaseChargeBilledByEnumSchema,
  PurchaseChargeTreatmentEnumSchema,
  PurchaseOrderPaymentStatusEnumSchema,
  PurchaseOrderPaymentTermStatusEnumSchema,
  PurchaseOrderPaymentRecordStatusEnumSchema,
  PurchaseOrderPaymentSourceEnumSchema,
  PurchaseOrderPaymentRemainderChoiceEnumSchema,
  PurchaseOrderTermDocumentTypeEnumSchema,
  PurchaseOrderRevisionTypeEnumSchema,
} from "../../enums.js";
import { ResponsePurchaseOrderTermDocumentSchema } from "./term-document/term-document.schema.js";
import { ResponsePurchaseRejectFollowupSchema } from "./reject-followup/reject-followup.schema.js";
import { PurchaseItemQuantitiesSchema } from "./item-quantities.schema.js";
import { purchaseItemLineFields } from "./item-options.schema.js";
import { ResponsePurchaseOrderActiveSignedDocumentSchema } from "./signed-document/signed-document.schema.js";
import {
  PurchaseOrderApprovalKindSchema,
  PurchaseOrderDecimalStringSchema,
  PurchaseOrderPendingRevisionSchema,
  PurchaseOrderSplitFamilySchema,
} from "./revision/revision.schema.js";
export const PurchaseQuantitySchema = z.number().finite().min(0.01).max(1_000_000_000)
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
export type PurchaseQuantityDTO = z.infer<typeof PurchaseQuantitySchema>;
export const PurchaseExchangeRateSchema = z.number().finite().min(0.000001).max(1_000_000)
  .refine(hasMaxDecimals(6), "Maksimal 6 angka desimal");
export type PurchaseExchangeRateDTO = z.infer<typeof PurchaseExchangeRateSchema>;
const PurchasePercentSchema = z.number().finite().min(0.01, "Persentase minimal 0.01").max(100, "Persentase maksimal 100")
  .refine(hasMaxDecimals(2), "Maksimal 2 angka di belakang koma");
const PurchaseOrderPaymentTermAuditSchema = z.object({
  slug: z.string().nullable(), percent_of_total: z.number(), due_date: zDate,
  amount: z.number().nonnegative(), amount_idr: z.number().nonnegative(),
  status: PurchaseOrderPaymentTermStatusEnumSchema, paid_at: zDate.nullable(),
  paid_by: z.string().nullable(), sort_order: z.number().int().nonnegative(),
});

// Money/quantity fields that may legitimately be zero (a fully-allocated line has
// manual_qty 0, a charge may be 0). Same 2-decimal precision rule as
// PurchaseQuantitySchema (columns are Decimal(18,2)), but without its min(0.01)
// floor. Unit prices use UnitPriceSchema (4 decimals) instead.
export const PurchaseNonnegativeDecimalSchema = z
  .number()
  .finite()
  .min(0)
  .max(1_000_000_000)
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
export type PurchaseNonnegativeDecimalDTO = z.infer<typeof PurchaseNonnegativeDecimalSchema>;
export const PurchasePositiveMoneySchema = PurchaseNonnegativeDecimalSchema.refine((value) => value > 0, "Nominal wajib lebih dari 0");

// QC Incoming supplier coverage (additive, optional on PO responses until the QC readers fill it).
// supplier_received = net receipts + net count corrections;
// supplier_open = max(ordered − cancelled − supplier_received − legacy_settled_missing, 0).
// Goods Issue, loans, and quality decisions do not change supplier coverage.
const PurchaseCoverageQuantitySchema = z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER)
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
export const PurchaseOrderQCSummarySchema = z.object({
  // Quantity allocated to active Incoming documents that QC did not receive yet.
  active_incoming_qty: PurchaseCoverageQuantitySchema,
  // Net quantity received through QC Incoming (receipts minus RECEIVE corrections).
  received_qc_qty: PurchaseCoverageQuantitySchema,
  // Net count corrections; negative is a shortage that the supplier still owes.
  count_adjustment_qty: z.number().finite().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER)
    .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal"),
  // Physical quantity still in QC custody (GOOD + HOLD + REJECT); not operational stock.
  in_qc_qty: PurchaseCoverageQuantitySchema,
  supplier_received_qty: PurchaseCoverageQuantitySchema,
  legacy_settled_missing_qty: PurchaseCoverageQuantitySchema,
  supplier_open_qty: PurchaseCoverageQuantitySchema,
});
export type PurchaseOrderQCSummaryDTO = z.infer<typeof PurchaseOrderQCSummarySchema>;
export type PurchasePositiveMoneyDTO = z.infer<typeof PurchasePositiveMoneySchema>;

export const PurchaseOrderChargeInputSchema = z.object({
  label: z.string().trim().min(1, "Label biaya wajib diisi").max(120),
  charge_type: PurchaseOrderChargeTypeEnumSchema,
  percent_value: PurchasePercentSchema.optional(),
  fixed_amount: PurchaseNonnegativeDecimalSchema.optional(),
  category_slug: z.string().trim().min(1, "Jenis biaya wajib dipilih").max(100),
}).superRefine((value, ctx) => {
  const isPresent = (field: unknown): boolean => field !== undefined && field !== "";
  if (value.charge_type === "PERCENT") {
    if (!isPresent(value.percent_value)) ctx.addIssue({ code: "custom", path: ["percent_value"], message: "Persentase wajib diisi" });
    if (isPresent(value.fixed_amount)) ctx.addIssue({ code: "custom", path: ["fixed_amount"], message: "Nominal tetap tidak boleh diisi untuk biaya persentase" });
  } else {
    if (!isPresent(value.fixed_amount) || Number(value.fixed_amount) <= 0) ctx.addIssue({ code: "custom", path: ["fixed_amount"], message: "Nominal tetap wajib lebih dari 0" });
    if (isPresent(value.percent_value)) ctx.addIssue({ code: "custom", path: ["percent_value"], message: "Persentase tidak boleh diisi untuk biaya nominal tetap" });
  }
});
export type PurchaseOrderChargeInputDTO = z.input<typeof PurchaseOrderChargeInputSchema>;

export const PurchaseOrderPaymentTermInputSchema = z.object({
  slug: z.string().trim().min(1).max(255).optional(),
  percent_of_total: PurchasePercentSchema,
  due_date: zDate,
});
export type PurchaseOrderPaymentTermInputDTO = z.input<typeof PurchaseOrderPaymentTermInputSchema>;
export type PurchaseOrderPaymentTermsInputArrayDTO = z.input<typeof PurchaseOrderPaymentTermsInputArraySchema>;
/** The most payment terms a PO keeps: the draft terms, `Ubah PO`, and a term that a payment creates (po-payment-term BR6). */
export const PURCHASE_ORDER_PAYMENT_TERM_LIMIT = 20;
export const PurchaseOrderPaymentTermsInputArraySchema = z
  .array(PurchaseOrderPaymentTermInputSchema)
  .max(PURCHASE_ORDER_PAYMENT_TERM_LIMIT, `Maksimal ${PURCHASE_ORDER_PAYMENT_TERM_LIMIT} termin pembayaran`)
  .superRefine((terms, ctx) => {
    const totalBps = terms.reduce((sum, term) => sum + Math.round(term.percent_of_total * 100), 0);
    if (terms.length > 0 && totalBps !== 10_000) ctx.addIssue({ code: "custom", message: "Total persentase termin pembayaran harus tepat 100%" });
  });

// PU1 wire enums (api.md, G12). The list tab, the Priority summary, the blocker cause, owner, and action, and the bulk outcome.
export const PURCHASE_ORDER_LIST_TAB = ["draft", "waiting_approval", "revision", "ordered", "cancelled"] as const;
export type PurchaseOrderListTabDTO = (typeof PURCHASE_ORDER_LIST_TAB)[number];
export const PURCHASE_ORDER_PRIORITY_SUMMARY = ["PRIORITY", "NON_PRIORITY", "MIXED"] as const;
export type PurchaseOrderPrioritySummaryDTO = (typeof PURCHASE_ORDER_PRIORITY_SUMMARY)[number];
export const PURCHASE_ORDER_BLOCKER_CAUSE = [
  "SUPPLIER_INACTIVE", "LINES_INCOMPLETE", "ITEM_INACTIVE", "WO_QTY_NOTE_MISSING",
  "EXCHANGE_RATE_INVALID", "ETA_MISSING", "PAYMENT_TERMS_INVALID", "IN_APPROVAL",
  // PU2 (draft-flexibility api.md → Blockers): only the previews and PO_ACTION_BLOCKED return these; the PO detail does not.
  "SUPPLIER_NOT_LINKED", "SUPPLIER_PRICE_MISSING", "CURRENCY_ADJUSTMENT_NEEDED", "INCOMPATIBLE_SUPPLIER",
  "CURRENCY_MISMATCH", "PAID_TERM", "LEGACY_LINE", "RESULT_OVER_LIMIT", "SAME_ITEM_OTHER_MONTH_WO",
  "SAME_ITEM_OTHER_WO", "UNALLOCATED_QUANTITY", "QUANTITY_MISMATCH", "NOT_MIXED_PRIORITY", "ONE_ACTIVE_PO_PER_MONTH",
  // PU3 (transaction-control api.md → Blocker): a source unit of the draft is in a Recommendation revision (BR15).
  "RECOMMENDATION_IN_REVISION",
  // draft-move-panel (api.md → Blockers): the MOQ warning, and a move that leaves the origin draft empty.
  "BELOW_MIN_ORDER_QUANTITY", "NOTHING_LEFT_IN_ORIGIN",
] as const;
export type PurchaseOrderBlockerCauseDTO = (typeof PURCHASE_ORDER_BLOCKER_CAUSE)[number];
export const PURCHASE_ORDER_BLOCKER_OWNER = ["PURCHASE_STAFF", "PO_APPROVER", "PPIC"] as const;
export type PurchaseOrderBlockerOwnerDTO = (typeof PURCHASE_ORDER_BLOCKER_OWNER)[number];
export const PURCHASE_ORDER_BLOCKER_ACTION = [
  "CHANGE_SUPPLIER", "COMPLETE_LINES", "REPLACE_ITEM", "FILL_WO_QTY_NOTE",
  "UPDATE_RATE", "FILL_ETA", "SET_PAYMENT_TERMS", "VIEW_APPROVAL",
  "PICK_ACTIVE_SUPPLIER", "ADD_SUPPLIER_LINK", "FILL_PRICE", "FILL_PRICE_IN_DRAFT_CURRENCY", "PICK_SAME_SUPPLIER",
  "PICK_SAME_CURRENCY", "REMOVE_DRAFT_FROM_SELECTION", "REDUCE_DRAFTS", "PPIC_REVISION", "SPLIT_PER_WO",
  "ALLOCATE_ALL_QUANTITY", "MATCH_ORIGINAL_QUANTITY", "USE_LINE_SPLIT", "MOVE_MANUAL_LINES",
  // PU3: wait for the PPIC revision of the source unit.
  "WAIT_PPIC_REVISION",
  // draft-move-panel
  "CHECK_MIN_ORDER_QUANTITY", "KEEP_QUANTITY_IN_ORIGIN",
] as const;
export type PurchaseOrderBlockerActionDTO = (typeof PURCHASE_ORDER_BLOCKER_ACTION)[number];

/**
 * The `details` of a blocker of the cause `RECOMMENDATION_IN_REVISION`, one row per unit in revision (L676): the unit label and the
 * ids of its WOs in ascending order. The blocker row carries `details` as a JSON object; this schema reads that object.
 */
export const PoRecommendationInRevisionDetailsSchema = z.object({
  unit_label: z.string().min(1),
  work_order_ids: z.array(z.number().int().positive()).min(1).superRefine((ids, ctx) => {
    ids.forEach((id, index) => {
      const previous = ids[index - 1];
      if (previous !== undefined && id <= previous) ctx.addIssue({ code: "custom", path: [index], message: "Id WO harus urut naik" });
    });
  }),
});
export type PoRecommendationInRevisionDetailsDTO = z.infer<typeof PoRecommendationInRevisionDetailsSchema>;
export const PURCHASE_ORDER_BULK_OUTCOME = ["SUBMITTED", "PUBLISHED", "FAILED"] as const;
export type PurchaseOrderBulkOutcomeDTO = (typeof PURCHASE_ORDER_BULK_OUTCOME)[number];

export type PurchaseOrderItemInputDTO = z.input<typeof PurchaseOrderItemInputSchema>;
export const PurchaseOrderItemInputSchema = z.object({
  item_slug: z.string().trim().min(1).max(255).optional(),
  // S4-1 (BR18): the line names its item by id, and its unit by id: the item unit or a unit of its conversion (BR6).
  // Quantities and prices of the line are in this unit.
  item_id: z.guid("Item tidak valid"),
  unit_id: z.number("Satuan wajib dipilih").int("Satuan wajib dipilih").positive("Satuan wajib dipilih"),
  ordered_qty: PurchaseQuantitySchema,
  manual_qty: PurchaseNonnegativeDecimalSchema,
  manual_reason: z.string({ error: "Catatan qty beda WO tidak boleh kosong" }).trim().min(1, "Catatan qty beda WO tidak boleh kosong").max(500, "Catatan qty beda WO maksimal 500 karakter").nullable().optional(),
  unit_price: UnitPriceSchema,
  expected_delivery_date: zDate.nullable().optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
  override_reason: z.string({ error: "Catatan override harga tidak boleh kosong" }).trim().min(1, "Catatan override harga tidak boleh kosong").max(500, "Catatan override harga maksimal 500 karakter").nullable().optional(),
  sync_master_price: z.boolean().optional(),
  allocations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        allocated_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100)
    .superRefine((allocations, ctx) => {
      const seen = new Set<number>();
      allocations.forEach((allocation, index) => {
        if (seen.has(allocation.work_order_id)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "work_order_id"],
            message: "Work Order tidak boleh duplikat dalam satu item",
          });
        }
        seen.add(allocation.work_order_id);
      });
    }),
});

// D9 (docs/modules/purchase/po-cancel-allocation-unit/api.md): every quantity of a cancellation is in the PO line unit.
// A plain z.object on purpose: an old API strips `cancel_unit` from a new body.
export const PurchaseOrderCancellationSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  cancel_qty: PurchaseQuantitySchema,
  allocation_cancellations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        cancel_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100)
    // A repeated work_order_id would be validated twice against the same
    // starting cancelled_qty, so both entries pass even when their sum exceeds
    // the allocation, then collide as duplicate ids in one UPDATE ... FROM
    // (VALUES ...) where Postgres applies an arbitrary single row.
    .superRefine((allocations, ctx) => {
      const seen = new Set<number>();
      allocations.forEach((allocation, index) => {
        if (seen.has(allocation.work_order_id)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "work_order_id"],
            message: "Work Order tidak boleh duplikat dalam satu item",
          });
        }
        seen.add(allocation.work_order_id);
      });
    }),
  manual_cancel_qty: z.number().finite().min(0).max(1_000_000_000),
  // BR16: the marker of the new dialog (its allocation buckets are in the line unit). A cancellation with allocation
  // entries and no marker comes from a stale tab and answers 422.
  cancel_unit: z.literal("LINE").optional(),
});
export type PurchaseOrderCancellationDTO = z.infer<typeof PurchaseOrderCancellationSchema>;

export const RequestPurchaseOrderSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  // Deprecated (receipt flow BR7, plan N5): accepted and ignored by the server after T7; a later chore removes it.
  destination_warehouse_slug: z.string().trim().min(1).max(255).optional(),
  // Deprecated (po-date-lock BR1, BR2): accepted and ignored by the draft create and replace; the server sets the PO date.
  po_date: zDate.optional(),
  expected_delivery_date: zDate.nullable().optional(),
  currency: z.enum(SupplierCurrency).optional(),
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  exchange_rate_date: zDate.nullable().optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  expected_version: z.number().int().positive().optional(),
  reason: z.string({ error: "Catatan pembatalan wajib diisi" }).trim().min(1, "Catatan pembatalan wajib diisi").max(500, "Catatan pembatalan maksimal 500 karakter").optional(),
  items: z
    .array(PurchaseOrderItemInputSchema)
    .min(1)
    .max(100)
    // BR7: one line per item and unit; one item in two units is two lines.
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      items.forEach((item, index) => {
        const key = `${item.item_id}:${item.unit_id}`;
        if (seen.has(key)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "unit_id"],
            message: "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO",
          });
        }
        seen.add(key);
      });
    })
    .optional(),
  cancellations: z
    .array(PurchaseOrderCancellationSchema)
    .min(1)
    .max(100)
    // Same reason as allocation_cancellations: duplicate item_slug entries are
    // each checked against the untouched cancelled_qty, so the accumulated
    // over-cancel slips through and the batched UPDATE keeps only one row.
    .superRefine((cancellations, ctx) => {
      const seen = new Set<string>();
      cancellations.forEach((cancellation, index) => {
        if (seen.has(cancellation.item_slug)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "item_slug"],
            message: "Item PO tidak boleh duplikat dalam satu pembatalan",
          });
        }
        seen.add(cancellation.item_slug);
      });
    })
    .optional(),
  charges: z.array(PurchaseOrderChargeInputSchema).max(20, "Maksimal 20 biaya tambahan").optional(),
  payment_terms: PurchaseOrderPaymentTermsInputArraySchema.optional(),
  // Explicit "Tanpa biaya tambahan" and "Non-PPN" choices (BR11). No default: draft create writes
  // false for an omitted flag, and replace, financials, and amend keep the stored value.
  no_additional_charges: z.boolean().optional(),
  vat_exempt: z.boolean().optional(),
  // Manual draft create only (po-draft-idempotency BR1): the create route picks it and makes it
  // required. Replace and cancel do not pick it.
  idempotency_key: z.uuid("Idempotency key harus UUID").optional(),
});
export type RequestPurchaseOrderDTO = z.input<
  typeof RequestPurchaseOrderSchema
>;

// PATCH /po/:slug/cancel (PU3 BR23, api.md → Revision classification): the cancel of the open quantity is a request that waits for
// approval, so it carries the key of one attempt (S11). The object has no object-level refinement, so it is its own unrefined base (L397).
// `.required()` would wrap `reason` in a nonoptional check with the Zod default text, so the shared reason is used without its optional wrapper (AC12).
export const RequestPurchaseOrderCancelSchema = RequestPurchaseOrderSchema.pick({
  expected_version: true,
  cancellations: true,
}).required({ expected_version: true, cancellations: true }).extend({
  reason: RequestPurchaseOrderSchema.shape.reason.unwrap(),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
}).strict();
export type RequestPurchaseOrderCancelDTO = z.input<typeof RequestPurchaseOrderCancelSchema>;

// PATCH /po/:slug/financials: charges, terms, or a flag of a draft; a flag alone is a change.
export const RequestPurchaseOrderFinancialsSchema = z.object({
  expected_version: z.number().int().positive(),
  charges: RequestPurchaseOrderSchema.shape.charges,
  payment_terms: RequestPurchaseOrderSchema.shape.payment_terms,
  no_additional_charges: RequestPurchaseOrderSchema.shape.no_additional_charges,
  vat_exempt: RequestPurchaseOrderSchema.shape.vat_exempt,
}).strict().refine(
  (value) => value.charges !== undefined || value.payment_terms !== undefined
    || value.no_additional_charges !== undefined || value.vat_exempt !== undefined,
  "Biaya, termin, atau pilihan biaya wajib diisi",
);
export type RequestPurchaseOrderFinancialsDTO = z.input<typeof RequestPurchaseOrderFinancialsSchema>;

// Error codes of the PO lifecycle that the web maps to UI text (api.md → errors).
export const PURCHASE_ORDER_ERROR_CODE = {
  PO_INCOMPLETE: "PO_INCOMPLETE",
  PO_CHARGE_CHOICE_CONFLICT: "PO_CHARGE_CHOICE_CONFLICT",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  PURCHASE_ORDER_INVALID_STATUS: "PURCHASE_ORDER_INVALID_STATUS",
  // po-discount BR3: the discount sum is more than the subtotal (PO currency or IDR).
  PO_DISCOUNT_EXCEEDS_SUBTOTAL: "PO_DISCOUNT_EXCEEDS_SUBTOTAL",
  // po-draft-idempotency BR11: 409 when an allocation is more than the open Work Order quantity.
  WORK_ORDER_ALLOCATION_OVERFLOW: "WORK_ORDER_ALLOCATION_OVERFLOW",
  // po-number-format (api.md → Error cases): 409 when another PO holds the number or its sequence value.
  PURCHASE_ORDER_NUMBER_TAKEN: "PURCHASE_ORDER_NUMBER_TAKEN",
  // po-number-format BR6: 409 when no sequence value from the last automatic value plus 1 to 999 is free.
  PURCHASE_ORDER_NUMBER_EXHAUSTED: "PURCHASE_ORDER_NUMBER_EXHAUSTED",
  // po-number-format BR8: 409 when a FRAGRANCE PO needs a number and the deployment has no fragrance prefix.
  PURCHASE_FRAGRANCE_PREFIX_NOT_SET: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET",
  // draft-flexibility (api.md → Error cases): 422 with `details.blockers` for the supplier change, merge, and split.
  PO_ACTION_BLOCKED: "PO_ACTION_BLOCKED",
  // transaction-control (api.md → Error cases). 400/422 document codes, 409 revision codes, 422 split and limit codes.
  SIGNED_DOCUMENT_REQUIRED: "SIGNED_DOCUMENT_REQUIRED",
  SIGNED_DOCUMENT_INVALID: "SIGNED_DOCUMENT_INVALID",
  SIGNED_DOCUMENT_NOT_EXPECTED: "SIGNED_DOCUMENT_NOT_EXPECTED",
  PO_REVISION_PENDING: "PO_REVISION_PENDING",
  PO_REVISION_NOT_PENDING: "PO_REVISION_NOT_PENDING",
  // details `{ code, message }`: the guard of the amend, cancel, or split that failed at the approve (AC31).
  PO_REVISION_GUARD_FAILED: "PO_REVISION_GUARD_FAILED",
  WORK_ORDER_RETURN_INVALID_STATUS: "WORK_ORDER_RETURN_INVALID_STATUS",
  // details `lines[]` of `{ item_slug, max_quantity }` (AC33).
  PO_SPLIT_QTY_EXCEEDED: "PO_SPLIT_QTY_EXCEEDED",
  PO_REVISION_LIMIT: "PO_REVISION_LIMIT",
  PO_SPLIT_LETTER_LIMIT: "PO_SPLIT_LETTER_LIMIT",
  PO_SPLIT_NUMBER_LOCKED: "PO_SPLIT_NUMBER_LOCKED",
} as const;
export type PurchaseOrderErrorCode = (typeof PURCHASE_ORDER_ERROR_CODE)[keyof typeof PURCHASE_ORDER_ERROR_CODE];

// 409 PO_REVISION_GUARD_FAILED: the guard that failed at the approve, with its own code and its Indonesian text (AC31).
export const PoRevisionGuardFailedDetailsSchema = z.object({ code: z.string().min(1), message: z.string().min(1) });
export type PoRevisionGuardFailedDetailsDTO = z.infer<typeof PoRevisionGuardFailedDetailsSchema>;

// 422 PO_SPLIT_QTY_EXCEEDED: one row per line whose "Qty ke PO B" is above the movable quantity (AC33).
export const PoSplitQtyExceededDetailsSchema = z.object({
  lines: z.array(z.object({ item_slug: z.string(), max_quantity: PurchaseOrderDecimalStringSchema })).min(1),
});
export type PoSplitQtyExceededDetailsDTO = z.infer<typeof PoSplitQtyExceededDetailsSchema>;

export const RequestPurchaseOrderDeleteSchema = z.object({
  expected_version: z.number().int().positive(),
  // BR17, AB6, S26: the Unicode control characters (`\p{Cc}`, also U+0085) and the line and paragraph separators go before the length
  // check, so a reason of such characters is empty (400), and a stored reason holds no character that splits a log line.
  reason: z.string({ error: "Catatan penghapusan tidak boleh kosong" })
    .transform(withoutControlText)
    .pipe(z.string().trim().min(1, "Catatan penghapusan tidak boleh kosong").max(500, "Catatan penghapusan maksimal 500 karakter"))
    .nullable().optional(),
}).strict();
export type RequestPurchaseOrderDeleteDTO = z.input<typeof RequestPurchaseOrderDeleteSchema>;

// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QueryPurchaseOrderFieldsSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PurchaseOrderStatus).optional(),
  scope: z.enum(["draft", "lifecycle", "open", "all"]).optional(),
  // draft-po-management BR1 (api.md → List query): the status tab. The refine below limits `status` and `scope` with a tab.
  tab: z.enum(PURCHASE_ORDER_LIST_TAB).optional(),
  category: z.enum(PurchaseOrderCategory).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  // S4-1 (BR18): the item filter; replaces rm_slug.
  item_id: z.guid().optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sort_by: z
    .enum(["created_at", "po_date", "po_number", "total_amount"])
    .default("created_at")
    .optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
  payment_status: PurchaseOrderPaymentStatusEnumSchema.optional(),
});
export type QueryPurchaseOrderFieldsDTO = z.infer<typeof QueryPurchaseOrderFieldsSchema>;
const TAB_ORDERED_STATUSES: readonly string[] = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"];
export const QueryPurchaseOrderSchema = withListWindow(QueryPurchaseOrderFieldsSchema).superRefine((query, ctx) => {
  if (query.tab === undefined) return;
  if (query.scope !== undefined) ctx.addIssue({ code: "custom", path: ["scope"], message: "Scope tidak dapat dipakai bersama tab" });
  if (query.status !== undefined && (query.tab !== "ordered" || !TAB_ORDERED_STATUSES.includes(query.status))) {
    ctx.addIssue({ code: "custom", path: ["status"], message: "Status hanya dapat dipakai pada tab Dipesan: ORDERED, PARTIALLY_RECEIVED, atau RECEIVED" });
  }
});
export type QueryPurchaseOrderDTO = z.infer<typeof QueryPurchaseOrderSchema>;

export const QueryPurchaseOrderApprovalSchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(PurchaseOrderCategory).optional(),
  // PU3 (api.md → Endpoints): the kind of the inbox row; absent = every kind.
  kind: PurchaseOrderApprovalKindSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sort_by: z.enum(["submitted_at", "po_date", "total_amount"]).default("submitted_at").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict());
export type QueryPurchaseOrderApprovalDTO = z.infer<typeof QueryPurchaseOrderApprovalSchema>;

export const ParamPurchaseOrderSchema = z.object({
  slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderDTO = z.infer<typeof ParamPurchaseOrderSchema>;

// Payment ledger (termin tracking S1). The amount is a positive decimal with at most 2 decimals in the
// PO currency. A number is accepted for the dialog; the parsed value is always the decimal string that the
// shared allocation takes. The server computes the term allocation: the body never carries it (AB1).
const PAYMENT_AMOUNT_MESSAGE = "Nominal pembayaran harus lebih dari 0 dengan maksimal 2 angka di belakang koma";
// A JSON number is rounded before the schema sees it (S12). Below 1e13 the spacing of doubles is under 0.002,
// so every cent is a distinct double. A number at or above 1e13 is refused; a larger value must come as a string.
const MAX_EXACT_CENTS_NUMBER_EXCLUSIVE = 1e13;
const PurchaseOrderPaymentAmountSchema = z
  .union([z.number().lt(MAX_EXACT_CENTS_NUMBER_EXCLUSIVE), z.string().trim().regex(/^\d{1,15}(\.\d{1,2})?$/)])
  .refine((value) => (typeof value === "number" ? value > 0 && hasMaxDecimals(2)(value) && Number.isSafeInteger(Math.round(value * 100)) : /[1-9]/.test(value)), { message: PAYMENT_AMOUNT_MESSAGE })
  .transform((value) => String(value));

export const RequestPurchaseOrderPaymentCreateSchema = z.object({
  amount: PurchaseOrderPaymentAmountSchema,
  paid_on: zDate,
  note: z.string().trim().max(500, "Catatan pembayaran maksimal 500 karakter").optional(),
  expected_version: z.number().int().positive(),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  // po-payment-term BR1, BR2: the target term that the dialog named; the server refuses any term but the earliest open one.
  term_slug: z.string().trim().min(1, "Termin tujuan wajib diisi").max(255),
  // BR5: the remainder choice of an underpayment; the server reads an absent value as KEEP.
  remainder_choice: PurchaseOrderPaymentRemainderChoiceEnumSchema.optional(),
  // BR6: the due date of the new term, required by the server only when MOVE needs a new term.
  new_term_due_date: zDate.optional(),
}).strict();
export type RequestPurchaseOrderPaymentCreateDTO = z.input<typeof RequestPurchaseOrderPaymentCreateSchema>;

export const RequestPurchaseOrderPaymentCancelSchema = z.object({
  note: z.string({ error: "Catatan pembatalan pembayaran wajib diisi" }).trim().min(1, "Catatan pembatalan pembayaran wajib diisi").max(500, "Catatan pembatalan pembayaran maksimal 500 karakter"),
  expected_version: z.number().int().positive(),
  // Amendment 1 (S11): unique per payment; a resend after a lost answer replays the same cancel.
  idempotency_key: z.uuid("Idempotency key harus UUID"),
}).strict();
export type RequestPurchaseOrderPaymentCancelDTO = z.input<typeof RequestPurchaseOrderPaymentCancelSchema>;

export const ParamPurchaseOrderPaymentSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  payment_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderPaymentDTO = z.infer<typeof ParamPurchaseOrderPaymentSchema>;

export const PurchaseOrderPaymentResponseSchema = z.object({
  slug: z.string(),
  amount: z.number(),
  amount_idr: z.number(),
  paid_on: zDate,
  note: z.string().nullable(),
  status: PurchaseOrderPaymentRecordStatusEnumSchema,
  source: PurchaseOrderPaymentSourceEnumSchema,
  // LEGACY rows only: sort_order + 1 of the pinned term; null for MANUAL.
  term_index: z.number().int().positive().nullable(),
  created_by: z.string(),
  created_at: zDate,
  cancel_note: z.string().nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  // po-payment-term BR7, BR10, additive (L212): the stored choice; null for LEGACY rows and rows from before the release.
  remainder_choice: PurchaseOrderPaymentRemainderChoiceEnumSchema.nullable().optional(),
}).strict();
export type PurchaseOrderPaymentResponseDTO = z.infer<typeof PurchaseOrderPaymentResponseSchema>;

// Amendment 1 (AC1b): the payment this request's idempotency key recorded, and the first term it touched.
export const PurchaseOrderRecordedPaymentSchema = z.object({
  slug: z.string(),
  first_term_slug: z.string().nullable(),
}).strict();
export type PurchaseOrderRecordedPaymentDTO = z.infer<typeof PurchaseOrderRecordedPaymentSchema>;

export const PurchaseOrderPaymentSummaryResponseSchema = z.object({
  total_amount: z.number(),
  paid_amount: z.number(),
  remaining_amount: z.number(),
}).strict();
export type PurchaseOrderPaymentSummaryResponseDTO = z.infer<typeof PurchaseOrderPaymentSummaryResponseSchema>;

// po-eta-lead-time (api.md → Contract changes, BR2–BR10): the lead time segment chain of a PO detail item line.
// The wire names stay English; the screen maps them to the Indonesian labels of ui.md.
export const PurchaseOrderArrivalSegmentSourceSchema = z.enum(["ACTUAL", "ORDER_DEADLINE", "TERM_DUE", "NO_TERM", "PURCHASE_INPUT", "HISTORY"]);
export type PurchaseOrderArrivalSegmentSourceDTO = z.infer<typeof PurchaseOrderArrivalSegmentSourceSchema>;
const segmentDays = z.number().int().nonnegative();
const knownSegment = <T extends readonly [PurchaseOrderArrivalSegmentSourceDTO, ...PurchaseOrderArrivalSegmentSourceDTO[]]>(sources: T) =>
  z.object({ days: segmentDays, source: z.enum(sources) }).strict();
// Produksi and Pengiriman may have no source: both values are null together (BR5, BR6).
const optionalSegment = z.union([
  z.object({ days: segmentDays, source: z.enum(["ACTUAL", "PURCHASE_INPUT", "HISTORY"]) }).strict(),
  z.object({ days: z.null(), source: z.null() }).strict(),
]);
export const PurchaseOrderArrivalSegmentsSchema = z.object({
  approval: knownSegment(["ACTUAL", "ORDER_DEADLINE"] as const),
  payment_wait: knownSegment(["ACTUAL", "TERM_DUE", "NO_TERM"] as const),
  production: optionalSegment,
  shipping: optionalSegment,
  total_days: segmentDays.nullable(),
  estimated_arrival_date: zDate.nullable(),
}).strict();
export type PurchaseOrderArrivalSegmentsDTO = z.infer<typeof PurchaseOrderArrivalSegmentsSchema>;

const PurchaseOrderItemResponseSchema = z.object({
  slug: z.string(),
  // S4-1 (BR6, BR8, BR18, AC19): the item, the line unit (the unit of ordered_qty, cancelled_qty, manual_qty,
  // unit_price, and line_total), the frozen line ratio, the item unit, and ordered_qty in the item unit.
  ...purchaseItemLineFields,
  // True after the first shipment or receipt of the line: an amend cannot change the unit (BR24). UX only.
  unit_locked: z.boolean(),
  // PU3 (api.md → Response fields), detail only, additive (H06, L034): the movable quantity of an ORDERED or PARTIALLY_RECEIVED line
  // as a decimal string in the line unit; null for every other status; absent on a list row and on a replay snapshot from before PU3.
  splittable_qty: PurchaseOrderDecimalStringSchema.nullable().optional(),
  // A draft line may hold 0 (draft-po-management BR8; the column CHECK is ordered_qty >= 0). The submit gate refuses it.
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  missing_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  manual_qty: z.number().nonnegative(),
  manual_reason: z.string().nullable().optional(),
  unit_price: z.number().nonnegative(),
  unit_price_idr: z.number().nonnegative(),
  line_total: z.number().nonnegative(),
  line_total_idr: z.number().nonnegative(),
  expected_delivery_date: zDate.nullable(),
  estimated_arrival_date: zDate.nullable(),
  // po-eta-lead-time (BR1, BR2), detail read only, additive (H06): the master lead time of the PO supplier on the item, and
  // the segment chain. Absent on every other reader of this shape.
  lead_time_days: z.number().int().nonnegative().nullable().optional(),
  arrival_segments: PurchaseOrderArrivalSegmentsSchema.nullable().optional(),
  notes: z.string().nullable(),
  override_reason: z.string().nullable(),
  allocations: z.array(
    z.object({
      work_order_id: z.number().int().positive(),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2000).max(2100),
      approved_qty: z.number().nonnegative(),
      allocated_qty: z.number().positive(),
      cancelled_qty: z.number().nonnegative(),
      active_qty: z.number().nonnegative(),
    }),
  ),
  qc: PurchaseOrderQCSummarySchema.optional(),
}).strict();
export const PurchaseOrderChargeResponseSchema = z.object({
  slug: z.string(), label: z.string(), charge_type: PurchaseOrderChargeTypeEnumSchema,
  percent_value: z.number().nullable(), amount: z.number(), amount_idr: z.number(),
  category: z.object({ slug: z.string(), name: z.string() }).strict(),
  // Snapshot taken when the charge was written; the master may change later.
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
}).strict();
export type PurchaseOrderChargeResponseDTO = z.infer<typeof PurchaseOrderChargeResponseSchema>;

const MoneyPairSchema = z.object({ amount: z.number().nonnegative(), amount_idr: z.number().nonnegative() }).strict();
export const PurchaseOrderChargeBreakdownSchema = z.object({
  third_party: MoneyPairSchema,
  landed_cost: MoneyPairSchema,
  input_vat: MoneyPairSchema,
  prepaid_tax: MoneyPairSchema,
  period_expense: MoneyPairSchema,
}).strict();
export type PurchaseOrderChargeBreakdownDTO = z.infer<typeof PurchaseOrderChargeBreakdownSchema>;

export const PurchaseOrderPaymentTermResponseSchema = z.object({
  slug: z.string(), percent_of_total: z.number(), due_date: zDate, amount: z.number(), amount_idr: z.number(),
  status: PurchaseOrderPaymentTermStatusEnumSchema, paid_at: zDate.nullable(),
  documents: z.array(ResponsePurchaseOrderTermDocumentSchema).optional(),
  // Payment ledger (termin tracking S1), additive: absent until the service fills them (L212).
  planned_amount: z.number().optional(), planned_amount_idr: z.number().optional(),
  paid_amount: z.number().optional(), paid_amount_idr: z.number().optional(),
  // po-payment-term BR6, BR8, additive (L212): the slug of the payment that created the term; null for a planned term.
  created_by_payment_slug: z.string().nullable().optional(),
}).strict();
export type PurchaseOrderPaymentTermResponseDTO = z.infer<typeof PurchaseOrderPaymentTermResponseSchema>;


export const PurchaseOrderAmendAuditSchema = z.object({
  version: z.number().int().positive(),
  expected_delivery_date: zDate.nullable(),
  // PO number edit (BR12): a side carries them only when the amend changed them.
  po_date: zDate.optional(),
  po_number: PurchaseOrderNumberSchema.optional(),
  currency: z.enum(SupplierCurrency).optional(),
  exchange_rate: z.number().positive().optional(),
  exchange_rate_history_id: z.string().nullable().optional(),
  // ordered_qty: present on both sides when the amend changed the line quantity (hotfix 2026-11-04).
  // S4-1 (BR18): an item line names the SKU, the item name, and the line unit.
  items: z.array(z.object({
    item_slug: z.string(),
    sku: z.string(),
    item_name: z.string(),
    unit_name: z.string(),
    unit_price: z.number().nonnegative(),
    ordered_qty: z.number().positive().optional(),
  }).strict()).optional(),
  charges: z.array(z.object({
    label: z.string(), charge_type: PurchaseOrderChargeTypeEnumSchema,
    percent_value: z.number().nullable(), amount: z.number().nonnegative(),
    // Absent on audits written before charge categories existed.
    category_name: z.string().optional(),
    treatment: PurchaseChargeTreatmentEnumSchema.optional(),
    billed_by: PurchaseChargeBilledByEnumSchema.optional(),
  }).strict()).optional(),
  subtotal_amount: z.number().nonnegative().optional(),
  total_amount: z.number().nonnegative().optional(),
  total_amount_idr: z.number().nonnegative().optional(),
  supplier_payable_amount: z.number().nonnegative().optional(),
  supplier_payable_amount_idr: z.number().nonnegative().optional(),
  // QA BB25 (transaction-control AC37): the `after` side of an applied revision names it, so the timeline shows "Rev <n>". Absent on an immediate change.
  revision_no: z.number().int().positive().optional(),
}).strict();
export type PurchaseOrderAmendAuditDTO = z.infer<typeof PurchaseOrderAmendAuditSchema>;

// PU3 timeline rows hold the changed values only. `version` keeps its number type (0 is the version of a new PO B), so the
// "v<before> → v<after>" line of the screen type-checks for the new types too; every other key is a JSON value.
const timelineVersion = { version: z.number().int().min(0).optional() };
const TimelineValuesSchema = z.object(timelineVersion).catchall(z.json());
export const PurchaseOrderTimelineEntrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("SUBMITTED"), reason: z.null(), actor: z.string(), created_at: zDate,
    before: z.object({ status: z.literal("DRAFT"), version: z.number().int().positive() }),
    after: z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number().int().positive() }),
  }),
  z.object({
    type: z.literal("APPROVED"), reason: z.null(), actor: z.string(), created_at: zDate,
    before: z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number().int().positive() }),
    // QA BB25 (AC37): the original name of the signed document of the approve; absent when the row has no document.
    after: z.object({ status: z.literal("ORDERED"), version: z.number().int().positive(), po_number: z.string().min(1), signed_document_name: z.string().optional() }),
  }),
  z.object({
    type: z.literal("CORRECTION_REQUESTED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number().int().positive() }),
    after: z.object({ status: z.literal("DRAFT"), version: z.number().int().positive() }),
  }),
  z.object({
    type: z.literal("AMENDED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: zDate,
    before: PurchaseOrderAmendAuditSchema,
    after: PurchaseOrderAmendAuditSchema,
  }),
  z.object({
    type: z.literal("REMAINDER_CANCELLED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: zDate,
    before: z.object({
      version: z.number().int().positive(),
      status: z.enum(PurchaseOrderStatus),
    }),
    after: z.object({
      version: z.number().int().positive(),
      status: z.enum(PurchaseOrderStatus),
      // QA BB25 (AC37): the applied revision of the cancel; absent on an immediate cancel.
      revision_no: z.number().int().positive().optional(),
    }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERMS_AMENDED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(PurchaseOrderPaymentTermAuditSchema).optional() }),
    after: z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(PurchaseOrderPaymentTermAuditSchema).optional() }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERM_PAID"), reason: z.null(), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive() }),
    after: z.object({ version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative() }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERM_UNPAID"), reason: z.string().trim().min(1), actor: z.string(), created_at: zDate,
    before: z.object({
      version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative(),
      paid_at: zDate, paid_by: z.string(),
    }),
    after: z.object({ version: z.number().int().positive() }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERM_DOCUMENT_ADDED"), reason: z.null(), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive() }),
    after: z.object({ version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(), document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string() }),
  }),
  z.object({
    type: z.literal("PAYMENT_TERM_DOCUMENT_REMOVED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: z.object({ version: z.number().int().positive() }),
    after: z.object({ version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(), document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string() }),
  }),
  // PU3 (transaction-control api.md → History rows, data.md → History row shape): the types that an Ordered PO can hold.
  // WORK_ORDERS_RETURNED and DRAFT_ADJUSTED are draft rows and stay out of the timeline, as PU1 does for DRAFT_*. The `before` and
  // `after` hold the changed values only, so each side is an open JSON object with the keys that the screen reads required.
  z.object({
    type: z.literal("REVISION_REQUESTED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: TimelineValuesSchema,
    after: z.object({ ...timelineVersion, revision_slug: z.string(), type: PurchaseOrderRevisionTypeEnumSchema, fields: z.array(z.string()) }).catchall(z.json()),
  }),
  z.object({
    type: z.literal("REVISION_RETURNED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: TimelineValuesSchema,
    after: z.object({ ...timelineVersion, revision_slug: z.string(), type: PurchaseOrderRevisionTypeEnumSchema }).catchall(z.json()),
  }),
  z.object({
    type: z.literal("REVISION_WITHDRAWN"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: TimelineValuesSchema,
    after: z.object({ ...timelineVersion, revision_slug: z.string(), type: PurchaseOrderRevisionTypeEnumSchema }).catchall(z.json()),
  }),
  z.object({
    type: z.literal("SPLIT_APPLIED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: TimelineValuesSchema,
    after: z.object({
      ...timelineVersion,
      split_to: z.object({ po_id: z.string(), slug: z.string(), po_number: z.string() }),
      revision_no: z.number().int().min(1),
      signed_document_slug: z.string().nullable(),
    }).catchall(z.json()),
  }),
  z.object({
    type: z.literal("SPLIT_CREATED"), reason: z.string().min(1), actor: z.string(), created_at: zDate,
    before: TimelineValuesSchema,
    after: z.object({
      ...timelineVersion,
      split_from: z.object({ po_id: z.string(), slug: z.string(), po_number: z.string() }),
      signed_document_slug: z.string().nullable(),
    }).catchall(z.json()),
  }),
]);
export type PurchaseOrderTimelineEntryDTO = z.infer<typeof PurchaseOrderTimelineEntrySchema>;
const PurchaseOrderReceiptSummarySchema = z.object({
  slug: z.string(),
  receipt_number: z.string(),
  type: z.enum(PurchaseReceiptType),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  receipt_date: zDate,
  original_receipt_slug: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  qc_incoming: z.object({ slug: z.string(), incoming_number: z.string() }).nullable().optional(),
  items: z.array(
    z.object({
      slug: z.string(),
      po_item_slug: z.string(),
      // S4-2 (BR29, AC35): the item identity; item_unit_qty is qty in the item unit. No rm object; the old receipt
      // endpoints keep it in purchase/receipt/receipt.schema.ts.
      ...purchaseItemLineFields,
      type: z.enum(PurchaseReceiptType),
      qty: z.number().nonnegative(),
      missing_qty: z.number().nonnegative(),
      over_receipt_reason: z.string().nullable(),
      reversal_reason: z.string().nullable(),
      reversal_of_item_slug: z.string().nullable(),
      reversed_by_item_slug: z.string().nullable(),
      is_reversible: z.boolean(),
      created_by: z.string(),
      created_at: zDate,
      qc_lot: z.object({ slug: z.string(), lot_code: z.string() }).nullable().optional(),
      // Net immutable count corrections on this receipt item (signed).
      count_adjustment_qty: PurchaseOrderQCSummarySchema.shape.count_adjustment_qty.optional(),
    }),
  ),
});
// D9 (BR5, BR13, api.md → GET /:slug): the cancel room of one PO line in the PO line unit. `room_qty` is the room of the
// line; `allocations` maps each work_order_id (as a string key) to the active_line_qty of its allocation.
export const CancelCapacitySchema = z.object({
  room_qty: z.number().nonnegative(),
  allocations: z.record(z.string(), z.number().nonnegative()),
}).strict();
export type CancelCapacityDTO = z.infer<typeof CancelCapacitySchema>;
export const ResponsePurchaseOrderSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string(), currency: z.enum(SupplierCurrency).optional() }),
  category: z.enum(PurchaseOrderCategory),
  source: z.enum(PurchaseOrderSource),
  status: z.enum(PurchaseOrderStatus),
  destination_warehouse: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
  currency: z.enum(SupplierCurrency),
  exchange_rate: z.number().positive(),
  exchange_rate_date: zDate.nullable(),
  // Master snapshot locked at approval (null for IDR and pre-lock POs); amounts are estimates until rate_locked.
  exchange_rate_history_id: z.string().nullable(),
  rate_locked: z.boolean(),
  version: z.number().int().positive(),
  po_date: zDate,
  expected_delivery_date: zDate.nullable(),
  // Additive (termin-tracking BR14, S2): PO date + the smallest lead time of the items; null without a lead time.
  // Only the tab `Terbuka` of the list fills it.
  estimated_completion_date: zDate.nullable().optional(),
  notes: z.string().nullable(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  subtotal_amount: z.number().nonnegative(),
  subtotal_amount_idr: z.number().nonnegative(),
  // Goods + charges billed by the supplier (payment-term basis). Always present: the migration backfills every PO.
  supplier_payable_amount: z.number().nonnegative(),
  supplier_payable_amount_idr: z.number().nonnegative(),
  payment_status: PurchaseOrderPaymentStatusEnumSchema,
  ordered_by: z.string().nullable(),
  ordered_at: zDate.nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  created_by: z.string(),
  updated_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  // Line-level aggregates. Always present, on both the detail and the list
  // response, so one schema covers both (backend-dev-flow rule H01: "Single schema
  // for detail AND list items").
  item_count: z.number().int().nonnegative(),
  // List-only, additive: the name snapshot of the only line. Absent for 0, 2, or more lines and on an older server.
  single_item_name: z.string().optional(),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  missing_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  qc: PurchaseOrderQCSummarySchema.optional(),
  // Detail-only, additive (receipt flow BR15): the four item quantities keyed by item slug. PO level, because the item
  // schema is strict and a deployed web build parses it (H06, L034). Null on a list row.
  item_quantities: z.record(z.string(), PurchaseItemQuantitiesSchema).nullable().optional(),
  // Detail-only, additive (D9, DC1): the cancel room keyed by item slug, in the PO line unit. PO level, because the item
  // object is strict (H06, L034); its allocation entries stay unchanged (a plain z.object, DE1). Absent = room unknown.
  cancel_capacity: z.record(z.string(), CancelCapacitySchema).nullable().optional(),
  // Detail-only, additive (receipt flow BR6): one row per REJECT decision, newest first. A VOIDED row is history.
  reject_followups: z.array(ResponsePurchaseRejectFollowupSchema).optional(),
  // List-only: DRAFT whose latest approval is CORRECTION_REQUESTED (reason-only included).
  correction_requested: z.boolean().optional(),
  // Detail-only collections: the list endpoint omits them to keep its payload
  // and its aggregate-only SQL unchanged.
  items: z.array(PurchaseOrderItemResponseSchema).optional(),
  receipts: z.array(PurchaseOrderReceiptSummarySchema).optional(),
  timeline: z.array(PurchaseOrderTimelineEntrySchema).optional(),
  timeline_legacy_skipped: z.boolean().optional(),
  charges: z.array(PurchaseOrderChargeResponseSchema).optional(),
  // Detail-only: derived from charge rows (treatment/billed_by snapshots).
  charge_breakdown: PurchaseOrderChargeBreakdownSchema.optional(),
  // po-discount BR7: the sum of the DISCOUNT charges; present only when the PO has one. PO level, because
  // charge_breakdown is strict and a deployed web build parses it (H06, L034).
  charge_discount: MoneyPairSchema.optional(),
  payment_terms: z.array(PurchaseOrderPaymentTermResponseSchema).optional(),
  // Detail-only, additive (termin tracking S1): ordered by paid_on DESC, created_at DESC. List rows omit both.
  payments: z.array(PurchaseOrderPaymentResponseSchema).optional(),
  payment_summary: PurchaseOrderPaymentSummaryResponseSchema.optional(),
  // Amendment 1: present only on the answer of a payment create or a replay of it.
  recorded_payment: PurchaseOrderRecordedPaymentSchema.optional(),
  approvals: z.array(ResponsePurchaseApprovalSchema).optional(),
  pending_submission: z.object({
    submitted_by: z.string(),
    submitted_at: zDate,
    submission_no: z.number().int().positive(),
  }).nullable().optional(),
  // Detail-only (#110): true when the caller may approve or request a correction now
  // (PENDING_APPROVAL, approve key of the category, not the creator or the submitter). The decision endpoints still decide.
  viewer_can_decide: z.boolean().optional(),
  // wo-single-approval (N3). PO level only: the item, approval, and amend-audit schemas are strict,
  // and a deployed web build parses them. Required since T18 (plan N7); detail-only fields are null on list rows.
  no_additional_charges: z.boolean(),
  vat_exempt: z.boolean(),
  // True when submit published the PO with the approval flag off (approval row auto_published).
  published_without_approval: z.boolean(),
  // Detail-only: missing field keys of the completeness gate (flow.md); null on list and past PENDING_APPROVAL.
  completeness_missing: z.array(z.string()).nullable(),
  // Detail-only: keyed by item slug; null on list. wo_open_qty is null for a line with no allocation.
  item_extras: z.record(z.string(), z.object({
    manual_reason: z.string().nullable(),
    wo_open_qty: z.number().nonnegative().nullable(),
  }).strict()).nullable(),
  // recommendation-approval, detail-only, additive (H06, L034): true when a line holds a Recommendation allocation, so
  // the draft delete needs a reason (BR17). The line schema is strict, so the per-line source (BR22) is a PO-level map
  // keyed by the line slug: the Priority snapshot of the allocation and the source units with their WO ids.
  has_recommendation_lines: z.boolean().optional(),
  recommendation_lines: z.record(z.string(), z.object({
    priority: z.enum(RM_WORK_ORDER_PRIORITY),
    source_units: z.array(z.object({
      label: z.string(),
      work_order_ids: z.array(z.number().int().positive()).min(1),
      // PU3 (BR10), DRAFT only: the allocation of each WO on the line, for the "Kembalikan WO ke PPIC" dialog. `allocated_qty` is a
      // decimal string in the line unit (allocated − cancelled through the frozen ratio). Absent past DRAFT and on old replays.
      allocations: z.array(z.object({
        work_order_id: z.number().int().positive(),
        allocated_qty: PurchaseOrderDecimalStringSchema,
      })).optional(),
    })).min(1),
  })).optional(),
  // Detail-only: flag changes of AMENDED rows (BR17); [] when none, null on list.
  amend_choice_changes: z.array(z.object({
    change_created_at: zDate,
    field: z.enum(["no_additional_charges", "vat_exempt"]),
    before: z.boolean(),
    after: z.boolean(),
  }).strict()).nullable(),
  // po-number-edit (T4), detail-only, additive (H06). Optional until the BE task fills them (L212).
  // Why the PO date and number cannot change now (BR6); null = allowed. UX only; the PATCH checks again.
  number_change_block: z.enum(["STATUS", "HAS_RECEIPT", "HAS_QC_INCOMING"]).nullable().optional(),
  // The allowed range of the PO date: always UP_TO_MONTH of the current business month (po-date-lock BR4, BR5).
  po_date_rule: PurchaseOrderDateRuleSchema.optional(),
  // Retired numbers of this PO, oldest first (BR11).
  retired_po_numbers: z.array(z.string()).optional(),
  // po-number-format (T4), detail-only, additive for good (H06, AC69): list rows and replay snapshots
  // stored before the release do not carry it. The number prefix and its format; null when a FRAGRANCE
  // PO has no fragrance prefix on this deployment (BR8). UX only; the server builds the number.
  number_series: PurchaseOrderNumberSeriesSchema.nullable().optional(),
  // draft-po-management (api.md → Response fields), additive (H06, L034). Optional until the BE tasks fill them (L212).
  // List and detail: the Priority of all lines; null with 0 lines (BR4).
  priority_summary: z.enum(PURCHASE_ORDER_PRIORITY_SUMMARY).nullable().optional(),
  // List rows: the count of submit causes of a DRAFT; null for every other status (BR10).
  blocker_count: z.number().int().nonnegative().nullable().optional(),
  // Detail: one row per cause in a fixed order; [] when nothing blocks (BR10, BR11).
  blockers: z.array(z.object({
    cause: z.enum(PURCHASE_ORDER_BLOCKER_CAUSE),
    owners: z.array(z.enum(PURCHASE_ORDER_BLOCKER_OWNER)).min(1),
    action: z.enum(PURCHASE_ORDER_BLOCKER_ACTION),
    item_slugs: z.array(z.string()),
    // PU3 (L676): the values that the cause text names; RECOMMENDATION_IN_REVISION holds `unit_label` and `work_order_ids`
    // (PoRecommendationInRevisionDetailsSchema). Absent or null for the other causes.
    details: z.record(z.string(), z.json()).nullable().optional(),
  })).optional(),
  // Detail, keyed by line slug (the line schema is strict); null on a list row (BR3, BR4, BR6, BR19).
  line_details: z.record(z.string(), z.object({
    priority: z.enum(RM_WORK_ORDER_PRIORITY),
    priority_origin: z.enum(["WORK_ORDER", "MANUAL"]),
    allocated_qty: z.number().nonnegative().nullable(),
    above_allocation: z.boolean(),
  })).nullable().optional(),
  // draft-flexibility (api.md → Response fields), additive (H06, L034). Detail: the SUPPLIER_CHANGED history rows, oldest
  // first; [] when none (BR21). The approvals rows use this schema too.
  supplier_changes: z.array(z.object({
    created_at: zDate,
    actor: z.string(),
    actor_name: z.string().nullable(),
    from_supplier: z.object({ slug: z.string(), name: z.string() }),
    to_supplier: z.object({ slug: z.string(), name: z.string() }),
    note: z.string(),
    moved_from: z.string().nullable(),
    moved_to: z.string().nullable(),
    // The currency of the prices before and after the change; a supplier change can change the draft currency (BR21, AC31).
    currency_before: z.enum(SupplierCurrency),
    currency_after: z.enum(SupplierCurrency),
    lines: z.array(z.object({
      line_slug: z.string(),
      item_name: z.string(),
      unit_price_before: z.number().nonnegative(),
      unit_price_after: z.number().nonnegative().nullable(),
    })),
  })).optional(),
  // Approval inbox row: true when the PO has at least one SUPPLIER_CHANGED row (BR21).
  supplier_changed: z.boolean().optional(),
  // transaction-control (api.md → Response fields), additive (H06, L034). Optional until the BE tasks fill them (L212).
  // The number of the last applied PO Revision (BR19); detail and approval row.
  revision_no: z.number().int().nonnegative().optional(),
  // Detail: the active signed PO document (BR4); null shows "Belum ada".
  signed_document: ResponsePurchaseOrderActiveSignedDocumentSchema.nullable().optional(),
  // Detail and approval row: the revision that waits for approval, or null (BR21).
  pending_revision: PurchaseOrderPendingRevisionSchema.nullable().optional(),
  // Detail: the split family of a PO of a split, or null (BR26).
  split: PurchaseOrderSplitFamilySchema.nullable().optional(),
  // Approval row: a new PO, or the type of the pending revision.
  approval_kind: PurchaseOrderApprovalKindSchema.optional(),
});
export type ResponsePurchaseOrderDTO = z.infer<
  typeof ResponsePurchaseOrderSchema
>;

// Lifecycle per-item list: the PO list filters with one exact lifecycle status and no draft scope.
export const QueryPurchaseOrderLineSchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]),
  category: z.enum(PurchaseOrderCategory).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  // S4-1 (BR18): the item filter; replaces rm_slug.
  item_id: z.guid().optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sort_by: z
    .enum(["created_at", "po_date", "po_number", "total_amount"])
    .default("created_at")
    .optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
  payment_status: PurchaseOrderPaymentStatusEnumSchema.optional(),
}).strict());
export type QueryPurchaseOrderLineDTO = z.infer<typeof QueryPurchaseOrderLineSchema>;

// One PO line with its PO summary. Detail-only fields (allocations, manual/override reasons) are excluded.
export const ResponsePurchaseOrderLineSchema = z.object({
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    category: z.enum(PurchaseOrderCategory),
    status: z.enum(PurchaseOrderStatus),
    currency: z.enum(SupplierCurrency),
    po_date: zDate,
    supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }).strict(),
  }).strict(),
  line: z.object({
    slug: z.string(),
    // S4-1 (BR18, AC19): the item fields of the PO detail line, without the detail-only unit_locked.
    ...purchaseItemLineFields,
    ordered_qty: z.number().positive(),
    net_received_qty: z.number().nonnegative(),
    missing_qty: z.number().nonnegative(),
    cancelled_qty: z.number().nonnegative(),
    open_qty: z.number().nonnegative(),
    unit_price: z.number().nonnegative(),
    unit_price_idr: z.number().nonnegative(),
    line_total: z.number().nonnegative(),
    line_total_idr: z.number().nonnegative(),
    expected_delivery_date: zDate.nullable(),
    estimated_arrival_date: zDate.nullable(),
    notes: z.string().nullable(),
    qc: PurchaseOrderQCSummarySchema.optional(),
  }).strict(),
  // True only on the first page row whose PO started on the previous page.
  continues_from_previous: z.boolean(),
  // True only on the last page row whose PO continues on the next page.
  continues_on_next: z.boolean(),
}).strict();
export type ResponsePurchaseOrderLineDTO = z.infer<typeof ResponsePurchaseOrderLineSchema>;
