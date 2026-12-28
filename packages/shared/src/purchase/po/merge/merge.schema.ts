import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { RM_WORK_ORDER_PRIORITY } from "../../../enums.js";
import {
  PoActionBlockerSchema,
  PoActionDraftResultSchema,
  PoActionExpectedVersionSchema,
  PoActionIdempotencyKeySchema,
  PoActionLineSlugSchema,
  PoActionReasonSchema,
} from "../po-action.schema.js";
import { PURCHASE_ORDER_PRIORITY_SUMMARY } from "../po.schema.js";

// Merge of 2 to 10 drafts into the main draft (docs/modules/purchase/draft-flexibility/api.md → Merge).
// The server reads every stored value (AB2, S10): the request names slugs, versions, and the reason only.

// S22: 2 to 10 drafts, unique slug.
const MergeDraftsSchema = z.array(z.strictObject({
  slug: PoActionLineSlugSchema,
  expected_version: PoActionExpectedVersionSchema,
})).min(2, "Pilih minimal 2 draft").max(10, "Maksimal 10 draft").superRefine((drafts, ctx) => {
  const seen = new Set<string>();
  drafts.forEach((draft, index) => {
    if (seen.has(draft.slug)) ctx.addIssue({ code: "custom", path: [index, "slug"], message: "Draft tidak boleh duplikat" });
    seen.add(draft.slug);
  });
});

// Unrefined bases (L397): derive `.pick`, `.omit`, or `.extend` for the form from these objects.
export const RequestMergePreviewFieldsSchema = z.strictObject({
  drafts: MergeDraftsSchema,
  main_slug: PoActionLineSlugSchema,
});
export type RequestMergePreviewFieldsDTO = z.input<typeof RequestMergePreviewFieldsSchema>;

export const RequestMergeFieldsSchema = RequestMergePreviewFieldsSchema.extend({
  reason: PoActionReasonSchema,
  idempotency_key: PoActionIdempotencyKeySchema,
});
export type RequestMergeFieldsDTO = z.input<typeof RequestMergeFieldsSchema>;

// The main draft is one of the drafts.
const mainIsOneOfDrafts = (request: { drafts: readonly { slug: string }[]; main_slug: string }, ctx: z.RefinementCtx): void => {
  if (!request.drafts.some((draft) => draft.slug === request.main_slug)) {
    ctx.addIssue({ code: "custom", path: ["main_slug"], message: "Draft utama harus salah satu draft yang dipilih" });
  }
};

export const RequestMergePreviewSchema = RequestMergePreviewFieldsSchema.superRefine(mainIsOneOfDrafts);
export type RequestMergePreviewDTO = z.input<typeof RequestMergePreviewSchema>;

export const RequestMergeSchema = RequestMergeFieldsSchema.superRefine(mainIsOneOfDrafts);
export type RequestMergeDTO = z.input<typeof RequestMergeSchema>;

// --- Responses ---

const MergePeriodSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

export const ResponseMergePreviewSchema = z.object({
  drafts: z.array(z.object({
    slug: z.string(),
    label: z.string(),
    version: z.number().int().positive(),
    priority_summary: z.enum(PURCHASE_ORDER_PRIORITY_SUMMARY).nullable(),
    item_count: z.number().int().nonnegative(),
    total_amount: z.number().nonnegative(),
    periods: z.array(MergePeriodSchema),
    work_order_ids: z.array(z.number().int().positive()),
  })),
  // One row per field or line value that differs between the drafts, with the value that the merge keeps.
  differences: z.array(z.object({
    field: z.string(),
    line_slug: z.string().nullable(),
    values: z.array(z.object({
      slug: z.string(),
      value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
    })),
    result: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  })),
  // null when a blocker stops the computation of the result.
  result: z.object({
    lines: z.array(z.object({
      item_name: z.string(),
      unit: z.string(),
      ordered_qty: z.number().nonnegative(),
      allocated_qty: z.number().nonnegative(),
      manual_qty: z.number().nonnegative(),
      origin_slugs: z.array(z.string()),
      work_order_ids: z.array(z.number().int().positive()),
      priority: z.enum(RM_WORK_ORDER_PRIORITY),
    })),
    total_amount: z.number().nonnegative(),
    supplier_payable_amount: z.number().nonnegative(),
    payment_terms: z.array(z.object({
      percent_of_total: z.number().nonnegative(),
      due_date: zDate,
      amount: z.number().nonnegative(),
    })),
    priority_summary: z.enum(PURCHASE_ORDER_PRIORITY_SUMMARY).nullable(),
    periods: z.array(MergePeriodSchema),
  }).nullable(),
  blockers: z.array(PoActionBlockerSchema),
});
export type ResponseMergePreviewDTO = z.infer<typeof ResponseMergePreviewSchema>;

export const ResponseMergeSchema = z.object({
  main: PoActionDraftResultSchema,
  removed: z.array(z.object({ slug: z.string(), po_label: z.string() })).min(1),
  // true when the answer is the stored first result of the same key.
  replayed: z.boolean(),
});
export type ResponseMergeDTO = z.infer<typeof ResponseMergeSchema>;
