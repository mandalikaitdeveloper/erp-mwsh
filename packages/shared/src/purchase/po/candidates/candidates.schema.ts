import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
import { UnitPriceSchema } from "../../../lib/unit-price.js";
import { PurchaseExchangeRateSchema, PurchaseQuantitySchema } from "../po.schema.js";
import { PurchaseOrderStatus, RMWorkOrderStatus, SupplierCurrency, SupplierSource } from "../../../enums.js";
import { WorkOrderQuantitySchema } from "../../../forecast/rm/rm-forecast.numeric.js";
import { RECOMMENDATION_FLOW } from "../../../forecast/recommendation/recommendation.schema.js";
import { PurchaseItemRefSchema, PurchaseUnitRefSchema, purchaseItemLineFields } from "../item-options.schema.js";

export const QueryPurchaseRmCandidateSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
});
export type QueryPurchaseRmCandidateDTO = z.infer<typeof QueryPurchaseRmCandidateSchema>;
// S4-1 (BR4, BR18, api.md): the candidate paths name the item Work Order's item by id; replaces `:rm_slug`.
export const ParamPurchaseRmCandidateSchema = z.object({ item_id: z.guid() });
export type ParamPurchaseRmCandidateDTO = z.infer<typeof ParamPurchaseRmCandidateSchema>;
// S4-1 (BR18, AC19): a candidate row carries `purchaseItemLineFields` and no RM identity (N8). The item unit is the
// unit of every quantity of a candidate row.
export const ResponsePurchaseRmCandidateSchema = z.object({
  month: z.number().int(), year: z.number().int(), approved_qty: z.number(),
  ...purchaseItemLineFields,
});
export type ResponsePurchaseRmCandidateDTO = z.infer<typeof ResponsePurchaseRmCandidateSchema>;
export const ResponsePurchaseRmCandidateCorrectionSchema = z.object({
  quantity: z.number().nonnegative().nullable(), reason: z.string().nullable(),
  version: z.number().int().nonnegative(), updated_by: z.string().nullable(), updated_at: zDate.nullable(),
}).nullable();
export type ResponsePurchaseRmCandidateCorrectionDTO = z.infer<typeof ResponsePurchaseRmCandidateCorrectionSchema>;
export const ResponsePurchaseRmCandidateLockedRateSchema = z.object({
  rates: z.object({
    USD: z.number().positive(), CNY: z.number().positive(), EUR: z.number().positive(), JPY: z.number().positive(),
  }),
  fetched_at: zDate,
}).nullable();
export type ResponsePurchaseRmCandidateLockedRateDTO = z.infer<typeof ResponsePurchaseRmCandidateLockedRateSchema>;
// Additive (BR11, H06): the Work Order source. A Prodev bucket names its Projection and FG; a finished one shows "Prodev (selesai)".
// DISCONTINUE (forecast-discontinue BR11): a Discontinue Work Order; it carries `correction: null`.
export const ResponsePurchaseRmCandidateWorkOrderSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("GENERAL") }),
  z.object({
    kind: z.literal("PRODEV"), projection_id: z.guid(), name: z.string(), fg_names: z.array(z.string()), finished: z.boolean(),
  }),
  z.object({ kind: z.literal("DISCONTINUE") }),
]);
export type ResponsePurchaseRmCandidateWorkOrderSourceDTO = z.infer<typeof ResponsePurchaseRmCandidateWorkOrderSourceSchema>;

export const ResponsePurchaseRmCandidateBucketSchema = z.object({
  month: z.number().int(), year: z.number().int(), approved_qty: z.number(),
  ...purchaseItemLineFields,
  work_order_id: z.number().int().positive(), work_order_version: z.number().int().positive(),
  work_order_status: z.enum(RMWorkOrderStatus), work_order_quantity: z.number().nonnegative(),
  // True when the unit of the Work Order is DIRILIS or the Work Order is legacy (BR28, BR30): "Tambah ke PO" is allowed.
  work_order_released: z.boolean(),
  // Additive: absent on an old server response. A Prodev bucket also has `correction: null`.
  work_order_source: ResponsePurchaseRmCandidateWorkOrderSourceSchema.optional(),
  // Additive: Work Order quantity not yet allocated to a non-cancelled PO; the most add-to-draft accepts.
  remaining_qty: z.number().nonnegative().optional(),
  // Additive (recommendation-approval A19, PF7): the sum of (allocated − cancelled) of the WO in the item unit, and the
  // flow of the WO's unit. The screen keeps the old row actions only for LEGACY.
  allocated_qty: z.number().nonnegative().optional(),
  work_order_flow: z.enum(RECOMMENDATION_FLOW).optional(),
  // Additive: an active PO of this month already holds this RM (BR-1, one Work Order PO per RM per month).
  // Add the rest to that PO instead of a new draft. Null when none.
  // slug and supplier_slug are null when the actor cannot read that PO's purchase category.
  active_po: z.object({ slug: z.string().nullable(), po_number: z.string().nullable(), status: z.enum(PurchaseOrderStatus), supplier_slug: z.string().nullable() }).nullable().optional(),
  correction: ResponsePurchaseRmCandidateCorrectionSchema,
  supplier_slug: z.string(), supplier_name: z.string(), source: z.enum(SupplierSource),
  // Preferred-supplier price so the bucket page can show estimated totals. All four price fields are null when the token has no
  // PO read access to the row (recommendation approval BR21, L1-R2-F2): null means hidden, never a price. A consumer that
  // estimates a price skips the row.
  unit_price: z.number().nonnegative().nullable(), currency: z.enum(SupplierCurrency).nullable(),
  min_buy: z.number().nonnegative().nullable(),
  // Snapshot locked at Work Order approval; null for DRAFT or pre-lock rows.
  locked_rate: ResponsePurchaseRmCandidateLockedRateSchema,
});
export type ResponsePurchaseRmCandidateBucketDTO = z.infer<typeof ResponsePurchaseRmCandidateBucketSchema>;
export const RequestPurchaseRmCandidateApproveSchema = z.object({
  work_order_id: z.number().int().positive(), expected_version: z.number().int().positive(),
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
}).strict();
export type RequestPurchaseRmCandidateApproveDTO = z.input<typeof RequestPurchaseRmCandidateApproveSchema>;
export const ResponsePurchaseRmCandidateWorkOrderSchema = z.object({
  id: z.number().int().positive(), version: z.number().int().positive(),
  status: z.enum(RMWorkOrderStatus), quantity: z.number().nonnegative(),
  approved_by: z.string().nullable(), approved_at: zDate.nullable(),
});
export type ResponsePurchaseRmCandidateWorkOrderDTO = z.infer<typeof ResponsePurchaseRmCandidateWorkOrderSchema>;
// Bulk WO approval (BR2): month and year come from each WO row, so a row names only the WO.
export const RequestPurchaseRmCandidateBulkApproveSchema = z.object({
  rows: z.array(z.object({
    work_order_id: z.number().int().positive(), expected_version: z.number().int().positive(),
  }).strict()).min(1, "Pilih minimal 1 Work Order").max(100, "Maksimal 100 Work Order sekali approve")
    .superRefine((rows, ctx) => {
      const seen = new Set<number>();
      rows.forEach((row, index) => {
        if (seen.has(row.work_order_id)) ctx.addIssue({ code: "custom", path: [index, "work_order_id"], message: "Work Order tidak boleh duplikat" });
        seen.add(row.work_order_id);
      });
    }),
}).strict();
export type RequestPurchaseRmCandidateBulkApproveDTO = z.input<typeof RequestPurchaseRmCandidateBulkApproveSchema>;
// Per-row failure codes, in the order the service checks them (api.md → Bulk contract).
// recommendation-approval (BR21, BR27): a WO of a new-flow unit or of a finished legacy unit fails after the WO lookup.
export const PurchaseRmCandidateBulkApproveCode = [
  "NOT_FOUND", "RECOMMENDATION_FLOW_UNIT", "RECOMMENDATION_LEGACY_CLOSED",
  "RM_PERIOD_FINALIZED", "STALE_RM_WORK_ORDER", "NOT_DRAFT", "RECOMMENDATION_NOT_SUBMITTED", "SELF_APPROVAL",
] as const;
export const PurchaseRmCandidateBulkApproveCodeEnumSchema = z.enum(PurchaseRmCandidateBulkApproveCode);
export type PurchaseRmCandidateBulkApproveCodeEnumDTO =z.infer<typeof PurchaseRmCandidateBulkApproveCodeEnumSchema>;
const BulkApproveResultSchema = z.discriminatedUnion("status", [
  z.object({
    work_order_id: z.number().int().positive(), status: z.literal("APPROVED"),
    code: z.null(), message: z.null(), work_order: ResponsePurchaseRmCandidateWorkOrderSchema,
  }).strict(),
  z.object({
    work_order_id: z.number().int().positive(), status: z.literal("FAILED"),
    code: PurchaseRmCandidateBulkApproveCodeEnumSchema, message: z.string(), work_order: z.null(),
  }).strict(),
]);
// 200 whenever the request schema passed, also when every row failed; results follow the request order.
export const ResponsePurchaseRmCandidateBulkApproveSchema = z.object({
  approved_count: z.number().int().nonnegative(),
  failed_count: z.number().int().nonnegative(),
  results: z.array(BulkApproveResultSchema),
}).strict();
export type ResponsePurchaseRmCandidateBulkApproveDTO = z.infer<typeof ResponsePurchaseRmCandidateBulkApproveSchema>;
export const RequestPurchaseRmCandidateCorrectionSchema = z.object({
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
  quantity: WorkOrderQuantitySchema.nullable(), reason: z.string().trim().max(500).nullable().optional(),
  expected_version: z.number().int().nonnegative(),
}).strict();
export type RequestPurchaseRmCandidateCorrectionDTO = z.input<typeof RequestPurchaseRmCandidateCorrectionSchema>;
// Hard delete of the proposal row; `expected_version` is the current correction version (≥1).
export const RequestPurchaseRmCandidateCorrectionDeleteSchema = z.object({
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
  expected_version: z.number().int().positive(),
}).strict();
export type RequestPurchaseRmCandidateCorrectionDeleteDTO = z.input<typeof RequestPurchaseRmCandidateCorrectionDeleteSchema>;
export const ResponsePurchaseRmCandidateCorrectionDeleteSchema = z.object({ message: z.string() });
export type ResponsePurchaseRmCandidateCorrectionDeleteDTO = z.infer<typeof ResponsePurchaseRmCandidateCorrectionDeleteSchema>;
// The compare names one item and its unit (the unit of unit_price); it has no line, so no line unit, ratio, or quantity.
export const ResponsePurchaseRmSupplierCompareSchema = z.object({
  item: PurchaseItemRefSchema,
  item_unit: PurchaseUnitRefSchema,
  suppliers: z.array(z.object({
    supplier_slug: z.string(), supplier_code: z.string(), supplier_name: z.string(), currency: z.enum(SupplierCurrency),
    unit_price: z.number(), min_buy: z.number().nullable(), lead_time: z.number().nullable(), is_preferred: z.boolean(),
    // Draft that "Add To PO" merges into; its rate is kept (null → a new draft takes the entered rate).
    merge_draft: z.object({ slug: z.string(), exchange_rate: z.number().positive() }).nullable(),
  })),
});
export type ResponsePurchaseRmSupplierCompareDTO = z.infer<typeof ResponsePurchaseRmSupplierCompareSchema>;
const CandidateDraftBase = {
  supplier_slug: z.string().trim().min(1).max(255), qty: PurchaseQuantitySchema,
  work_order_id: z.number().int().positive(), expected_work_order_version: z.number().int().positive(),
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
  unit_price: UnitPriceSchema,
  // One key per dialog open: a replay returns the same draft without adding the qty again.
  idempotency_key: z.uuid("Idempotency key harus UUID"),
};
export const RequestPurchaseRmCandidateDraftActionSchema = z.discriminatedUnion("currency", [
  z.object({ ...CandidateDraftBase, currency: z.literal("IDR") }).strict(),
  ...(["USD", "CNY", "EUR", "JPY"] as const).map((currency) => z.object({
    ...CandidateDraftBase, currency: z.literal(currency), exchange_rate: PurchaseExchangeRateSchema, exchange_rate_date: zDate,
  }).strict()),
]);
export type RequestPurchaseRmCandidateDraftActionDTO = z.input<typeof RequestPurchaseRmCandidateDraftActionSchema>;
