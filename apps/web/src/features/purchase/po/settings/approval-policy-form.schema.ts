import { z } from "zod";
import {
    RequestPurchaseApprovalPolicySchema,
    type PurchaseApprovalPolicyRevisionDTO,
    type RequestPurchaseApprovalPolicyDTO,
} from "@erp/shared/purchase/po/settings.schema";

/** Form-only `mode` field over the wire `reason`; `toApprovalPolicyRequest` converts it to the boolean the API takes. */
export const ApprovalPolicyFormSchema = RequestPurchaseApprovalPolicySchema.pick({ reason: true }).extend({
    mode: z.enum(["ENABLED", "DISABLED"]),
});
export type ApprovalPolicyFormValues = z.infer<typeof ApprovalPolicyFormSchema>;

export const APPROVAL_MODE_OPTIONS = [
    { value: "ENABLED", label: "Aktif" },
    { value: "DISABLED", label: "Nonaktif" },
] as const;

export const approvalModeLabel = (enabled: boolean): string => (enabled ? "Aktif" : "Nonaktif");

export const approvalModeValue = (enabled: boolean): ApprovalPolicyFormValues["mode"] => (enabled ? "ENABLED" : "DISABLED");

export function toApprovalPolicyRequest(
    values: ApprovalPolicyFormValues,
    revision: PurchaseApprovalPolicyRevisionDTO,
): RequestPurchaseApprovalPolicyDTO {
    return { po_approval_enabled: values.mode === "ENABLED", expected_revision: revision, reason: values.reason };
}
