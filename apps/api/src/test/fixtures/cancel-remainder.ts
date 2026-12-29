import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import prisma from "../../config/prisma.js";
import { lockOrderedPurchaseOrders } from "../../modules/application/purchase/internal/purchase-order-revision.shared.js";
import { applyCancelRemainder, resolveDetail } from "../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../types/index.js";

type CancelRemainderBody = Parameters<typeof applyCancelRemainder>[1]["body"];

/**
 * Applies the cancel core of the approve (BR23) without a request: the lock steps of N6 with the version check, then
 * `applyCancelRemainder`, in one transaction. A test that needs a cancelled state, or that checks the room rules of the cancel,
 * calls this instead of the cancel endpoint, which now stores a pending request. It returns the PO detail after the commit.
 */
export const cancelRemainderForTest = async (slug: string, body: CancelRemainderBody, actor: RequestUser): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const locked = await lockOrderedPurchaseOrders(tx, { actor, action: "order", purchaseOrders: [{ slug, expectedVersion: body.expected_version }] });
        await applyCancelRemainder(tx, { po: locked.purchaseOrders[0]!, body, actorEmail: actor.email });
    });
    return resolveDetail(slug, actor, false);
};
