import { z } from "zod";
import { PurchaseOrderSource } from "../../../enums.js";
import {
  PoActionBlockerSchema,
  PoActionDraftResultSchema,
  PoActionExpectedVersionSchema,
  PoActionIdempotencyKeySchema,
  PoActionLineSlugSchema,
  PoActionReasonSchema,
} from "../po-action.schema.js";
import {
  PURCHASE_ORDER_PRIORITY_SUMMARY,
  PurchaseNonnegativeDecimalSchema,
  PurchaseQuantitySchema,
} from "../po.schema.js";

// Split of a draft by Priority or by lines and quantity (docs/modules/purchase/draft-flexibility/api.md → Split).
// The server reads every stored value (AB2, S10): the request names slugs, quantities, and the reason only.
// The unit precision of a quantity (whole for FG, 2 decimals for RM) is a service rule (AC18); the schema holds 2 decimals.

export const PO_SPLIT_KIND = ["PRIORITY", "LINES"] as const;
export type PoSplitKindDTO = (typeof PO_SPLIT_KIND)[number];

// S22: a part names 1 to 100 unique lines, each with a quantity above 0.
const SplitPartSchema = z.strictObject({
  lines: z.array(z.strictObject({
    line_slug: PoActionLineSlugSchema,
    quantity: PurchaseQuantitySchema,
  })).min(1, "Pilih minimal 1 baris").max(100, "Maksimal 100 baris").superRefine((lines, ctx) => {
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      if (seen.has(line.line_slug)) ctx.addIssue({ code: "custom", path: [index, "line_slug"], message: "Baris tidak boleh duplikat dalam satu bagian" });
      seen.add(line.line_slug);
    });
  }),
});

// What stays in the origin draft for each line that a part names; 0 moves the whole line.
const SplitKeepSchema = z.strictObject({
  line_slug: PoActionLineSlugSchema,
  quantity: PurchaseNonnegativeDecimalSchema,
});

// Unrefined bases (L397): derive `.pick`, `.omit`, or `.extend` for the form from these objects.
// `parts` and `keep` are missing or [] for kind PRIORITY; the refinement states the rule per kind.
export const RequestSplitPreviewFieldsSchema = z.strictObject({
  expected_version: PoActionExpectedVersionSchema,
  kind: z.enum(PO_SPLIT_KIND),
  parts: z.array(SplitPartSchema).max(10, "Maksimal 10 bagian").optional(),
  keep: z.array(SplitKeepSchema).max(100, "Maksimal 100 baris").optional(),
});
export type RequestSplitPreviewFieldsDTO = z.input<typeof RequestSplitPreviewFieldsSchema>;

export const RequestSplitFieldsSchema = RequestSplitPreviewFieldsSchema.extend({
  reason: PoActionReasonSchema,
  idempotency_key: PoActionIdempotencyKeySchema,
});
export type RequestSplitFieldsDTO = z.input<typeof RequestSplitFieldsSchema>;

type SplitShape = {
  kind: PoSplitKindDTO;
  parts?: readonly { lines: readonly { line_slug: string }[] }[];
  keep?: readonly { line_slug: string }[];
};

const splitRules = (request: SplitShape, ctx: z.RefinementCtx): void => {
  const parts = request.parts ?? [];
  const keep = request.keep ?? [];
  if (request.kind === "PRIORITY") {
    if (parts.length > 0) ctx.addIssue({ code: "custom", path: ["parts"], message: "Pisah per Priority tidak memakai bagian" });
    if (keep.length > 0) ctx.addIssue({ code: "custom", path: ["keep"], message: "Pisah per Priority tidak memakai sisa" });
    return;
  }
  if (parts.length === 0) {
    ctx.addIssue({ code: "custom", path: ["parts"], message: "Pilih minimal 1 bagian" });
    return;
  }
  const named = new Set(parts.flatMap((part) => part.lines.map((line) => line.line_slug)));
  const kept = new Set<string>();
  keep.forEach((entry, index) => {
    if (!named.has(entry.line_slug)) {
      ctx.addIssue({ code: "custom", path: ["keep", index, "line_slug"], message: "Baris ini tidak ada di bagian mana pun" });
    } else if (kept.has(entry.line_slug)) {
      ctx.addIssue({ code: "custom", path: ["keep", index, "line_slug"], message: "Sisa baris tidak boleh duplikat" });
    }
    kept.add(entry.line_slug);
  });
  if ([...named].some((slug) => !kept.has(slug))) {
    ctx.addIssue({ code: "custom", path: ["keep"], message: "Setiap baris yang dibagi harus memiliki sisa (boleh 0)" });
  }
};

export const RequestSplitPreviewSchema = RequestSplitPreviewFieldsSchema.superRefine(splitRules);
export type RequestSplitPreviewDTO = z.input<typeof RequestSplitPreviewSchema>;

export const RequestSplitSchema = RequestSplitFieldsSchema.superRefine(splitRules);
export type RequestSplitDTO = z.input<typeof RequestSplitSchema>;

// --- Responses ---

export const ResponseSplitPreviewSchema = z.object({
  // One row per resulting draft; slug is null for a draft that the action would create ("Draft baru <n>").
  drafts: z.array(z.object({
    slug: z.string().nullable(),
    label: z.string(),
    item_count: z.number().int().nonnegative(),
    total_amount: z.number().nonnegative(),
    priority_summary: z.enum(PURCHASE_ORDER_PRIORITY_SUMMARY).nullable(),
    source: z.enum(PurchaseOrderSource),
  })),
  blockers: z.array(PoActionBlockerSchema),
});
export type ResponseSplitPreviewDTO = z.infer<typeof ResponseSplitPreviewSchema>;

export const ResponseSplitSchema = z.object({
  origin: PoActionDraftResultSchema,
  created: z.array(PoActionDraftResultSchema).min(1),
  // true when the answer is the stored first result of the same key.
  replayed: z.boolean(),
});
export type ResponseSplitDTO = z.infer<typeof ResponseSplitSchema>;
