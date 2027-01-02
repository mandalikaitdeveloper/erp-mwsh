import { z } from "zod";
import { withListWindow, zDate, zQueryNumber } from "../../lib/boundary.js";
import { withoutControlText } from "../../lib/control-text.js";
import { zPaginated } from "../../lib/paginated.js";
import { UnitPriceSchema } from "../../lib/unit-price.js";
import { PurchaseOrderChangeTypeEnumSchema, PurchaseOrderStatus, RM_WORK_ORDER_PRIORITY, SupplierCurrency } from "../../enums.js";
import {
  PURCHASE_ORDER_BULK_OUTCOME,
  PurchaseExchangeRateSchema,
  PurchaseNonnegativeDecimalSchema,
  PurchaseOrderChargeInputSchema,
  PurchaseOrderItemInputSchema,
  PurchaseOrderPaymentTermsInputArraySchema,
  PurchaseQuantitySchema,
} from "./po.schema.js";
import { PurchaseApprovalPolicyRevisionSchema } from "./settings.schema.js";

// Draft PO core (docs/modules/purchase/draft-po-management/api.md). This file imports from po.schema.ts, never the reverse.
// RequestPurchaseOrderSchema stays unchanged: amend and cancel keep their bounds (H01, L155).

// New error code of the draft write (api.md → Write rules). It lives here, not in PURCHASE_ORDER_ERROR_CODE, which
// po.discount.schema.test.ts pins to its exact list.
export const PURCHASE_ORDER_DRAFT_ERROR_CODE = {
  // 409 when a save sends a Priority on a line with an allocation that differs from its read Priority.
  PO_LINE_PRIORITY_LOCKED: "PO_LINE_PRIORITY_LOCKED",
} as const;

// --- Draft line (api.md → Create and replace) ---

// Real shape difference to the old line: quantity and price may be empty (stored as 0, the submit gate reports them),
// and `priority` is new. A sent number keeps the old bounds.
const DraftLineBaseSchema = PurchaseOrderItemInputSchema.omit({ ordered_qty: true, manual_qty: true, unit_price: true, allocations: true });
export const PurchaseOrderDraftLineSchema = DraftLineBaseSchema.extend({
  ordered_qty: PurchaseQuantitySchema.nullable().optional(),
  manual_qty: PurchaseNonnegativeDecimalSchema.nullable().optional(),
  unit_price: UnitPriceSchema.nullable().optional(),
  // BR19: a line without an allocation stores it (null reads NON_PRIORITY). The server refuses another value on a line
  // with an allocation (409 PO_LINE_PRIORITY_LOCKED).
  priority: z.enum(RM_WORK_ORDER_PRIORITY).nullable().optional(),
  allocations: PurchaseOrderItemInputSchema.shape.allocations.optional(),
}).superRefine((line, ctx) => {
  // An empty price never reaches the supplier master.
  if (line.sync_master_price === true && (line.unit_price === undefined || line.unit_price === null || line.unit_price === 0)) {
    ctx.addIssue({ code: "custom", path: ["unit_price"], message: "Harga wajib diisi untuk memperbarui harga master" });
  }
});
export type PurchaseOrderDraftLineDTO = z.input<typeof PurchaseOrderDraftLineSchema>;

// 0 to 100 lines (BR8). BR7: one line per item and unit.
const DraftItemsSchema = z.array(PurchaseOrderDraftLineSchema).max(100).superRefine((items, ctx) => {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    const key = `${item.item_id}:${item.unit_id}`;
    if (seen.has(key)) {
      ctx.addIssue({ code: "custom", path: [index, "unit_id"], message: "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO" });
    }
    seen.add(key);
  });
});

// S26: the control characters go before the length check. An empty result is null (the history row stores reason = null, AC31).
const ChangeReasonSchema = z.string().nullable().optional()
  .transform((value) => (value === undefined || value === null ? null : withoutControlText(value).trim() || null))
  .pipe(z.string().max(500, "Catatan perubahan maksimal 500 karakter").nullable());

// --- Create and replace requests ---

// Unrefined bases (L397): derive `.pick`, `.omit`, or `.partial` from these objects.
const draftFields = {
  supplier_slug: z.string().trim().min(1, "Supplier wajib diisi").max(255),
  // Deprecated (po-date-lock BR1, BR2): accepted and ignored by the draft create and replace; the server sets the PO date.
  po_date: zDate.optional(),
  expected_delivery_date: zDate.nullable().optional(),
  currency: z.enum(SupplierCurrency).optional(),
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  exchange_rate_date: zDate.nullable().optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  items: DraftItemsSchema,
  charges: z.array(PurchaseOrderChargeInputSchema).max(20, "Maksimal 20 biaya tambahan").optional(),
  payment_terms: PurchaseOrderPaymentTermsInputArraySchema.optional(),
  no_additional_charges: z.boolean().optional(),
  vat_exempt: z.boolean().optional(),
};

export const RequestPurchaseOrderDraftCreateFieldsSchema = z.object({
  ...draftFields,
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestPurchaseOrderDraftCreateFieldsDTO = z.input<typeof RequestPurchaseOrderDraftCreateFieldsSchema>;
export const RequestPurchaseOrderDraftCreateSchema =RequestPurchaseOrderDraftCreateFieldsSchema.strict();
export type RequestPurchaseOrderDraftCreateDTO = z.input<typeof RequestPurchaseOrderDraftCreateSchema>;

export const RequestPurchaseOrderDraftReplaceFieldsSchema = z.object({
  ...draftFields,
  expected_version: z.number().int().positive(),
  change_reason: ChangeReasonSchema,
});
export type RequestPurchaseOrderDraftReplaceFieldsDTO = z.input<typeof RequestPurchaseOrderDraftReplaceFieldsSchema>;
export const RequestPurchaseOrderDraftReplaceSchema =RequestPurchaseOrderDraftReplaceFieldsSchema.strict();
export type RequestPurchaseOrderDraftReplaceDTO = z.input<typeof RequestPurchaseOrderDraftReplaceSchema>;

// --- Bulk submit (api.md → Bulk submit) ---

export const PURCHASE_ORDER_BULK_CODE = [
  "NOT_FOUND", "FORBIDDEN", "STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS",
  "PO_INCOMPLETE", "STALE_PURCHASE_APPROVAL_POLICY_REVISION", "IDEMPOTENCY_CONFLICT",
  "SUBMIT_REJECTED", "SIGNED_DOCUMENT_REQUIRED",
] as const;
export type PurchaseOrderBulkCodeDTO = (typeof PURCHASE_ORDER_BULK_CODE)[number];

// BR12, AC29, AB7: 1 to 100 unique slugs.
export const RequestPurchaseOrderBulkSubmitSchema = z.strictObject({
  items: z.array(z.strictObject({
    slug: z.string().trim().min(1).max(255),
    expected_version: z.number().int().positive(),
  })).min(1, "Pilih minimal 1 draf").max(100, "Maksimal 100 draf").superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.slug)) ctx.addIssue({ code: "custom", path: [index, "slug"], message: "Draf tidak boleh duplikat" });
      seen.add(item.slug);
    });
  }),
  expected_policy_revision: PurchaseApprovalPolicyRevisionSchema,
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestPurchaseOrderBulkSubmitDTO = z.input<typeof RequestPurchaseOrderBulkSubmitSchema>;

export const ResponsePurchaseOrderBulkSubmitSchema = z.object({
  results: z.array(z.object({
    slug: z.string(),
    // Null unless published.
    po_number: z.string().nullable(),
    outcome: z.enum(PURCHASE_ORDER_BULK_OUTCOME),
    // The status after the run; null when the PO was not found.
    status: z.enum(PurchaseOrderStatus).nullable(),
    // Null unless FAILED.
    code: z.enum(PURCHASE_ORDER_BULK_CODE).nullable(),
    // The gate keys for PO_INCOMPLETE, else [].
    missing: z.array(z.string()),
    // The user-facing message of the refusal for SUBMIT_REJECTED, else null.
    message: z.string().nullable(),
  }).superRefine((row, ctx) => {
    if (row.message !== null && !(row.outcome === "FAILED" && row.code === "SUBMIT_REJECTED")) {
      ctx.addIssue({ code: "custom", path: ["message"], message: "message is set only for a FAILED row with the code SUBMIT_REJECTED" });
    }
  })),
  submitted_count: z.number().int().nonnegative(),
  published_count: z.number().int().nonnegative(),
  failed_count: z.number().int().nonnegative(),
  replayed: z.boolean(),
});
export type ResponsePurchaseOrderBulkSubmitDTO = z.infer<typeof ResponsePurchaseOrderBulkSubmitSchema>;

// --- History read (api.md → History read) ---

export const QueryPurchaseOrderHistorySchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().positive()).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
}).strict());
export type QueryPurchaseOrderHistoryDTO = z.infer<typeof QueryPurchaseOrderHistorySchema>;

export const ResponsePurchaseOrderHistoryRowSchema = z.object({
  id: z.string(),
  type: PurchaseOrderChangeTypeEnumSchema,
  // created_by (the actor email); actor_name is the account name when found.
  actor: z.string(),
  actor_name: z.string().nullable(),
  created_at: zDate,
  reason: z.string().nullable(),
  // One entry per changed field; [] for a row that does not parse (the read never fails on old data).
  changes: z.array(z.object({
    field: z.string(),
    line_slug: z.string().nullable(),
    before: z.union([z.string(), z.number(), z.boolean()]).nullable(),
    after: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  })),
  // DRAFT_GENERATED rows only.
  unit_label: z.string().optional(),
  approver_name: z.string().nullable().optional(),
});
export type ResponsePurchaseOrderHistoryRowDTO = z.infer<typeof ResponsePurchaseOrderHistoryRowSchema>;

export const ResponsePurchaseOrderHistorySchema = zPaginated(ResponsePurchaseOrderHistoryRowSchema);
export type ResponsePurchaseOrderHistoryDTO = z.infer<typeof ResponsePurchaseOrderHistorySchema>;
