import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { UnitPriceSchema } from "../../lib/unit-price.js";
import { PurchaseApprovalPolicyRevisionSchema } from "../po/settings.schema.js";
import { purchaseItemLineFields } from "../po/item-options.schema.js";
import {
  PurchaseApprovalCorrectionFieldEnumSchema,
  PurchaseApprovalCorrectionOutcomeEnumSchema,
  PurchaseApprovalCorrectionScopeEnumSchema,
  PurchaseApprovalCorrectionStatusEnumSchema,
  PurchaseApprovalDecisionEnumSchema,
  SupplierCurrency,
} from "../../enums.js";

// One key per dialog open (BR13). Required since T18: the web sends it on every submit and approve (plan N7).
const DecisionIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
export const RequestPurchaseOrderSubmitSchema = z.object({
  expected_version: z.number().int().positive(),
  idempotency_key: DecisionIdempotencyKeySchema,
  expected_policy_revision: PurchaseApprovalPolicyRevisionSchema.optional(),
}).strict();
export type RequestPurchaseOrderSubmitDTO = z.input<typeof RequestPurchaseOrderSubmitSchema>;

// PU3 (transaction-control api.md → Approve with document): the approve and the setting-off submit send multipart/form-data.
// These schemas parse the text parts only. The controller reads the `document` file part itself, so a text part named
// `document` is a 400 here (strict). A form sends "" for an empty field: it counts as absent. The JSON approve schema is removed (T79); the JSON submit schema stays for the setting-on submit.
const FormVersionSchema = zQueryNumber.pipe(z.number().int().positive());
const emptyAsAbsent = (value: string): string | undefined => (value === "" ? undefined : value);

export const RequestPurchaseOrderApproveFormSchema = z.object({
  expected_version: FormVersionSchema,
  idempotency_key: DecisionIdempotencyKeySchema,
}).strict();
export type RequestPurchaseOrderApproveFormDTO = z.input<typeof RequestPurchaseOrderApproveFormSchema>;

export const RequestPurchaseOrderSubmitFormSchema = z.object({
  expected_version: FormVersionSchema,
  idempotency_key: DecisionIdempotencyKeySchema,
  expected_policy_revision: z.string().transform(emptyAsAbsent).pipe(PurchaseApprovalPolicyRevisionSchema.optional()).optional(),
}).strict();
export type RequestPurchaseOrderSubmitFormDTO = z.input<typeof RequestPurchaseOrderSubmitFormSchema>;

/**
 * The approve request after the form parse (T79: the old JSON approve schema is gone). The web builds it; the service takes it.
 * `expected_exchange_rate_history_id` is not on the wire (the form is strict) and the service ignores it. Only service-level
 * test calls still pass it, so the type keeps it optional until those calls change.
 */
export type RequestPurchaseOrderApproveDTO = z.output<typeof RequestPurchaseOrderApproveFormSchema> & {
  expected_exchange_rate_history_id?: string | null;
};

// Precision rules mirror po.schema.ts (cannot import it: po.schema imports this file).
const CorrectionQuantity = z.number().finite().min(0.01).max(1_000_000_000).refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
const CorrectionMoney = z.number().finite().min(0).max(1_000_000_000).refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
const CorrectionPositiveMoney = CorrectionMoney.refine((value) => value > 0, "Nominal wajib lebih dari 0");
const CorrectionPercent = z.number().finite().min(0.01, "Persentase minimal 0.01").max(100, "Persentase maksimal 100").refine(hasMaxDecimals(2), "Maksimal 2 angka di belakang koma");
const CorrectionSortOrder = z.number().int().min(0).max(19);
const CorrectionNote = z.string().trim().min(1).max(500).nullable().optional();

// The line: `po_item_slug` (the PO line slug) names the line; an item line has no RM anchor (S4-1 BR21).
// One item may hold two lines in two units (BR7).
const ItemCorrection = z.object({
  scope: z.literal("PO_ITEM"),
  // Optional in the object so the union keeps the field message; the refine below requires it.
  po_item_slug: z.string().trim().min(1).max(255).optional(),
  field: z.enum(["ordered_qty", "unit_price"]),
  suggested_value: z.number(),
  reason: CorrectionNote,
}).strict().superRefine((value, ctx) => {
  if (value.po_item_slug === undefined) ctx.addIssue({ code: "custom", path: ["po_item_slug"], message: "Baris PO wajib dipilih" });
  const result = (value.field === "ordered_qty" ? CorrectionQuantity : UnitPriceSchema).safeParse(value.suggested_value);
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

export const correctionAnchorKey = (correction: { scope: string; field: string; po_item_slug?: string; sort_order?: number }): string =>
  `${correction.scope}:${correction.po_item_slug ?? correction.sort_order ?? ""}:${correction.field}`;

export const RequestPurchaseOrderCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  idempotency_key: DecisionIdempotencyKeySchema,
  corrections: z.array(PurchaseOrderCorrectionInputSchema).max(100).optional(),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  (value.corrections ?? []).forEach((correction, index) => {
    const key = correctionAnchorKey(correction);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["corrections", index], message: "Usulan untuk baris dan field yang sama sudah ada" });
    seen.add(key);
  });
});
export type RequestPurchaseOrderCorrectionDTO = z.input<typeof RequestPurchaseOrderCorrectionSchema>;

export const ResponsePurchaseOrderApprovalPreviewSchema = z.object({
  // PO version the totals were computed for; the dialog approves only this version.
  version: z.number().int().positive(),
  currency: z.enum(SupplierCurrency),
  // Negotiated draft rate that approve locks (2026-10-23).
  exchange_rate: z.number().positive(),
  // Latest master snapshot, stored for comparison only; null when master has no rate for the currency.
  // The shape stays as before: an open tab of the previous build parses this object with .strict().
  exchange_rate_history_id: z.string().nullable(),
  fetched_at: zDate.nullable(),
  stale: z.boolean(),
  subtotal_amount: z.number().nonnegative(),
  subtotal_amount_idr: z.number().nonnegative(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  draft_total_amount_idr: z.number().nonnegative(),
  supplier_payable_amount: z.number().nonnegative(),
  supplier_payable_amount_idr: z.number().nonnegative(),
  third_party_amount: z.number().nonnegative(),
  third_party_amount_idr: z.number().nonnegative(),
}).strict();
export type ResponsePurchaseOrderApprovalPreviewDTO = z.infer<typeof ResponsePurchaseOrderApprovalPreviewSchema>;

export const ResponsePurchaseApprovalCorrectionSchema = z.object({
  id: z.string(),
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  // `field` is null for legacy rows (free text, no anchor); `is_legacy` marks them for read-only display.
  field: PurchaseApprovalCorrectionFieldEnumSchema.nullable(),
  // S4-1 (BR21): the PO line slug of a correction on an item line.
  anchor_po_item_slug: z.string().nullable().optional(),
  // S4-1 (BR18, AC19): the item field set of the corrected PO line. A correction row is an item row only for a
  // PO_ITEM scope whose line still exists, so the set stays optional here: absent on PAYMENT_TERM, CHARGE, legacy
  // rows, and on a correction whose line a later draft save removed. The row has no RM identity (N8).
  ...z.object(purchaseItemLineFields).partial().shape,
  anchor_sort_order: z.number().int().nonnegative().nullable(),
  anchor_label: z.string().nullable(),
  previous_value: z.json().nullable(),
  suggested_value: z.json().nullable(),
  reason: z.string().nullable(),
  status: PurchaseApprovalCorrectionStatusEnumSchema,
  outcome: PurchaseApprovalCorrectionOutcomeEnumSchema.nullable(),
  outcome_value: z.json().nullable(),
  is_legacy: z.boolean(),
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

// PU3 (transaction-control api.md → Approval progress, BR7): `GET /:slug/approval-progress`, steps in the order of the table.
export const APPROVAL_PROGRESS_STEP_KEY = ["PPIC_SIGNATURE", "MANAGER_SC_SIGNATURE", "SUBMIT", "PO_APPROVAL_DOCUMENT", "ORDERED"] as const;
export const APPROVAL_PROGRESS_STEP_STATUS = ["DONE", "WAITING", "PENDING", "SKIPPED"] as const;
// The two signature steps of one source unit together are the Recommendation Approval; the other steps have no group.
export const APPROVAL_PROGRESS_GROUP = ["RECOMMENDATION_APPROVAL"] as const;

export const ResponsePurchaseOrderApprovalProgressSchema = z.object({
  steps: z.array(z.object({
    key: z.enum(APPROVAL_PROGRESS_STEP_KEY),
    group: z.enum(APPROVAL_PROGRESS_GROUP).nullable(),
    label: z.string(),
    status: z.enum(APPROVAL_PROGRESS_STEP_STATUS),
    actor_name: z.string().nullable(),
    at: zDate.nullable(),
    // The unit label of a signature step, the document name of the approval step; else null.
    detail: z.string().nullable(),
  }).strict()),
}).strict();
export type ResponsePurchaseOrderApprovalProgressDTO = z.infer<typeof ResponsePurchaseOrderApprovalProgressSchema>;
