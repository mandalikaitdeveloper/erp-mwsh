import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { ServiceUnavailableError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    PURCHASE_APPROVAL_POLICY_ID,
    assertPolicyRevision,
    readEffectiveApprovalPolicy,
    takeExclusivePolicyLock,
} from "../../internal/purchase-approval-policy.shared.js";
import type {
    RequestPurchaseApprovalPolicyDTO,
    ResponsePurchaseApprovalPolicyDTO,
    ResponsePurchaseSettingsDTO,
} from "./settings.schema.js";

export const PURCHASE_APPROVAL_POLICY_WRITES_DISABLED_CODE = "PURCHASE_APPROVAL_POLICY_WRITES_DISABLED";

/** The effective mode and its revision (BR18). A persisted change wins over the deployment flag. */
export const getApprovalPolicy = async (): Promise<ResponsePurchaseApprovalPolicyDTO> => readEffectiveApprovalPolicy(prisma);

/** The legacy GET /po/settings body. It keeps its strict shape and now follows the effective mode. */
export async function getPurchaseSettings(): Promise<ResponsePurchaseSettingsDTO> {
    const { po_approval_enabled } = await getApprovalPolicy();
    return { po_approval_enabled };
}

export type ApprovalPolicyUpdate = { data: ResponsePurchaseApprovalPolicyDTO; changed: boolean };

/**
 * BR16, BR17, BR22: set the mode under the exclusive policy lock. The override and its history row
 * commit together. A save with the current mode changes nothing. Pending POs are never touched.
 */
export async function updateApprovalPolicy(body: RequestPurchaseApprovalPolicyDTO, actor: RequestUser): Promise<ApprovalPolicyUpdate> {
    if (!env.PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED) {
        throw new ServiceUnavailableError("Perubahan kebijakan persetujuan PO belum diaktifkan", PURCHASE_APPROVAL_POLICY_WRITES_DISABLED_CODE);
    }
    return prisma.$transaction(async (tx) => {
        await takeExclusivePolicyLock(tx);
        const current = await readEffectiveApprovalPolicy(tx);
        assertPolicyRevision(current, body.expected_revision);
        if (current.po_approval_enabled === body.po_approval_enabled) return { data: current, changed: false };

        const revision = current.revision.startsWith("persisted:") ? Number(current.revision.slice("persisted:".length)) + 1 : 1;
        if (revision === 1) {
            await tx.purchaseOrderApprovalPolicy.create({ data: { id: PURCHASE_APPROVAL_POLICY_ID, po_approval_enabled: body.po_approval_enabled, revision } });
        } else {
            await tx.purchaseOrderApprovalPolicy.update({
                where: { id: PURCHASE_APPROVAL_POLICY_ID },
                data: { po_approval_enabled: body.po_approval_enabled, revision },
            });
        }
        await tx.purchaseOrderApprovalPolicyChange.create({
            data: {
                policy_id: PURCHASE_APPROVAL_POLICY_ID, revision,
                before_enabled: current.po_approval_enabled, after_enabled: body.po_approval_enabled,
                actor_id: actor.id, actor_email: actor.email, reason: body.reason.trim(),
            },
        });
        return { data: { po_approval_enabled: body.po_approval_enabled, revision: `persisted:${revision}` }, changed: true };
    });
}
