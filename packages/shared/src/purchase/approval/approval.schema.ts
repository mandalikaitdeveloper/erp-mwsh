import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import {
  PurchaseApprovalCorrectionOutcomeEnumSchema,
  PurchaseApprovalCorrectionScopeEnumSchema,
  PurchaseApprovalCorrectionStatusEnumSchema,
  PurchaseApprovalDecisionEnumSchema,
  SupplierCurrency,
} from "../../enums.js";

export const RequestPurchaseOrderSubmitSchema = z.object({
  expected_version: z.number().int().positive(),
}).strict();
export type RequestPurchaseOrderSubmitDTO = z.input<typeof RequestPurchaseOrderSubmitSchema>;

export const RequestPurchaseOrderApproveSchema = z.object({
  expected_version: z.number().int().positive(),
  expected_exchange_rate_history_id: z.string().min(1).nullable().optional(), // `.optional()` dropped in Task 15
}).strict();
export type RequestPurchaseOrderApproveDTO = z.input<typeof RequestPurchaseOrderApproveSchema>;

// Precision rules mirror po.schema.ts (cannot import it: po.schema imports this file).
const hasPrecision = (scale: number) => (value: number): boolean =>
  Math.abs(value * scale - Math.round(value * scale)) < 1e-8;
const CorrectionQuantity = z.number().finite().min(0.01).max(1_000_000_000).refine(hasPrecision(100), "Maksimal 2 angka desimal");
const CorrectionMoney = z.number().finite().min(0).max(1_000_000_000).refine(hasPrecision(100), "Maksimal 2 angka desimal");
const CorrectionPositiveMoney = CorrectionMoney.refine((value) => value > 0, "Nominal wajib lebih dari 0");
const CorrectionPercent = z.number().finite().min(0.01, "Persentase minimal 0.01").max(100, "Persentase maksimal 100").refine(hasPrecision(100), "Maksimal 2 angka di belakang koma");
const CorrectionSortOrder = z.number().int().min(0).max(19);
const CorrectionNote = z.string().trim().min(1).max(500).nullable().optional();

const ItemCorrection = z.object({
  scope: z.literal("PO_ITEM"),
  rm_slug: z.string().trim().min(1).max(255),
  field: z.enum(["ordered_qty", "unit_price"]),
  suggested_value: z.number(),
  reason: CorrectionNote,
}).strict().superRefine((value, ctx) => {
  const result = (value.field === "ordered_qty" ? CorrectionQuantity : CorrectionMoney).safeParse(value.suggested_value);
  if (!result.success) ctx.addIssue({ code: "custom", path: ["suggested_value"], message: result.error.issues[0]?.message ?? "Nilai tidak valid" });
});
const TermPercentCorrection = z.object({
  scope: z.literal("PAYMENT_TERM"), sort_order: CorrectionSortOrder, field: z.literal("percent_of_total"),
  suggested_value: CorrectionPercent, reason: CorrectionNote,
}).strict();
const TermDueDateCorrection = z.object({
  scope: z.literal("PAYMENT_TERM"), sort_order: CorrectionSortOrder, field: z.literal("due_date"),
  suggested_value: z.iso.date("Format tanggal YYYY-MM-DD"), reason: CorrectionNote,
}).strict();
const ChargeCorrection = z.object({
  scope: z.literal("CHARGE"), sort_order: CorrectionSortOrder, field: z.enum(["fixed_amount", "percent_value"]),
  suggested_value: z.number(), reason: CorrectionNote,
}).strict().superRefine((value, ctx) => {
  const result = (value.field === "fixed_amount" ? CorrectionPositiveMoney : CorrectionPercent).safeParse(value.suggested_value);
  if (!result.success) ctx.addIssue({ code: "custom", path: ["suggested_value"], message: result.error.issues[0]?.message ?? "Nilai tidak valid" });
});

export const PurchaseOrderCorrectionInputSchema = z.union([ItemCorrection, TermPercentCorrection, TermDueDateCorrection, ChargeCorrection]);
export type PurchaseOrderCorrectionInputDTO = z.input<typeof PurchaseOrderCorrectionInputSchema>;

export const correctionAnchorKey = (correction: { scope: string; field: string; rm_slug?: string; sort_order?: number }): string =>
  `${correction.scope}:${correction.rm_slug ?? correction.sort_order ?? ""}:${correction.field}`;

// EXPAND ONLY — removed in Task 15. Old web dialog shape; the API rejects it with 400 from Task 5 on.
const LegacyCorrectionInputSchema = z.object({
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  target_id: z.string().trim().min(1).max(255).nullable().optional(),
  field: z.string().trim().min(1).max(100).optional(),
  previous_value: z.json().nullable().optional(),
  suggested_value: z.json().nullable().optional(),
  reason: z.string().trim().min(1).max(500),
}).strict();
// Input and output types are identical for these schemas (no transforms), so the guard works on DTO and parsed values.
export type AnyPurchaseOrderCorrectionInputDTO = PurchaseOrderCorrectionInputDTO | z.input<typeof LegacyCorrectionInputSchema>;
export const isAnchoredCorrectionInput = (correction: AnyPurchaseOrderCorrectionInputDTO): correction is PurchaseOrderCorrectionInputDTO =>
  "rm_slug" in correction || "sort_order" in correction;

// EXPAND ONLY — old dialog form schema; deleted in Task 15.
export const RequestPurchaseOrderLegacyCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  corrections: z.array(LegacyCorrectionInputSchema).max(100).optional(),
}).strict();
export type RequestPurchaseOrderLegacyCorrectionDTO = z.input<typeof RequestPurchaseOrderLegacyCorrectionSchema>;

export const RequestPurchaseOrderCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  corrections: z.array(z.union([PurchaseOrderCorrectionInputSchema, LegacyCorrectionInputSchema])).max(100).optional(),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  (value.corrections ?? []).forEach((correction, index) => {
    if (!isAnchoredCorrectionInput(correction)) return;
    const key = correctionAnchorKey(correction);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["corrections", index], message: "Usulan untuk baris dan field yang sama sudah ada" });
    seen.add(key);
  });
});
export type RequestPurchaseOrderCorrectionDTO = z.input<typeof RequestPurchaseOrderCorrectionSchema>;

export const ResponsePurchaseOrderApprovalPreviewSchema = z.object({
  currency: z.enum(SupplierCurrency),
  exchange_rate: z.number().positive(),
  exchange_rate_history_id: z.string().nullable(),
  fetched_at: zDate.nullable(),
  stale: z.boolean(),
  subtotal_amount: z.number().nonnegative(),
  subtotal_amount_idr: z.number().nonnegative(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  draft_total_amount_idr: z.number().nonnegative(),
}).strict();
export type ResponsePurchaseOrderApprovalPreviewDTO = z.infer<typeof ResponsePurchaseOrderApprovalPreviewSchema>;

export const ResponsePurchaseApprovalCorrectionSchema = z.object({
  id: z.string(),
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  // Expand: `field` stays a nullable string and the new keys are optional; Task 15 types `field`
  // as PurchaseApprovalCorrectionFieldEnumSchema.nullable(), makes the new keys required and drops `target_id`.
  target_id: z.string().nullable().optional(),
  field: z.string().nullable(),
  anchor_rm_slug: z.string().nullable().optional(),
  anchor_sort_order: z.number().int().nonnegative().nullable().optional(),
  anchor_label: z.string().nullable().optional(),
  previous_value: z.json().nullable(),
  suggested_value: z.json().nullable(),
  reason: z.string().nullable(),
  status: PurchaseApprovalCorrectionStatusEnumSchema,
  outcome: PurchaseApprovalCorrectionOutcomeEnumSchema.nullable().optional(),
  outcome_value: z.json().nullable().optional(),
  is_legacy: z.boolean().optional(),
  addressed_at: zDate.nullable(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseApprovalCorrectionDTO = z.infer<typeof ResponsePurchaseApprovalCorrectionSchema>;

export const ResponsePurchaseApprovalSchema = z.object({
  id: z.string(),
  submission_no: z.number().int().positive(),
  po_version: z.number().int().positive(),
  submitted_by: z.string(),
  submitted_at: zDate,
  decision: PurchaseApprovalDecisionEnumSchema,
  decided_by: z.string().nullable(),
  decided_at: zDate.nullable(),
  reason: z.string().nullable(),
  created_at: zDate,
  corrections: z.array(ResponsePurchaseApprovalCorrectionSchema),
}).strict();
export type ResponsePurchaseApprovalDTO = z.infer<typeof ResponsePurchaseApprovalSchema>;
