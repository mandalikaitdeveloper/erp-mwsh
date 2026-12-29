import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import prisma from "../../config/prisma.js";
import { AppError } from "../../lib/errors.js";
import { lockOrderedPurchaseOrders } from "../../modules/application/purchase/internal/purchase-order-revision.shared.js";
import { applyCancelRemainder, resolveDetail } from "../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../types/index.js";

/** A system actor for a test that has no actor of its own. */
export const CANCEL_TEST_ACTOR: RequestUser = { id: "cancel-remainder-test", role: "superadmin", perms: [], email: "cancel-remainder@test.local", is_system: true };

type CancelRemainderBody =Parameters<typeof applyCancelRemainder>[1]["body"];

/**
 * Applies the cancel core of the approve (BR23) without a request: the lock steps of N6 with the version check, then
 * `applyCancelRemainder`, in one transaction. A test that needs a cancelled state, or that checks the room rules of the cancel,
 * calls this instead of the cancel endpoint, which now stores a pending request. It returns the PO detail after the commit.
 */
export const cancelRemainderForTest = async (
    slug: string,
    body: CancelRemainderBody,
    actor: RequestUser,
    actorEmail: string = actor.email,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const locked = await lockOrderedPurchaseOrders(tx, { actor, action: "order", purchaseOrders: [{ slug, expectedVersion: body.expected_version }] });
        await applyCancelRemainder(tx, { po: locked.purchaseOrders[0]!, body, actorEmail });
    });
    return resolveDetail(slug, actor, false);
};

/**
 * The same core as a `Response`, for the lock race tests that read a status and an error body: 200 with the detail, or the
 * status, code, message, and details of the error that the core threw (the shape of `error.handler.ts`).
 */
export const cancelRemainderResponseForTest = async (slug: string, body: CancelRemainderBody, actor: RequestUser = CANCEL_TEST_ACTOR): Promise<Response> => {
    try {
        return Response.json({ data: await cancelRemainderForTest(slug, body, actor) }, { status: 200 });
    } catch (error) {
        if (!(error instanceof AppError)) throw error;
        const details = "details" in error ? error.details : undefined;
        return Response.json({ code: error.code, message: error.message, ...(details === undefined ? {} : { details }) }, { status: error.statusCode });
    }
};
