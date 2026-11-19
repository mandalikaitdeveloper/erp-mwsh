import type { Prisma } from "@prisma/client";
import { env } from "../../../../config/env.js";
import { ConflictError } from "../../../../lib/errors.js";
import {
    PURCHASE_APPROVAL_POLICY_CONFLICT_CODE,
    type PurchaseApprovalPolicyRevisionDTO,
    type ResponsePurchaseApprovalPolicyDTO,
} from "@erp/shared/purchase/po/settings.schema";

// One deployment-wide policy row (data.md). Its transaction lock serializes policy writes with new submissions.
export const PURCHASE_APPROVAL_POLICY_ID = 1;
export const PURCHASE_APPROVAL_POLICY_LOCK = 7_302_001;

/** Policy writes: wait for every shared holder, then block them until commit. Take it before the PO row lock. */
export async function takeExclusivePolicyLock(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PURCHASE_APPROVAL_POLICY_LOCK}::bigint)`;
}

/** New submissions: run together, wait for a policy write in flight. Take it before the PO row lock. */
export async function takeSharedPolicyLock(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${PURCHASE_APPROVAL_POLICY_LOCK}::bigint)`;
}

/**
 * The effective mode and its revision. The persisted row wins; before the first change the
 * deployment flag is inherited. Call after the policy lock, in the same transaction.
 */
export async function readEffectiveApprovalPolicy(tx: Prisma.TransactionClient): Promise<ResponsePurchaseApprovalPolicyDTO> {
    const row = await tx.purchaseOrderApprovalPolicy.findUnique({ where: { id: PURCHASE_APPROVAL_POLICY_ID } });
    if (row) return { po_approval_enabled: row.po_approval_enabled, revision: `persisted:${row.revision}` };
    const enabled = env.PURCHASE_PO_APPROVAL_ENABLED;
    return { po_approval_enabled: enabled, revision: enabled ? "inherited:enabled" : "inherited:disabled" };
}

export const staleApprovalPolicy = (message: string): ConflictError =>
    new ConflictError(message, PURCHASE_APPROVAL_POLICY_CONFLICT_CODE);

/**
 * A supplied revision must equal the effective one. A missing revision passes only while the mode
 * is still inherited; after the first runtime change a new submit must name its revision (N2).
 */
export function assertPolicyRevision(
    policy: ResponsePurchaseApprovalPolicyDTO,
    observed: PurchaseApprovalPolicyRevisionDTO | undefined,
): void {
    if (observed === undefined) {
        if (policy.revision.startsWith("persisted:")) throw staleApprovalPolicy("Revisi kebijakan persetujuan wajib dikirim. Muat ulang halaman.");
        return;
    }
    if (observed !== policy.revision) throw staleApprovalPolicy("Kebijakan persetujuan PO telah berubah. Muat ulang halaman.");
}
