import { z } from "zod";
import { RECOMMENDATION_SIGN_OFF_SCOPE } from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { RmPlanningGroupSchema } from "../rm/rm-planning.schema.js";

// WO signatures (docs/modules/forecast/wo-signature/api.md). One contract serves the RM,
// Discontinue, and Prodev units and the candidates approvers list. Every schema is new (H06).

// The view status is computed on read. It is not a Prisma enum.
export const SIGN_OFF_STATUS = ["VALID", "STALE", "UNSIGNED"] as const;
export const SignOffStatusSchema = z.enum(SIGN_OFF_STATUS);
export type SignOffStatusDTO = z.infer<typeof SignOffStatusSchema>;

export const SIGN_OFF_ERROR_CODE = {
  SIGN_OFF_EXISTS: "SIGN_OFF_EXISTS",
  SIGN_OFF_STALE: "SIGN_OFF_STALE",
  SIGN_OFF_NO_WORK_ORDER: "SIGN_OFF_NO_WORK_ORDER",
} as const;
export type SignOffErrorCode = (typeof SIGN_OFF_ERROR_CODE)[keyof typeof SIGN_OFF_ERROR_CODE];

// Workflow change (api.md → Workflow change). The stage is computed on read, never stored (BR21).
export const RECOMMENDATION_STAGE = ["DRAFT", "DIAJUKAN", "DIRILIS"] as const;
export const RecommendationStageSchema = z.enum(RECOMMENDATION_STAGE);
export type RecommendationStageDTO = z.infer<typeof RecommendationStageSchema>;

export const RECOMMENDATION_ERROR_CODE = {
  RECOMMENDATION_LOCKED: "RECOMMENDATION_LOCKED",
  RECOMMENDATION_RELEASED: "RECOMMENDATION_RELEASED",
  APPROVER_SIGN_OFF_EXISTS: "APPROVER_SIGN_OFF_EXISTS",
  RECOMMENDATION_HAS_PO: "RECOMMENDATION_HAS_PO",
  RECOMMENDATION_NOT_SUBMITTED: "RECOMMENDATION_NOT_SUBMITTED",
  RECOMMENDATION_NOT_ALL_APPROVED: "RECOMMENDATION_NOT_ALL_APPROVED",
  RECOMMENDATION_NOT_RELEASED: "RECOMMENDATION_NOT_RELEASED",
} as const;
export type RecommendationErrorCode = (typeof RECOMMENDATION_ERROR_CODE)[keyof typeof RECOMMENDATION_ERROR_CODE];

// SHA-256 hex of the unit content (flow.md → Unit content and fingerprint).
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/, "Sidik jari konten tidak valid");

const monthBody = z.number().int().min(1).max(12);
const yearBody = z.number().int().min(2000).max(2100);
const monthQuery = zQueryNumber.pipe(z.number().int().min(1).max(12));
const yearQuery = zQueryNumber.pipe(z.number().int().min(2000).max(2100));

// --- Requests (strict: an unknown field is a 422) ---
// The approver sign ("Diketahui", BR26) and the approver revoke take the same bodies as the maker
// sign and revoke below: the unit, plus the maker fingerprint the approver saw on sign. The
// approver routes reuse these schemas; there is no second copy.

export const RequestRmSignOffSchema = z.strictObject({
  group: RmPlanningGroupSchema,
  month: monthBody,
  year: yearBody,
  fingerprint,
});
export type RequestRmSignOffDTO = z.infer<typeof RequestRmSignOffSchema>;

export const RequestDiscontinueSignOffSchema = z.strictObject({
  month: monthBody,
  year: yearBody,
  fingerprint,
});
export type RequestDiscontinueSignOffDTO = z.infer<typeof RequestDiscontinueSignOffSchema>;

export const RequestProdevSignOffSchema = z.strictObject({
  month: monthBody,
  year: yearBody,
  fingerprint,
});
export type RequestProdevSignOffDTO = z.infer<typeof RequestProdevSignOffSchema>;

// Revoke names the unit only. The client sends no fingerprint (BR7).
export const RequestRmRevokeSchema = z.strictObject({
  group: RmPlanningGroupSchema,
  month: monthBody,
  year: yearBody,
});
export type RequestRmRevokeDTO = z.infer<typeof RequestRmRevokeSchema>;

export const RequestDiscontinueRevokeSchema = z.strictObject({
  month: monthBody,
  year: yearBody,
});
export type RequestDiscontinueRevokeDTO = z.infer<typeof RequestDiscontinueRevokeSchema>;

export const RequestProdevRevokeSchema = z.strictObject({
  month: monthBody,
  year: yearBody,
});
export type RequestProdevRevokeDTO = z.infer<typeof RequestProdevRevokeSchema>;

// --- Queries ---

export const QueryRmSignOffSchema = z.object({
  group: RmPlanningGroupSchema,
  month: monthQuery,
  year: yearQuery,
});
export type QueryRmSignOffDTO = z.infer<typeof QueryRmSignOffSchema>;

export const QueryDiscontinueSignOffSchema = z.object({
  month: monthQuery,
  year: yearQuery,
});
export type QueryDiscontinueSignOffDTO = z.infer<typeof QueryDiscontinueSignOffSchema>;

export const QueryProdevSignOffSchema = z.object({
  month: monthQuery,
  year: yearQuery,
});
export type QueryProdevSignOffDTO = z.infer<typeof QueryProdevSignOffSchema>;

// Candidates approvers list of one category and month (BR15).
export const QueryApproversSchema = z.object({
  month: monthQuery,
  year: yearQuery,
});
export type QueryApproversDTO = z.infer<typeof QueryApproversSchema>;

// --- Responses ---

// One approver of the unit: the latest approval of that account (flow.md → Read).
export const SignOffApproverSchema = z.object({
  email: z.string(),
  name: z.string(),
  signature_url: z.string().nullable(),
  approved_at: zDate,
});
export type SignOffApproverDTO = z.infer<typeof SignOffApproverSchema>;

// The approver sign-off of a unit ("Diketahui", BR26): the active APPROVER row.
export const ApproverSignOffSchema = z.object({
  signer_name: z.string(),
  signature_url: z.string().nullable(),
  signed_at: zDate,
});
export type ApproverSignOffDTO = z.infer<typeof ApproverSignOffSchema>;

// The view always carries the current fingerprint, also when UNSIGNED (BR19).
// Signer fields and the image URL are set only when the status is VALID.
// `stage` is computed from the maker and approver rows (BR21). `all_approved` is true when every Work Order of the unit is APPROVED.
export const ResponseSignOffSchema = z.object({
  status: SignOffStatusSchema,
  fingerprint,
  signer_name: z.string().nullable(),
  signer_email: z.string().nullable(),
  signature_url: z.string().nullable(),
  signed_at: zDate.nullable(),
  approvers: z.array(SignOffApproverSchema),
  stage: RecommendationStageSchema,
  approver_sign_off: ApproverSignOffSchema.nullable(),
  all_approved: z.boolean(),
});
export type ResponseSignOffDTO = z.infer<typeof ResponseSignOffSchema>;

// BR20: the sign-off of the main RM group of the category, as the candidates "Dibuat Oleh" box needs it. It is the maker view
// without the fingerprint, the signer email, the approvers, and the workflow fields: the approvers response carries those itself.
export const ResponseSignOffSummarySchema = ResponseSignOffSchema.omit({
  approvers: true, fingerprint: true, signer_email: true, stage: true, approver_sign_off: true, all_approved: true,
});
export type ResponseSignOffSummaryDTO = z.infer<typeof ResponseSignOffSummarySchema>;

// One unit with Work Orders in the shown category and month (BR24). The union keeps the invariant in the type:
// a DRAFT unit carries label, stage, and wo_count only (strict: the four extra fields are rejected); a DIAJUKAN or
// DIRILIS unit carries all four. The server stays the authority for `can_sign` and `can_revoke`.
const approversUnitBase = {
  kind: z.enum(RECOMMENDATION_SIGN_OFF_SCOPE),
  key: z.string(),
  label: z.string(),
  wo_count: z.number().int().nonnegative(),
};
// `key` is the natural key per kind (api.md): the group code for RM_GROUP, the Projection id for PRODEV, "DISCONTINUE" for DISCONTINUE.
export const ResponseApproversUnitSchema = z.discriminatedUnion("stage", [
  z.strictObject({ ...approversUnitBase, stage: z.literal("DRAFT") }),
  z.object({
    ...approversUnitBase,
    stage: z.enum(["DIAJUKAN", "DIRILIS"]),
    approved_count: z.number().int().nonnegative(),
    all_approved: z.boolean(),
    can_sign: z.boolean(),
    can_revoke: z.boolean(),
  }),
]).superRefine((unit, context) => {
  const valid = unit.kind === "RM_GROUP" ? RmPlanningGroupSchema.safeParse(unit.key).success
    : unit.kind === "PRODEV" ? unit.key.length > 0
    : unit.key === "DISCONTINUE";
  if (!valid) context.addIssue({ code: "custom", path: ["key"], message: `Invalid key for kind ${unit.kind}` });
});
export type ResponseApproversUnitDTO = z.infer<typeof ResponseApproversUnitSchema>;

export const ResponseApproversSchema = z.object({
  approvers: z.array(SignOffApproverSchema),
  sign_off: ResponseSignOffSummarySchema,
  approver_sign_off: ApproverSignOffSchema.nullable(),
  units: z.array(ResponseApproversUnitSchema),
});
export type ResponseApproversDTO = z.infer<typeof ResponseApproversSchema>;
