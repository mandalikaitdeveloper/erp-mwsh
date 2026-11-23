import { z } from "zod";

// Legacy GET /po/settings response (BR9).
export const ResponsePurchaseSettingsSchema = z.object({
  po_approval_enabled: z.boolean(),
}).strict();
export type ResponsePurchaseSettingsDTO = z.infer<typeof ResponsePurchaseSettingsSchema>;

// Clients echo the revision verbatim. Inherited revisions identify the deployment mode.
export const PurchaseApprovalPolicyRevisionSchema = z.string()
  .regex(/^(?:inherited:(?:enabled|disabled)|persisted:[1-9][0-9]{0,9})$/);
export type PurchaseApprovalPolicyRevisionDTO = z.infer<typeof PurchaseApprovalPolicyRevisionSchema>;

export const RequestPurchaseApprovalPolicySchema = ResponsePurchaseSettingsSchema.extend({
  expected_revision: PurchaseApprovalPolicyRevisionSchema,
  reason: z.string().trim().min(1, "Catatan perubahan wajib diisi").max(500),
});
export type RequestPurchaseApprovalPolicyDTO = z.input<typeof RequestPurchaseApprovalPolicySchema>;

export const ResponsePurchaseApprovalPolicySchema = ResponsePurchaseSettingsSchema.extend({
  revision: PurchaseApprovalPolicyRevisionSchema,
}).refine(
  ({ po_approval_enabled, revision }) => !revision.startsWith("inherited:")
    || revision === (po_approval_enabled ? "inherited:enabled" : "inherited:disabled"),
  { path: ["revision"], message: "Revisi kebijakan tidak sesuai dengan mode persetujuan" },
);
export type ResponsePurchaseApprovalPolicyDTO = z.infer<typeof ResponsePurchaseApprovalPolicySchema>;

export const PURCHASE_APPROVAL_POLICY_CONFLICT_CODE = "STALE_PURCHASE_APPROVAL_POLICY_REVISION";

export const ResponsePurchaseApprovalPolicyConflictSchema = z.object({
  success: z.literal(false),
  error: z.literal("ConflictError"),
  message: z.string(),
  code: z.literal(PURCHASE_APPROVAL_POLICY_CONFLICT_CODE),
  requestId: z.string().optional(),
});
export type ResponsePurchaseApprovalPolicyConflictDTO = z.infer<typeof ResponsePurchaseApprovalPolicyConflictSchema>;
