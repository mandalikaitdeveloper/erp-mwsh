import { z } from "zod";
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

// SHA-256 hex of the unit content (flow.md → Unit content and fingerprint).
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/, "Sidik jari konten tidak valid");

const monthBody = z.number().int().min(1).max(12);
const yearBody = z.number().int().min(2000).max(2100);
const monthQuery = zQueryNumber.pipe(z.number().int().min(1).max(12));
const yearQuery = zQueryNumber.pipe(z.number().int().min(2000).max(2100));

// --- Requests (strict: an unknown field is a 422) ---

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

// The view always carries the current fingerprint, also when UNSIGNED (BR19).
// Signer fields and the image URL are set only when the status is VALID.
export const ResponseSignOffSchema = z.object({
  status: SignOffStatusSchema,
  fingerprint,
  signer_name: z.string().nullable(),
  signer_email: z.string().nullable(),
  signature_url: z.string().nullable(),
  signed_at: zDate.nullable(),
  approvers: z.array(SignOffApproverSchema),
});
export type ResponseSignOffDTO = z.infer<typeof ResponseSignOffSchema>;

// BR20: the sign-off of the main RM group of the category, as the candidates "Dibuat Oleh" box needs it. It is the view
// without the fingerprint, the signer email, and the approvers: the list carries its own approvers.
export const ResponseSignOffSummarySchema = ResponseSignOffSchema.omit({ approvers: true, fingerprint: true, signer_email: true });
export type ResponseSignOffSummaryDTO = z.infer<typeof ResponseSignOffSummarySchema>;

export const ResponseApproversSchema = z.object({
  approvers: z.array(SignOffApproverSchema),
  sign_off: ResponseSignOffSummarySchema,
});
export type ResponseApproversDTO = z.infer<typeof ResponseApproversSchema>;
