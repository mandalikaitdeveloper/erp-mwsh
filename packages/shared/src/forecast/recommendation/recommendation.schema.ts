import { z } from "zod";
import { PurchaseOrderCategory, PurchaseOrderStatus, RECOMMENDATION_SIGN_OFF_SCOPE, RM_WORK_ORDER_PRIORITY } from "../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { withoutControlText } from "../../lib/control-text.js";
import { zPaginated } from "../../lib/paginated.js";
import { RmPlanningGroupSchema } from "../rm/rm-planning.schema.js";
import { RecommendationStageSchema } from "../sign-off/sign-off.schema.js";

// Recommendation approval (docs/modules/forecast/recommendation-approval/api.md). The unit reads, the Priority write,
// submit, revise, reject, and confirm empty. The approve and its preview: recommendation-approval.schema.ts.

// --- Codes (not Prisma enums) ---

// The stage of a new-flow unit, computed on read (flow.md → Stage computation). A legacy unit keeps RECOMMENDATION_STAGE.
export const RECOMMENDATION_APPROVAL_STAGE = ["DRAFT", "WAITING_APPROVAL", "REVISION_REQUIRED", "APPROVED", "CONFIRMED_EMPTY"] as const;
export const RecommendationApprovalStageSchema = z.enum(RECOMMENDATION_APPROVAL_STAGE);
export type RecommendationApprovalStageDTO = z.infer<typeof RecommendationApprovalStageSchema>;

// LEGACY: the unit is in recommendation_legacy_units and finishes in the old flow (BR20).
export const RECOMMENDATION_FLOW = ["RECOMMENDATION", "LEGACY"] as const;
export const RecommendationFlowSchema = z.enum(RECOMMENDATION_FLOW);
export type RecommendationFlowDTO = z.infer<typeof RecommendationFlowSchema>;

// The tabs of the month list (GET units). The server filters before the limit.
export const RECOMMENDATION_UNITS_FILTER = ["ALL", "READY", "EMPTY", "NOT_READY", "DONE"] as const;
export const RecommendationUnitsFilterSchema = z.enum(RECOMMENDATION_UNITS_FILTER);
export type RecommendationUnitsFilterDTO = z.infer<typeof RecommendationUnitsFilterSchema>;

export const RECOMMENDATION_ACTION_RESULT = ["APPROVED", "CONFIRMED_EMPTY", "REJECTED", "ALREADY_APPROVED", "SKIPPED"] as const;
export const RecommendationActionResultSchema = z.enum(RECOMMENDATION_ACTION_RESULT);
export type RecommendationActionResultDTO = z.infer<typeof RecommendationActionResultSchema>;

// The cause of a SKIPPED unit in a multi-unit request (api.md → Request errors and unit causes).
export const RECOMMENDATION_UNIT_CAUSE = [
  "LEGACY", "WRONG_STAGE", "SIGN_OFF_STALE", "RM_PERIOD_FINALIZED", "SUPPLIER_MISSING", "SUPPLIER_CHANGED",
  "RATE_MISSING", "OPEN_PO", "NOT_EMPTY", "EMPTY", "ALREADY_APPROVED", "QUANTITY_OVER_LIMIT",
  // PU3 (transaction-control BR16): the adjustment of a Draft PO does not convert exactly to the line unit.
  "DRAFT_ADJUSTMENT_NOT_EXACT",
] as const;
export const RecommendationUnitCauseSchema = z.enum(RECOMMENDATION_UNIT_CAUSE);
export type RecommendationUnitCauseDTO = z.infer<typeof RecommendationUnitCauseSchema>;

// Blocking strip (BR24, ui.md → Blocking indicators): one code per row of that table that the server can read.
// "Pengelompokan belum dipilih" is a dialog state and "Anda tidak punya akses" is a client permission check: no code.
export const RECOMMENDATION_BLOCKER_CAUSE = [
  "SUPPLIER_MISSING", "NOT_SUBMITTED", "WAITING_APPROVAL", "EMPTY_CONFIRMATION_REQUIRED", "REVISION_REQUIRED",
  "DRAFT_PO_CREATED", "DRAFT_PO_OPEN", "PO_PENDING_APPROVAL", "PO_OPEN_QTY",
  "SIGN_OFF_STALE", "RM_PERIOD_FINALIZED", "RATE_MISSING", "LEGACY", "LEGACY_FINISHED",
] as const;
export const RecommendationBlockerCauseSchema = z.enum(RECOMMENDATION_BLOCKER_CAUSE);
export type RecommendationBlockerCauseDTO = z.infer<typeof RecommendationBlockerCauseSchema>;

// The owner roles of README → Actors and ui.md → Blocking indicators.
export const RECOMMENDATION_BLOCKER_OWNER = ["PPIC", "MANAGER_SC", "PURCHASE", "ADMIN_FORECAST", "ADMIN_KURS"] as const;
export const RecommendationBlockerOwnerSchema = z.enum(RECOMMENDATION_BLOCKER_OWNER);
export type RecommendationBlockerOwnerDTO = z.infer<typeof RecommendationBlockerOwnerSchema>;

// The action column of ui.md → Blocking indicators; the screen holds the Indonesian text.
export const RECOMMENDATION_BLOCKER_ACTION = [
  "SET_PREFERRED_SUPPLIER", "SUBMIT", "APPROVE_OR_REJECT", "CONFIRM_EMPTY", "EDIT_AND_RESUBMIT", "VIEW_DRAFT_PO",
  "DELETE_DRAFT_WITH_REASON", "REQUEST_CORRECTION_THEN_DELETE", "CANCEL_PO_QTY", "REJECT_THEN_RESUBMIT",
  "UNFINALIZE_PERIOD", "REFRESH_RATE", "FINISH_ON_CANDIDATES", "NO_ACTION",
] as const;
export const RecommendationBlockerActionSchema = z.enum(RECOMMENDATION_BLOCKER_ACTION);
export type RecommendationBlockerActionDTO = z.infer<typeof RecommendationBlockerActionSchema>;

// The cause of one item row of a list cause (BR5: no or two active preferred suppliers; a missing rate).
export const RECOMMENDATION_ITEM_ROW_CAUSE = ["NO_PREFERRED_SUPPLIER", "MULTIPLE_PREFERRED_SUPPLIERS", "RATE_MISSING"] as const;
export const RecommendationItemRowCauseSchema = z.enum(RECOMMENDATION_ITEM_ROW_CAUSE);
export type RecommendationItemRowCauseDTO = z.infer<typeof RecommendationItemRowCauseSchema>;

// The events of the unit history (api.md → History events), from three append-only sources.
export const RECOMMENDATION_HISTORY_EVENT = [
  "SUBMITTED", "APPROVED", "REJECTED", "REVISED", "EMPTY_CONFIRMED", "EMPTY_ENDED",
  "MAKER_REVOKED", "APPROVER_REVOKED",
  "WO_CREATED", "WO_QUANTITY_UPDATED", "WO_PRIORITY_UPDATED", "WO_APPROVED", "WO_RESET",
  "DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED", "WO_MOVED_OUT", "WO_MOVED_IN",
  "DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT",
  // PU3 (transaction-control api.md → History): a WO return and a Draft PO adjustment of the revised unit.
  "DRAFT_PO_WO_RETURNED", "DRAFT_PO_ADJUSTED",
  // purchase-estimate BR17: the release move of an unfinished legacy unit to the new flow.
  "LEGACY_MOVED",
] as const;
export const RecommendationHistoryEventSchema = z.enum(RECOMMENDATION_HISTORY_EVENT);
export type RecommendationHistoryEventDTO = z.infer<typeof RecommendationHistoryEventSchema>;

// The new error codes (api.md → Error cases). RECOMMENDATION_LOCKED and RECOMMENDATION_NOT_RELEASED live in
// RECOMMENDATION_ERROR_CODE (sign-off.schema.ts); SIGN_OFF_STALE in SIGN_OFF_ERROR_CODE.
export const RECOMMENDATION_APPROVAL_ERROR_CODE = {
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  RECOMMENDATION_SUPPLIER_CHANGED: "RECOMMENDATION_SUPPLIER_CHANGED",
  RECOMMENDATION_LOCK_SET_CHANGED: "RECOMMENDATION_LOCK_SET_CHANGED",
  RECOMMENDATION_WRONG_STAGE: "RECOMMENDATION_WRONG_STAGE",
  RECOMMENDATION_LEGACY_UNIT: "RECOMMENDATION_LEGACY_UNIT",
  RECOMMENDATION_FLOW_UNIT: "RECOMMENDATION_FLOW_UNIT",
  RECOMMENDATION_LEGACY_CLOSED: "RECOMMENDATION_LEGACY_CLOSED",
  RECOMMENDATION_ALLOCATION_LOCKED: "RECOMMENDATION_ALLOCATION_LOCKED",
  RECOMMENDATION_GROUPING_REQUIRED: "RECOMMENDATION_GROUPING_REQUIRED",
  RECOMMENDATION_SUPPLIER_MISSING: "RECOMMENDATION_SUPPLIER_MISSING",
  RECOMMENDATION_EMPTY: "RECOMMENDATION_EMPTY",
  RECOMMENDATION_NOT_EMPTY: "RECOMMENDATION_NOT_EMPTY",
  RECOMMENDATION_RATE_MISSING: "RECOMMENDATION_RATE_MISSING",
  RECOMMENDATION_BATCH_TOO_LARGE: "RECOMMENDATION_BATCH_TOO_LARGE",
  WORK_ORDER_BELOW_ALLOCATED: "WORK_ORDER_BELOW_ALLOCATED",
  // PU3 (transaction-control api.md → Error cases). 409: a WO writer on a WO locked by a PO (BR13, details `po_numbers`), and the
  // defect guard of the draft adjustment (BR17; no valid input reaches it).
  WORK_ORDER_LINKED_TO_PO: "WORK_ORDER_LINKED_TO_PO",
  RECOMMENDATION_WO_ALLOCATION_EXCEEDED: "RECOMMENDATION_WO_ALLOCATION_EXCEEDED",
} as const;
export type RecommendationApprovalErrorCode = (typeof RECOMMENDATION_APPROVAL_ERROR_CODE)[keyof typeof RECOMMENDATION_APPROVAL_ERROR_CODE];

// --- Bounds ---

export const RECOMMENDATION_MAX_UNITS = 200;
export const RECOMMENDATION_MAX_PRIORITY_ROWS = 500;
export const RECOMMENDATION_MAX_MONTHS = 12;
export const RECOMMENDATION_UNITS_LIMIT_MAX = 200;

// --- Field building blocks ---

// SHA-256 hex of the unit content, as the wo-signature fingerprint.
export const recommendationFingerprint = z.string().regex(/^[0-9a-f]{64}$/, "Sidik jari konten tidak valid");
export const recommendationIdempotencyKey = z.uuid("Idempotency key harus UUID");
const signOffId = z.guid("Id tanda tangan tidak valid");
const bodyMonth = z.number().int().min(1).max(12);
const bodyYear = z.number().int().min(2000).max(2100);
const queryMonth = zQueryNumber.pipe(bodyMonth);
const queryYear = zQueryNumber.pipe(bodyYear);
const count = z.number().int().nonnegative();
const quantity = z.number().finite().nonnegative();
const unitKey = z.string().trim().min(1).max(36);
const unitShape = { kind: z.enum(RECOMMENDATION_SIGN_OFF_SCOPE), key: unitKey };

type UnitIdentity = { kind: (typeof RECOMMENDATION_SIGN_OFF_SCOPE)[number]; key: string; month: number; year: number };

/** `key` is the group code (RM_GROUP), the Projection id (PRODEV), or the literal DISCONTINUE (api.md → Endpoints). */
export const checkRecommendationUnitKey = z.superRefine<{ kind: UnitIdentity["kind"]; key: string }>((unit, ctx) => {
  const valid = unit.kind === "RM_GROUP" ? RmPlanningGroupSchema.safeParse(unit.key).success
    : unit.kind === "PRODEV" ? z.guid().safeParse(unit.key).success
    : unit.key === "DISCONTINUE";
  if (!valid) ctx.addIssue({ code: "custom", path: ["key"], message: `Kunci unit tidak valid untuk ${unit.kind}` });
});

/** The natural key of a unit, for duplicate checks of a unit list. */
export const recommendationUnitKey = (unit: UnitIdentity): string => `${unit.kind}:${unit.key}:${unit.year}:${unit.month}`;

/** A unit list holds no duplicate unit (400, AC38). `entries` are objects with a `unit`. */
export const checkRecommendationUniqueUnits = z.superRefine<Array<{ unit: UnitIdentity }>>((entries, ctx) => {
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    const key = recommendationUnitKey(entry.unit);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: [index, "unit"], message: "Unit tidak boleh duplikat" });
    seen.add(key);
  });
});

/** True when every entry is in one month (BR14, AC20e, AC44). */
export const isRecommendationOneMonth = (entries: Array<{ unit: UnitIdentity }>): boolean =>
  new Set(entries.map((entry) => `${entry.unit.year}-${entry.unit.month}`)).size <= 1;
export const RECOMMENDATION_ONE_MONTH_MESSAGE = "Semua unit kosong harus dalam satu bulan";

/** All entries in one month (BR14, AC20e). */
export const checkRecommendationOneMonth = z.superRefine<Array<{ unit: UnitIdentity }>>((entries, ctx) => {
  if (!isRecommendationOneMonth(entries)) ctx.addIssue({ code: "custom", message: RECOMMENDATION_ONE_MONTH_MESSAGE });
});

// --- Unit identity ---

// Request body unit (strict: an unknown field is a 400, AB1).
export const RecommendationUnitSchema = z.strictObject({ ...unitShape, month: bodyMonth, year: bodyYear })
  .check(checkRecommendationUnitKey);
export type RecommendationUnitDTO = z.infer<typeof RecommendationUnitSchema>;

// Response unit (not strict: a later additive field stays readable by a deployed client, L034).
export const RecommendationUnitRefSchema = z.object({ ...unitShape, month: bodyMonth, year: bodyYear });
export type RecommendationUnitRefDTO = z.infer<typeof RecommendationUnitRefSchema>;

const unitQueryFields = { ...unitShape, month: queryMonth, year: queryYear };

export const QueryRecommendationUnitSchema = z.object(unitQueryFields).check(checkRecommendationUnitKey);
export type QueryRecommendationUnitDTO = z.infer<typeof QueryRecommendationUnitSchema>;

// --- Shared response parts ---

// 409 WORK_ORDER_LINKED_TO_PO: the PO numbers that lock the WO (BR13, AC20).
export const RecommendationWorkOrderLinkedDetailsSchema = z.object({ po_numbers: z.array(z.string()).min(1) });
export type RecommendationWorkOrderLinkedDetailsDTO = z.infer<typeof RecommendationWorkOrderLinkedDetailsSchema>;

// GET unit: the WOs that a revise would touch (BR13, BR16). Null unless the unit is APPROVED or in revision.
export const RecommendationReviseImpactSchema = z.object({
  linked_work_order_count: count,
  draft_adjust_work_order_count: count,
});
export type RecommendationReviseImpactDTO = z.infer<typeof RecommendationReviseImpactSchema>;

// One item row of a list cause, also the `rows[]` of 422 RECOMMENDATION_SUPPLIER_MISSING (AC5).
export const RecommendationItemRowSchema = z.object({
  item_id: z.guid(), sku: z.string(), name: z.string(), cause: RecommendationItemRowCauseSchema,
});
export type RecommendationItemRowDTO = z.infer<typeof RecommendationItemRowSchema>;

// One PO LINE that blocks a revise (the `pos[]` of a blocker; AC21). po_number is null for a draft.
// `item_sku` and `unit_name` name the line and the unit of `open_qty`; each is null only when the PO line snapshot is empty and the master value is missing.
// Nullable and additive, so a deployed client that does not know them keeps parsing (L034).
export const RecommendationBlockingPoSchema = z.object({
  po_slug: z.string(), po_number: z.string().nullable(), supplier_name: z.string(),
  status: z.enum(PurchaseOrderStatus), open_qty: quantity,
  item_sku: z.string().nullable(), unit_name: z.string().nullable(),
});
export type RecommendationBlockingPoDTO = z.infer<typeof RecommendationBlockingPoSchema>;

// One row of the blocking strip: all causes of the unit, not only the first (BR24).
export const RecommendationBlockerSchema = z.object({
  cause: RecommendationBlockerCauseSchema,
  // Most causes have one owner; LEGACY and LEGACY_FINISHED have two (ui.md → Blocking indicators).
  owners: z.array(RecommendationBlockerOwnerSchema).min(1),
  action: RecommendationBlockerActionSchema,
  rows: z.array(RecommendationItemRowSchema).optional(),
  pos: z.array(RecommendationBlockingPoSchema).optional(),
});
export type RecommendationBlockerDTO = z.infer<typeof RecommendationBlockerSchema>;

// The level-1 box ("Dibuat Oleh") of the active MAKER row.
export const RecommendationMakerSchema = z.object({
  sign_off_id: signOffId, signer_name: z.string(), signer_email: z.string(),
  signature_url: z.string().nullable(), signed_at: zDate,
});
export type RecommendationMakerDTO = z.infer<typeof RecommendationMakerSchema>;

// The level-2 box ("Diketahui Oleh") of the active APPROVER row, or the empty confirmation.
export const RecommendationApproverSchema = RecommendationMakerSchema.extend({ is_empty_confirmation: z.boolean() });
export type RecommendationApproverDTO = z.infer<typeof RecommendationApproverSchema>;

export const RecommendationUnitTotalsSchema = z.object({
  work_order_count: count, priority_count: count, non_priority_count: count,
});
export type RecommendationUnitTotalsDTO = z.infer<typeof RecommendationUnitTotalsSchema>;

// The flow decides the stage list: a legacy unit keeps the old stages and carries legacy_finished (BR27).
const newFlowState = { flow: z.literal("RECOMMENDATION"), stage: RecommendationApprovalStageSchema, legacy_finished: z.null() };
const legacyFlowState = { flow: z.literal("LEGACY"), stage: RecommendationStageSchema, legacy_finished: z.boolean() };

// --- GET unit ---

const unitReadFields = {
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  // True when the unit has no WO with quantity above 0 (BR14).
  empty: z.boolean(),
  fingerprint: recommendationFingerprint,
  // flow.md → lifecycle id; null when the unit has no sign-off row.
  lifecycle_id: signOffId.nullable(),
  totals: RecommendationUnitTotalsSchema,
  maker: RecommendationMakerSchema.nullable(),
  approver: RecommendationApproverSchema.nullable(),
  // The note of the latest REJECTED row while the unit is REVISION_REQUIRED; else null.
  reject_note: z.string().nullable(),
  blockers: z.array(RecommendationBlockerSchema),
  // PU3, additive (L034): the counts of the BR13 and BR16 WOs; optional so a response from before PU3 still parses.
  revise_impact: RecommendationReviseImpactSchema.nullable().optional(),
};
export const ResponseRecommendationUnitSchema = z.discriminatedUnion("flow", [
  z.object({ ...unitReadFields, ...newFlowState }),
  z.object({ ...unitReadFields, ...legacyFlowState }),
]);
export type ResponseRecommendationUnitDTO = z.infer<typeof ResponseRecommendationUnitSchema>;

// --- GET units (the Sheet) ---

const monthPair = /^(1[0-2]|[1-9])-(\d{4})$/;

// `months` is a comma list of `month-year` pairs, for example `1-2027,2-2027`: 1 to 12 pairs, no duplicate.
const monthsQuery = z.string().trim().min(1, "Pilih minimal 1 bulan").transform((value, ctx) => {
  const pairs: Array<{ month: number; year: number }> = [];
  const seen = new Set<string>();
  for (const part of value.split(",")) {
    const match = monthPair.exec(part.trim());
    const year = match ? Number(match[2]) : 0;
    if (!match || year < 2000 || year > 2100) {
      ctx.addIssue({ code: "custom", message: "Format bulan harus bulan-tahun, misalnya 1-2027" });
      return z.NEVER;
    }
    const key = `${match[1]}-${year}`;
    if (seen.has(key)) {
      ctx.addIssue({ code: "custom", message: "Bulan tidak boleh duplikat" });
      return z.NEVER;
    }
    seen.add(key);
    pairs.push({ month: Number(match[1]), year });
  }
  if (pairs.length > RECOMMENDATION_MAX_MONTHS) {
    ctx.addIssue({ code: "custom", message: "Maksimal 12 bulan" });
    return z.NEVER;
  }
  return pairs;
});

export const QueryRecommendationUnitsSchema = z.object({
  months: monthsQuery,
  filter: RecommendationUnitsFilterSchema.default("ALL"),
  // Opaque keyset cursor (year, month, kind, key) from `next_cursor`.
  cursor: z.string().trim().min(1).max(500).optional(),
  limit: zQueryNumber.pipe(z.number().int().min(1).max(RECOMMENDATION_UNITS_LIMIT_MAX)).default(50),
});
export type QueryRecommendationUnitsDTO = z.infer<typeof QueryRecommendationUnitsSchema>;

const unitsRowFields = {
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  empty: z.boolean(),
  fingerprint: recommendationFingerprint,
  lifecycle_id: signOffId.nullable(),
  maker_sign_off_id: signOffId.nullable(),
  approver_sign_off_id: signOffId.nullable(),
  work_order_count: count,
  priority_count: count,
  non_priority_count: count,
  blockers: z.array(RecommendationBlockerSchema),
  maker: RecommendationMakerSchema.nullable(),
  draft_po_count: count,
  // A new-flow WAITING_APPROVAL unit with no cause that the approve would skip (BR8).
  ready: z.boolean(),
};
export const ResponseRecommendationUnitsRowSchema = z.discriminatedUnion("flow", [
  z.object({ ...unitsRowFields, ...newFlowState }),
  z.object({ ...unitsRowFields, ...legacyFlowState }),
]);
export type ResponseRecommendationUnitsRowDTO = z.infer<typeof ResponseRecommendationUnitsRowSchema>;

export const ResponseRecommendationUnitsSchema = z.object({
  units: z.array(ResponseRecommendationUnitsRowSchema),
  next_cursor: z.string().nullable(),
  // Per tab, over all pages.
  counts: z.object({ all: count, ready: count, empty: count, not_ready: count, done: count }),
});
export type ResponseRecommendationUnitsDTO = z.infer<typeof ResponseRecommendationUnitsSchema>;

// --- GET unit/draft-pos and unit/history (paged) ---

const unitPageFields = {
  ...unitQueryFields,
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
};

export const QueryRecommendationDraftPosSchema = withListWindow(z.object(unitPageFields)).check(checkRecommendationUnitKey);
export type QueryRecommendationDraftPosDTO = z.infer<typeof QueryRecommendationDraftPosSchema>;

// One row per allocation of the unit's APPROVER row (BR22). po_category lets the screen check the PO read key first.
export const ResponseRecommendationDraftPoSchema = z.object({
  work_order_id: z.number().int().positive(),
  item_id: z.guid(), sku: z.string(), name: z.string(),
  quantity,
  work_order_priority: z.enum(RM_WORK_ORDER_PRIORITY),
  // Item unit.
  allocated_qty: quantity,
  po_slug: z.string(),
  po_number: z.string().nullable(),
  po_category: z.enum(PurchaseOrderCategory),
  supplier_name: z.string(),
  po_status: z.enum(PurchaseOrderStatus),
});
export type ResponseRecommendationDraftPoDTO = z.infer<typeof ResponseRecommendationDraftPoSchema>;

export const ResponseRecommendationDraftPoListSchema = zPaginated(ResponseRecommendationDraftPoSchema);
export type ResponseRecommendationDraftPoListDTO = z.infer<typeof ResponseRecommendationDraftPoListSchema>;

export const QueryRecommendationHistorySchema = withListWindow(z.object(unitPageFields)).check(checkRecommendationUnitKey);
export type QueryRecommendationHistoryDTO = z.infer<typeof QueryRecommendationHistorySchema>;

const historyValues = z.object({
  quantity: z.number().nullable().optional(),
  priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
});

// Newest first (occurred_at desc, id desc). The reference fields that do not apply to the event are null.
export const ResponseRecommendationHistoryRowSchema = z.object({
  id: z.string(),
  event: RecommendationHistoryEventSchema,
  occurred_at: zDate,
  actor_email: z.string(),
  actor_name: z.string().nullable(),
  sign_off_id: signOffId.nullable(),
  work_order_id: z.number().int().positive().nullable(),
  item: z.object({ item_id: z.guid(), sku: z.string(), name: z.string() }).nullable(),
  before: historyValues.nullable(),
  after: historyValues.nullable(),
  po_slug: z.string().nullable(),
  po_number: z.string().nullable(),
  supplier_name: z.string().nullable(),
  // The reject reason or the Draft PO delete reason.
  note: z.string().nullable(),
  // False for a WO change row from before the deploy: it shows under the unit that holds the WO now (A29).
  unit_known: z.boolean(),
});
export type ResponseRecommendationHistoryRowDTO = z.infer<typeof ResponseRecommendationHistoryRowSchema>;

export const ResponseRecommendationHistoryListSchema = zPaginated(ResponseRecommendationHistoryRowSchema);
export type ResponseRecommendationHistoryListDTO = z.infer<typeof ResponseRecommendationHistoryListSchema>;

// --- PATCH work-orders/priority (BR3) ---

export const RequestRecommendationWorkOrderPrioritySchema = z.strictObject({
  unit: RecommendationUnitSchema,
  rows: z.array(z.strictObject({
    work_order_id: z.number().int().positive(),
    expected_version: z.number().int().positive(),
  }))
    .min(1, "Pilih minimal 1 Work Order")
    .max(RECOMMENDATION_MAX_PRIORITY_ROWS, "Maksimal 500 Work Order sekali ubah")
    .superRefine((rows, ctx) => {
      const seen = new Set<number>();
      rows.forEach((row, index) => {
        if (seen.has(row.work_order_id)) ctx.addIssue({ code: "custom", path: [index, "work_order_id"], message: "Work Order tidak boleh duplikat" });
        seen.add(row.work_order_id);
      });
    }),
  priority: z.enum(RM_WORK_ORDER_PRIORITY),
});
export type RequestRecommendationWorkOrderPriorityDTO = z.input<typeof RequestRecommendationWorkOrderPrioritySchema>;

export const ResponseRecommendationWorkOrderPrioritySchema = z.object({
  updated_count: count,
  rows: z.array(z.object({ work_order_id: z.number().int().positive(), version: z.number().int().positive() })),
});
export type ResponseRecommendationWorkOrderPriorityDTO = z.infer<typeof ResponseRecommendationWorkOrderPrioritySchema>;

// --- POST submit and revise (exactly one unit) ---

export const RequestRecommendationSubmitSchema = z.strictObject({
  idempotency_key: recommendationIdempotencyKey,
  unit: RecommendationUnitSchema,
  fingerprint: recommendationFingerprint,
  lifecycle_id: signOffId.nullable(),
});
export type RequestRecommendationSubmitDTO = z.input<typeof RequestRecommendationSubmitSchema>;

export const ResponseRecommendationSubmitSchema = z.object({
  unit: RecommendationUnitRefSchema,
  stage: z.literal("WAITING_APPROVAL"),
  maker_sign_off_id: signOffId,
  replayed: z.boolean(),
});
export type ResponseRecommendationSubmitDTO = z.infer<typeof ResponseRecommendationSubmitSchema>;

export const RequestRecommendationReviseSchema = z.strictObject({
  idempotency_key: recommendationIdempotencyKey,
  unit: RecommendationUnitSchema,
  approver_sign_off_id: signOffId,
});
export type RequestRecommendationReviseDTO = z.input<typeof RequestRecommendationReviseSchema>;

export const ResponseRecommendationReviseSchema = z.object({
  unit: RecommendationUnitRefSchema,
  stage: z.literal("REVISION_REQUIRED"),
  ended_sign_off_ids: z.array(signOffId),
  reset_work_order_count: count,
  // PU3 (BR12), additive: the WOs of the unit that a PO links (BR13) and that a draft adjusts (BR16) at the revise.
  linked_work_order_count: count.optional(),
  draft_adjust_work_order_count: count.optional(),
  replayed: z.boolean(),
});
export type ResponseRecommendationReviseDTO = z.infer<typeof ResponseRecommendationReviseSchema>;

// --- Result row of a multi-unit action ---

export const ResponseRecommendationActionResultSchema = z.object({
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  result: RecommendationActionResultSchema,
  // Null unless result = SKIPPED.
  cause: RecommendationUnitCauseSchema.nullable(),
  // Set with the cause WRONG_STAGE.
  current_stage: RecommendationApprovalStageSchema.nullable().optional(),
  // Set with the cause SUPPLIER_MISSING or RATE_MISSING.
  rows: z.array(RecommendationItemRowSchema).optional(),
});
export type ResponseRecommendationActionResultDTO = z.infer<typeof ResponseRecommendationActionResultSchema>;

// --- POST reject (BR13) ---

export const RequestRecommendationRejectSchema = z.strictObject({
  idempotency_key: recommendationIdempotencyKey,
  units: z.array(z.strictObject({
    unit: RecommendationUnitSchema,
    fingerprint: recommendationFingerprint,
    maker_sign_off_id: signOffId,
  }))
    .min(1, "Pilih minimal 1 unit")
    .max(RECOMMENDATION_MAX_UNITS, "Maksimal 200 unit sekali proses")
    .check(checkRecommendationUniqueUnits),
  // C3-R1-F5, S26: the control characters go before the length check (like the PO delete reason), so a reason of such
  // characters is empty (400) and no stored reason holds a character that PostgreSQL rejects or that splits a log line.
  reason: z.string({ error: "Alasan wajib diisi" })
    .transform(withoutControlText)
    .pipe(z.string().trim().min(1, "Alasan wajib diisi").max(500, "Alasan maksimal 500 karakter")),
});
export type RequestRecommendationRejectDTO = z.input<typeof RequestRecommendationRejectSchema>;

export const ResponseRecommendationRejectSchema = z.object({
  results: z.array(ResponseRecommendationActionResultSchema),
  rejected_count: count,
  skipped_count: count,
  replayed: z.boolean(),
});
export type ResponseRecommendationRejectDTO = z.infer<typeof ResponseRecommendationRejectSchema>;

// --- POST confirm-empty (BR14) ---

export const RequestRecommendationConfirmEmptySchema = z.strictObject({
  idempotency_key: recommendationIdempotencyKey,
  units: z.array(z.strictObject({
    unit: RecommendationUnitSchema,
    fingerprint: recommendationFingerprint,
    lifecycle_id: signOffId.nullable(),
  }))
    .min(1, "Pilih minimal 1 unit")
    .max(RECOMMENDATION_MAX_UNITS, "Maksimal 200 unit sekali proses")
    .check(checkRecommendationUniqueUnits)
    .check(checkRecommendationOneMonth),
});
export type RequestRecommendationConfirmEmptyDTO = z.input<typeof RequestRecommendationConfirmEmptySchema>;

export const ResponseRecommendationConfirmEmptySchema = z.object({
  results: z.array(ResponseRecommendationActionResultSchema),
  confirmed_empty_count: count,
  skipped_count: count,
  replayed: z.boolean(),
});
export type ResponseRecommendationConfirmEmptyDTO = z.infer<typeof ResponseRecommendationConfirmEmptySchema>;

// --- Error details ---

// 409 RECOMMENDATION_WRONG_STAGE.
export const RecommendationWrongStageDetailsSchema = z.object({ current_stage: RecommendationApprovalStageSchema });
export type RecommendationWrongStageDetailsDTO = z.infer<typeof RecommendationWrongStageDetailsSchema>;

// 422 RECOMMENDATION_SUPPLIER_MISSING (BR5, AC5).
export const RecommendationSupplierMissingDetailsSchema = z.object({ rows: z.array(RecommendationItemRowSchema) });
export type RecommendationSupplierMissingDetailsDTO = z.infer<typeof RecommendationSupplierMissingDetailsSchema>;

// --- GET unit/purchase-totals (paged; purchase draft-po-management api.md → Purchase totals) ---

export const QueryRecommendationPurchaseTotalsSchema = withListWindow(z.object(unitPageFields)).check(checkRecommendationUnitKey);
export type QueryRecommendationPurchaseTotalsDTO = z.infer<typeof QueryRecommendationPurchaseTotalsSchema>;

// PU3 (transaction-control api.md → Response fields): the `po_state` of a purchase-totals row.
export const RECOMMENDATION_PURCHASE_TOTALS_PO_STATE = ["LINKED", "DRAFT_ADJUST", "RETURNED"] as const;
export type RecommendationPurchaseTotalsPoStateDTO = (typeof RECOMMENDATION_PURCHASE_TOTALS_PO_STATE)[number];

// One row per WO of the unit that is APPROVED or holds an allocation. Quantities are in the item unit.
export const ResponseRecommendationPurchaseTotalsRowSchema = z.object({
  work_order_id: z.number().int().positive(),
  item_id: z.guid(), sku: z.string(), name: z.string(),
  status: z.string(),
  quantity,
  // Σ (allocated − cancelled) over the allocations of the WO.
  allocated_qty: quantity,
  // quantity − allocated, at least 0.
  remaining_qty: quantity,
  unit_name: z.string(),
  // PU3 (BR11, BR14), additive (L034). The state of the WO against the POs: linked, adjusted at the next approve, or returned.
  po_state: z.enum(RECOMMENDATION_PURCHASE_TOTALS_PO_STATE).nullable().optional(),
  linked_po_numbers: z.array(z.string()).optional(),
  returned: z.object({
    reason: z.string(),
    actor_name: z.string(),
    at: zDate,
    po_label: z.string(),
  }).nullable().optional(),
});
export type ResponseRecommendationPurchaseTotalsRowDTO = z.infer<typeof ResponseRecommendationPurchaseTotalsRowSchema>;

export const ResponseRecommendationPurchaseTotalsSchema = zPaginated(ResponseRecommendationPurchaseTotalsRowSchema).extend({
  summary: z.object({ wo_count: count, fully_allocated_count: count, open_count: count }),
});
export type ResponseRecommendationPurchaseTotalsDTO = z.infer<typeof ResponseRecommendationPurchaseTotalsSchema>;

// --- GET unit/purchase-estimate (purchase-estimate api.md → Query, Response) ---

// The four unit fields of GET unit; no page and no take (README C7). Strict: an unknown field is a 400 (AB2).
export const QueryRecommendationPurchaseEstimateSchema = z.strictObject(unitQueryFields).check(checkRecommendationUnitKey);
export type QueryRecommendationPurchaseEstimateDTO = z.infer<typeof QueryRecommendationPurchaseEstimateSchema>;

// Wire numbers carry at most 2 decimals (api.md → Money rules, Wire); the server rounds before it sends.
const wireAmount = z.number().finite().refine((value) => Math.round(value * 100) / 100 === value, "Angka maksimal 2 desimal");
// item_suppliers.unit_price is Decimal(20, 4): the estimate unit price keeps 4 decimals.
const wirePrice = z.number().finite().refine((value) => Math.round(value * 10000) / 10000 === value, "Angka maksimal 4 desimal");
const wireQuantity = wireAmount.nonnegative();

export const RECOMMENDATION_ESTIMATE_ROWS_STATE = ["AVAILABLE", "NOT_APPROVED", "LEGACY_OPEN"] as const;
export const RECOMMENDATION_ESTIMATE_RATE_SOURCE = ["SNAPSHOT", "LIVE"] as const;

// One rate: the snapshot of the WO, or the latest master row (api.md → Money rules).
export const ResponseRecommendationPurchaseEstimateRateSchema = z.object({
  value: z.number().finite().positive(),
  source: z.enum(RECOMMENDATION_ESTIMATE_RATE_SOURCE),
  fetched_at: zDate,
  stale: z.boolean(),
});
export type ResponseRecommendationPurchaseEstimateRateDTO = z.infer<typeof ResponseRecommendationPurchaseEstimateRateSchema>;

// The price group is null as a whole when the item has no preferred supplier ("Belum ada harga", BR4).
export const ResponseRecommendationPurchaseEstimateRowSchema = z.object({
  work_order_id: z.number().int().positive(),
  item_id: z.guid(), sku: z.string(), name: z.string(),
  quantity: wireQuantity,
  unit_name: z.string(),
  allocated_qty: wireQuantity,
  remaining_qty: wireQuantity,
  supplier_name: z.string().nullable(),
  unit_price: wirePrice.nonnegative().nullable(),
  currency: z.string().nullable(),
  min_buy: wireQuantity.nullable(),
  estimate: wireAmount.nonnegative().nullable(),
  rate: ResponseRecommendationPurchaseEstimateRateSchema.nullable(),
  idr_value: wireAmount.nonnegative().nullable(),
});
export type ResponseRecommendationPurchaseEstimateRowDTO = z.infer<typeof ResponseRecommendationPurchaseEstimateRowSchema>;

export const ResponseRecommendationPurchaseEstimateOptionSchema = z.object({
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  kind_group: z.enum(RECOMMENDATION_SIGN_OFF_SCOPE),
});
export type ResponseRecommendationPurchaseEstimateOptionDTO = z.infer<typeof ResponseRecommendationPurchaseEstimateOptionSchema>;

export const ResponseRecommendationPurchaseEstimateTotalsSchema = z.object({
  by_currency: z.array(z.object({ currency: z.string(), amount: wireAmount.nonnegative() })),
  // 0 when no row has a price; null when missing_rate_currencies is not empty.
  idr_total: wireAmount.nonnegative().nullable(),
  missing_rate_currencies: z.array(z.string()),
  rate_sources: z.array(ResponseRecommendationPurchaseEstimateRateSchema.extend({ currency: z.string() })),
  row_count: count,
  priced_count: count,
  unpriced_count: count,
});
export type ResponseRecommendationPurchaseEstimateTotalsDTO = z.infer<typeof ResponseRecommendationPurchaseEstimateTotalsSchema>;

export const ResponseRecommendationPurchaseEstimateSchema = z.object({
  unit: RecommendationUnitRefSchema,
  label: z.string(),
  unit_options: z.array(ResponseRecommendationPurchaseEstimateOptionSchema),
  flow: RecommendationFlowSchema,
  // The approval stage for RECOMMENDATION; null for LEGACY.
  stage: RecommendationApprovalStageSchema.nullable(),
  // Boolean for LEGACY; null otherwise.
  legacy_finished: z.boolean().nullable(),
  rows_state: z.enum(RECOMMENDATION_ESTIMATE_ROWS_STATE),
  maker: RecommendationMakerSchema.nullable(),
  approver: RecommendationApproverSchema.nullable(),
  // True when the content fingerprint differs from the active level-1 row (SIGN_OFF_STALE rule); false without a row.
  maker_stale: z.boolean(),
  // Empty unless rows_state is AVAILABLE.
  rows: z.array(ResponseRecommendationPurchaseEstimateRowSchema),
  totals: ResponseRecommendationPurchaseEstimateTotalsSchema,
});
export type ResponseRecommendationPurchaseEstimateDTO = z.infer<typeof ResponseRecommendationPurchaseEstimateSchema>;
