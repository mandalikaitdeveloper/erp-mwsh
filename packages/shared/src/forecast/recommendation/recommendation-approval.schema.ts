import { z } from "zod";
import { PurchaseOrderCategory } from "../../enums.js";
import {
  checkRecommendationUniqueUnits,
  isRecommendationOneMonth,
  RECOMMENDATION_MAX_UNITS,
  RECOMMENDATION_ONE_MONTH_MESSAGE,
  recommendationFingerprint,
  recommendationIdempotencyKey,
  RecommendationApprovalStageSchema,
  RecommendationItemRowSchema,
  RecommendationUnitCauseSchema,
  RecommendationUnitRefSchema,
  RecommendationUnitSchema,
  ResponseRecommendationActionResultSchema,
} from "./recommendation.schema.js";

// The approve (level 2) and its preview (api.md → Approve body). The routes live in
// apps/api/src/modules/application/purchase/po/recommendation-approval/, because the approve creates Draft POs.

export const RECOMMENDATION_APPROVE_GROUPING = ["MERGE", "SEPARATE"] as const;
export const RecommendationApproveGroupingSchema = z.enum(RECOMMENDATION_APPROVE_GROUPING);
export type RecommendationApproveGroupingDTO = z.infer<typeof RecommendationApproveGroupingSchema>;

export const RECOMMENDATION_APPROVE_MODE = ["SIGNED", "EMPTY"] as const;
export const RecommendationApproveModeSchema = z.enum(RECOMMENDATION_APPROVE_MODE);
export type RecommendationApproveModeDTO = z.infer<typeof RecommendationApproveModeSchema>;

// SIGNED: a WAITING_APPROVAL unit with its active level-1 row. EMPTY: a new-flow empty unit, no level 1 (BR14).
export const RecommendationApproveEntrySchema = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("SIGNED"),
    unit: RecommendationUnitSchema,
    fingerprint: recommendationFingerprint,
    maker_sign_off_id: z.guid("Id tanda tangan tidak valid"),
  }),
  z.strictObject({
    mode: z.literal("EMPTY"),
    unit: RecommendationUnitSchema,
    fingerprint: recommendationFingerprint,
    lifecycle_id: z.guid("Id tanda tangan tidak valid").nullable(),
  }),
]);
export type RecommendationApproveEntryDTO = z.input<typeof RecommendationApproveEntrySchema>;

type ApproveEntry = z.output<typeof RecommendationApproveEntrySchema>;

/** The EMPTY entries of one request are in one month (400, AC44). SIGNED entries may span months. */
const checkEmptyEntriesOneMonth = z.superRefine<ApproveEntry[]>((entries, ctx) => {
  if (!isRecommendationOneMonth(entries.filter((entry) => entry.mode === "EMPTY"))) {
    ctx.addIssue({ code: "custom", message: RECOMMENDATION_ONE_MONTH_MESSAGE });
  }
});

// At most 200 entries, SIGNED and EMPTY together; no duplicate unit (S15, AC38).
const approveEntries = z.array(RecommendationApproveEntrySchema)
  .min(1, "Pilih minimal 1 unit")
  .max(RECOMMENDATION_MAX_UNITS, "Maksimal 200 unit sekali proses")
  .check(checkRecommendationUniqueUnits)
  .check(checkEmptyEntriesOneMonth);

// `grouping` is required by the server only when the two counts differ (409 RECOMMENDATION_GROUPING_REQUIRED).
export const RequestRecommendationApproveSchema = z.strictObject({
  idempotency_key: recommendationIdempotencyKey,
  grouping: RecommendationApproveGroupingSchema.optional(),
  units: approveEntries,
});
export type RequestRecommendationApproveDTO = z.input<typeof RequestRecommendationApproveSchema>;

// The approve body without idempotency_key and grouping. Read-only; a POST because the body holds up to 200 units.
export const RequestRecommendationApprovePreviewSchema = z.strictObject({ units: approveEntries });
export type RequestRecommendationApprovePreviewDTO = z.input<typeof RequestRecommendationApprovePreviewSchema>;

const count = z.number().int().nonnegative();

// One Draft PO of an approved unit. po_category lets the screen check the PO read key before it draws a link.
export const RecommendationApproveDraftPoSchema = z.object({
  po_slug: z.string(),
  po_category: z.enum(PurchaseOrderCategory),
  supplier_name: z.string(),
});
export type RecommendationApproveDraftPoDTO = z.infer<typeof RecommendationApproveDraftPoSchema>;

export const ResponseRecommendationApproveResultSchema = ResponseRecommendationActionResultSchema.extend({
  // The Draft POs that this unit got in the first run; a replay keeps them (AC16c).
  draft_pos: z.array(RecommendationApproveDraftPoSchema),
  // PU3 (BR16), additive (L034): the Draft POs of the unit that the approve adjusted, and the slugs of the drafts that it deleted
  // because no line was left. Optional so a response from before PU3 still parses.
  adjusted_draft_pos: z.array(RecommendationApproveDraftPoSchema).optional(),
  deleted_draft_po_slugs: z.array(z.string()).optional(),
});
export type ResponseRecommendationApproveResultDTO = z.infer<typeof ResponseRecommendationApproveResultSchema>;

export const ResponseRecommendationApproveSchema = z.object({
  results: z.array(ResponseRecommendationApproveResultSchema),
  approved_count: count,
  already_approved_count: count,
  confirmed_empty_count: count,
  draft_po_count: count,
  skipped_count: count,
  replayed: z.boolean(),
});
export type ResponseRecommendationApproveDTO = z.infer<typeof ResponseRecommendationApproveSchema>;

// A skipped unit of the preview, a union on `cause` (B1-R2-F2). The SUPPLIER_MISSING branch requires at least one item
// row, in the parsed value and in the inferred type: the user needs the rows to know which item to fix (api.md → Request
// and response shape, AC5). Every other cause keeps the rows optional.
const skippedUnitBase = {
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  current_stage: RecommendationApprovalStageSchema.nullable().optional(),
};
const RecommendationApproveSkippedSchema = z.discriminatedUnion("cause", [
  z.object({ ...skippedUnitBase, cause: z.literal("SUPPLIER_MISSING"), rows: z.tuple([RecommendationItemRowSchema], RecommendationItemRowSchema) }),
  z.object({ ...skippedUnitBase, cause: RecommendationUnitCauseSchema.exclude(["SUPPLIER_MISSING"]), rows: z.array(RecommendationItemRowSchema).optional() }),
]);

export const ResponseRecommendationApprovePreviewSchema = z.object({
  unit_count: count,
  work_order_count: count,
  merge_po_count: count,
  separate_po_count: count,
  grouping_required: z.boolean(),
  empty_unit_count: count,
  skipped: z.array(RecommendationApproveSkippedSchema),
  // Information only: a line quantity under min_buy (BR10).
  min_buy_notes: z.array(z.object({
    item_id: z.guid(), sku: z.string(), name: z.string(),
    quantity: z.number().finite().nonnegative(), min_buy: z.number().finite().nonnegative(),
  })),
});
export type ResponseRecommendationApprovePreviewDTO = z.infer<typeof ResponseRecommendationApprovePreviewSchema>;

// 409 RECOMMENDATION_GROUPING_REQUIRED carries both counts.
export const RecommendationGroupingRequiredDetailsSchema = z.object({ merge_po_count: count, separate_po_count: count });
export type RecommendationGroupingRequiredDetailsDTO = z.infer<typeof RecommendationGroupingRequiredDetailsSchema>;
