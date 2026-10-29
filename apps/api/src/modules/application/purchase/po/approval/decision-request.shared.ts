import type { Prisma } from "@prisma/client";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import type { RequestUser } from "../../../../../types/index.js";

export type DecisionAction = "submit" | "approve";
export type DecisionRequestKey = { scope: string; key: string; hash: string };
export type DecisionResult = { data: ResponsePurchaseOrderDTO; replayed: boolean };

/**
 * BR13: the scope is the PO, the action, and the actor (T08), at most 84 characters with UUID ids.
 * Null without a key: the key stays optional in the contract until T18 (plan N7).
 */
export const decisionRequestKey = (
    poId: string,
    action: DecisionAction,
    actor: RequestUser,
    body: { expected_version: number; idempotency_key?: string | undefined },
): DecisionRequestKey | null =>
    body.idempotency_key === undefined
        ? null
        : { scope: `po:${poId}:${action}:${actor.id}`, key: body.idempotency_key, hash: hashRequest({ expected_version: body.expected_version }) };

/**
 * Call after the PO row lock and the category permission check. Returns the stored first response,
 * also after later PO changes; the same key with another payload is 409 IDEMPOTENCY_CONFLICT.
 */
export async function findDecisionReplay(tx: Prisma.TransactionClient, key: DecisionRequestKey | null): Promise<ResponsePurchaseOrderDTO | null> {
    if (key === null) return null;
    const row = await tx.purchaseOrderDecisionRequest.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: key.scope, idempotency_key: key.key } },
        select: { request_hash: true, response: true },
    });
    if (!row) return null;
    assertSameRequest(row.request_hash, key.hash, "IDEMPOTENCY_CONFLICT");
    return ResponsePurchaseOrderSchema.parse(row.response);
}

/** Stores the key and the first response in the transaction of the status change (data.md). */
export async function storeDecisionRequest(
    tx: Prisma.TransactionClient,
    key: DecisionRequestKey | null,
    poId: string,
    response: ResponsePurchaseOrderDTO,
): Promise<void> {
    if (key === null) return;
    await tx.purchaseOrderDecisionRequest.create({
        data: {
            idempotency_scope: key.scope, idempotency_key: key.key, request_hash: key.hash, po_id: poId,
            response: JSON.parse(JSON.stringify(response)) as Prisma.InputJsonValue,
        },
    });
}
