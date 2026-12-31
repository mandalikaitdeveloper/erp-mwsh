import { z } from "zod";
import { withoutControlText } from "../../lib/control-text.js";
import { PURCHASE_ORDER_BLOCKER_ACTION, PURCHASE_ORDER_BLOCKER_CAUSE, PURCHASE_ORDER_BLOCKER_OWNER } from "./po.schema.js";

// Shared pieces of the three PU2 draft actions: supplier change, merge, and split
// (docs/modules/purchase/draft-flexibility/api.md). This file imports from po.schema.ts, never the reverse.

// A supplier change moves lines to a new draft or to an existing draft of the new supplier (BR2).
export const PO_ACTION_TARGET_KIND = ["NEW", "EXISTING"] as const;
export type PoActionTargetKindDTO = (typeof PO_ACTION_TARGET_KIND)[number];

// The PU1 blocker row plus `details` (an object or null): the values that a cause text names (currencies, months, counts).
export const PoActionBlockerSchema = z.object({
  cause: z.enum(PURCHASE_ORDER_BLOCKER_CAUSE),
  owners: z.array(z.enum(PURCHASE_ORDER_BLOCKER_OWNER)).min(1),
  action: z.enum(PURCHASE_ORDER_BLOCKER_ACTION),
  item_slugs: z.array(z.string()),
  details: z.record(z.string(), z.json()).nullable(),
});
export type PoActionBlockerDTO = z.infer<typeof PoActionBlockerSchema>;

// The `details` of a 422 PO_ACTION_BLOCKED: every refusing cause at once (BR20).
export const PoActionBlockedDetailsSchema = z.object({
  blockers: z.array(PoActionBlockerSchema).min(1),
});
export type PoActionBlockedDetailsDTO = z.infer<typeof PoActionBlockedDetailsSchema>;

// The write responses name a draft by slug, version, and line count only; the screen reads the detail (L648).
export const PoActionDraftResultSchema = z.object({
  slug: z.string(),
  version: z.number().int().positive(),
  line_count: z.number().int().nonnegative(),
});
export type PoActionDraftResultDTO = z.infer<typeof PoActionDraftResultSchema>;

// BR17: the version of a draft as the screen read it; another stored version answers 409.
export const PoActionExpectedVersionSchema = z.number().int().positive();
export type PoActionExpectedVersionDTO = z.infer<typeof PoActionExpectedVersionSchema>;

// S11: the key of one attempt. The service lowercases it before the lookup, the hash, and the stored row (L469).
export const PoActionIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
export type PoActionIdempotencyKeyDTO = z.infer<typeof PoActionIdempotencyKeySchema>;

// BR21, AC30: the note of a supplier change is required. S26: the control characters go before the length check.
export const PoActionNoteSchema = z.string("Catatan wajib diisi")
  .transform((value) => withoutControlText(value).trim())
  .pipe(z.string().min(1, "Catatan wajib diisi").max(500, "Catatan maksimal 500 karakter"));
export type PoActionNoteDTO = z.infer<typeof PoActionNoteSchema>;

// draft-move-panel BR11: the note key is required, but it may be empty. Only the service knows if the supplier stays, so it refuses an
// empty note for another supplier with 400.
export const PoActionOptionalNoteSchema = z.string("Catatan wajib diisi")
  .transform((value) => withoutControlText(value).trim())
  .pipe(z.string().max(500, "Catatan maksimal 500 karakter"));
export type PoActionOptionalNoteDTO = z.infer<typeof PoActionOptionalNoteSchema>;

// BR15: the reason of a merge or split is optional. Missing, null, and empty after the strip become null.
export const PoActionReasonSchema = z.string().nullable().optional()
  .transform((value) => (value === undefined || value === null ? null : withoutControlText(value).trim() || null))
  .pipe(z.string().max(500, "Alasan maksimal 500 karakter").nullable());
export type PoActionReasonDTO = z.infer<typeof PoActionReasonSchema>;

// A line or draft slug of a request. S22: a list of them is bounded and unique; an issue sits on the repeated item.
export const PoActionLineSlugSchema = z.string().trim().min(1).max(255);
export type PoActionLineSlugDTO = z.infer<typeof PoActionLineSlugSchema>;
export const poActionUniqueSlugs = (slugs: readonly string[], ctx: z.RefinementCtx, message: string): void => {
  const seen = new Set<string>();
  slugs.forEach((slug, index) => {
    if (seen.has(slug)) ctx.addIssue({ code: "custom", path: [index], message });
    seen.add(slug);
  });
};
