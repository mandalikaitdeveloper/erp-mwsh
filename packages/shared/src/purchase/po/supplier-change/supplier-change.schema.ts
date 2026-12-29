import { z } from "zod";
import { PurchaseOrderCategory, RM_WORK_ORDER_PRIORITY, SupplierCurrency } from "../../../enums.js";
import {
  PO_ACTION_TARGET_KIND,
  PoActionBlockerSchema,
  PoActionDraftResultSchema,
  PoActionExpectedVersionSchema,
  PoActionIdempotencyKeySchema,
  PoActionLineSlugSchema,
  PoActionNoteSchema,
  poActionUniqueSlugs,
} from "../po-action.schema.js";
import { PURCHASE_ORDER_BLOCKER_CAUSE } from "../po.schema.js";

// Supplier change of a draft PO (docs/modules/purchase/draft-flexibility/api.md → Supplier change, Supplier options).
// The server reads every stored value (AB2, S10): the request names slugs, versions, and the note only.

// S22: 1 to 100 unique line slugs of the draft.
const LineSlugsSchema = z.array(PoActionLineSlugSchema)
  .min(1, "Pilih minimal 1 baris").max(100, "Maksimal 100 baris")
  .superRefine((slugs, ctx) => poActionUniqueSlugs(slugs, ctx, "Baris tidak boleh duplikat"));

// BR2: the part of the lines goes to a new draft or to an existing draft of the new supplier.
const SupplierChangeTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal(PO_ACTION_TARGET_KIND[0]) }),
  z.strictObject({
    kind: z.literal(PO_ACTION_TARGET_KIND[1]),
    slug: PoActionLineSlugSchema,
    expected_version: PoActionExpectedVersionSchema,
  }),
]);
export type SupplierChangeTargetDTO = z.input<typeof SupplierChangeTargetSchema>;

// --- Supplier options (GET /:slug/supplier-options?line_slugs=a,b) ---

export const QuerySupplierOptionsSchema = z.strictObject({
  // Missing = every line of the draft. A comma list, as the query string carries no array.
  line_slugs: z.string().optional().transform((value) => (value === undefined ? undefined : value.split(","))).pipe(LineSlugsSchema.optional()),
});
export type QuerySupplierOptionsDTO = z.input<typeof QuerySupplierOptionsSchema>;

export const ResponseSupplierOptionsSchema = z.object({
  line_count: z.number().int().nonnegative(),
  suppliers: z.array(z.object({
    slug: z.string(),
    name: z.string(),
    category: z.enum(PurchaseOrderCategory),
    currency: z.enum(SupplierCurrency),
    covered_line_count: z.number().int().positive(),
    is_preferred_for: z.array(z.string()),
    links: z.array(z.object({
      line_slug: z.string(),
      // The link price; null when it is 0 or missing.
      unit_price: z.number().nonnegative().nullable(),
      currency: z.enum(SupplierCurrency),
    })),
  })),
});
export type ResponseSupplierOptionsDTO = z.infer<typeof ResponseSupplierOptionsSchema>;

// --- Requests ---

// Unrefined bases (L397): derive `.pick`, `.omit`, or `.extend` for the form from these objects.
export const RequestSupplierChangePreviewFieldsSchema = z.strictObject({
  expected_version: PoActionExpectedVersionSchema,
  // The same supplier as now answers 400 in the service ("Pilih supplier lain"); it needs the stored draft.
  supplier_slug: z.string().trim().min(1, "Supplier wajib diisi").max(255),
  // null or a missing key = the whole draft (BR1).
  line_slugs: LineSlugsSchema.nullable().optional(),
  // A missing key = { kind: "NEW" } for a part of the lines (the service applies it).
  target: SupplierChangeTargetSchema.optional(),
});
export type RequestSupplierChangePreviewFieldsDTO = z.input<typeof RequestSupplierChangePreviewFieldsSchema>;

export const RequestSupplierChangeFieldsSchema = RequestSupplierChangePreviewFieldsSchema.extend({
  note: PoActionNoteSchema,
  idempotency_key: PoActionIdempotencyKeySchema,
});
export type RequestSupplierChangeFieldsDTO = z.input<typeof RequestSupplierChangeFieldsSchema>;

// BR2: a target only goes with a part of the lines.
const targetNeedsLines = (request: { line_slugs?: readonly string[] | null; target?: unknown }, ctx: z.RefinementCtx): void => {
  if (request.target !== undefined && (request.line_slugs === undefined || request.line_slugs === null)) {
    ctx.addIssue({ code: "custom", path: ["target"], message: "Tujuan hanya untuk perubahan sebagian baris" });
  }
};

export const RequestSupplierChangePreviewSchema = RequestSupplierChangePreviewFieldsSchema.superRefine(targetNeedsLines);
export type RequestSupplierChangePreviewDTO = z.input<typeof RequestSupplierChangePreviewSchema>;

export const RequestSupplierChangeSchema = RequestSupplierChangeFieldsSchema.superRefine(targetNeedsLines);
export type RequestSupplierChangeDTO = z.input<typeof RequestSupplierChangeSchema>;

// --- Responses ---

export const ResponseSupplierChangePreviewSchema = z.object({
  // One row per touched draft: slug and version are null for a draft that the action would create.
  drafts: z.array(z.object({
    slug: z.string().nullable(),
    label: z.string(),
    version: z.number().int().positive().nullable(),
    total_before: z.number().nonnegative().nullable(),
    total_after: z.number().nonnegative(),
    category_before: z.enum(PurchaseOrderCategory).nullable(),
    category_after: z.enum(PurchaseOrderCategory),
    currency_after: z.enum(SupplierCurrency),
  })),
  lines: z.array(z.object({
    line_slug: z.string(),
    item_name: z.string(),
    ordered_qty: z.number().nonnegative(),
    unit_price_before: z.number().nonnegative(),
    unit_price_after: z.number().nonnegative().nullable(),
    line_total_after: z.number().nonnegative(),
    work_order_ids: z.array(z.number().int().positive()),
    priority: z.enum(RM_WORK_ORDER_PRIORITY),
  })),
  // Only for a part of the lines: the drafts that can take them, with the cause when one cannot.
  targets: z.array(z.object({
    slug: z.string(),
    label: z.string(),
    version: z.number().int().positive(),
    blocked_cause: z.enum(PURCHASE_ORDER_BLOCKER_CAUSE).nullable(),
  })),
  blockers: z.array(PoActionBlockerSchema),
  warnings: z.array(PoActionBlockerSchema),
});
export type ResponseSupplierChangePreviewDTO = z.infer<typeof ResponseSupplierChangePreviewSchema>;

export const ResponseSupplierChangeSchema = z.object({
  origin: PoActionDraftResultSchema,
  // null for a whole-draft change.
  target: z.object({ slug: z.string(), version: z.number().int().positive(), created: z.boolean() }).nullable(),
  // true when the answer is the stored first result of the same key.
  replayed: z.boolean(),
});
export type ResponseSupplierChangeDTO = z.infer<typeof ResponseSupplierChangeSchema>;
