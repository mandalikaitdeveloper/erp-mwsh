import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PURCHASE_APPROVAL_POLICY_CONFLICT_CODE } from "@erp/shared/purchase/po/settings.schema";

/** True for the 409 that says the policy revision the client sent is no longer the current one (BR18, BR19). */
export function isApprovalPolicyConflict(error: unknown): error is ApiClientError {
    return error instanceof ApiClientError
        && error.status === 409
        && apiErrorCode(error) === PURCHASE_APPROVAL_POLICY_CONFLICT_CODE;
}
