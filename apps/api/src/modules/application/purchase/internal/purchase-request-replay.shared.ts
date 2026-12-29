import type { Prisma } from "@prisma/client";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { correctionAnchorKey, type RequestPurchaseOrderCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { assertSameRequest, hashRequest } from "../../../../lib/idempotency.js";
import type { RequestUser } from "../../../../types/index.js";

// po-number-format (flow.md → Jobs and cross-module calls): the replay of the PO commands. Approve, submit,
// and request correction moved here from the approval feature, so the amend uses it without importing the
// approval feature (A02). One table holds every command; the scope names the command.
export type DecisionAction = "submit" | "approve" | "request_correction" | "amend";
export type DecisionRequestKey = { scope: string; key: string; hash: string };
export type DecisionResult = { data: ResponsePurchaseOrderDTO; replayed: boolean };

/**
 * BR13: the scope is the PO, the action, and the actor (T08), at most 84 characters with UUID ids.
 * Null without a key: the key stays optional in the contract until T18 (plan N7).
 * The policy revision joins the hash only when sent, so a legacy request keeps its stored hash.
 * The document hash joins the hash only when a signed document file is sent (PU3 api.md → Approve with document),
 * so another file under the same key is a conflict, and a request without a file keeps its stored hash.
 */
export const decisionRequestKey = (
    poId: string,
    action: DecisionAction,
    actor: RequestUser,
    body: { expected_version: number; idempotency_key?: string | undefined; expected_policy_revision?: string | undefined; document_sha256?: string | undefined },
): DecisionRequestKey | null =>
    body.idempotency_key === undefined
        ? null
        : { scope: `po:${poId}:${action}:${actor.id}`, key: body.idempotency_key, hash: hashRequest({
            expected_version: body.expected_version,
            ...(body.expected_policy_revision === undefined ? {} : { expected_policy_revision: body.expected_policy_revision }),
            ...(body.document_sha256 === undefined ? {} : { document_sha256: body.document_sha256 }),
        }) };

/**
 * S11: the request correction key. The hash covers the version, the reason, and the corrections in a
 * stable order (anchor order, fixed field order, a missing note as null), so a reordered list is the same request.
 */
export const correctionRequestKey = (poId: string, actor: RequestUser, body: RequestPurchaseOrderCorrectionDTO): DecisionRequestKey => ({
    scope: `po:${poId}:request_correction:${actor.id}`,
    key: body.idempotency_key,
    hash: hashRequest({
        expected_version: body.expected_version,
        reason: body.reason,
        corrections: [...(body.corrections ?? [])]
            .map((correction) => ({
                anchor: correctionAnchorKey(correction),
                scope: correction.scope,
                field: correction.field,
                suggested_value: correction.suggested_value,
                reason: correction.reason ?? null,
            }))
            .sort((a, b) => (a.anchor < b.anchor ? -1 : a.anchor > b.anchor ? 1 : 0)),
    }),
});

/** A value with the keys of every object in sorted order, so the hash does not depend on the key order of a body. */
const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value instanceof Date) return value.toISOString();
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value)
        .filter(([, field]) => field !== undefined)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, field]) => [key, canonical(field)]));
};

/**
 * BR17 (api.md → Request): the change action key. The scope is the PO, the action `amend`, and the actor
 * (82 characters with UUID ids, data.md). The hash covers every other field of the body. The contract requires
 * the key since po-number-format T16, so every amend has a replay key.
 */
export const amendRequestKey = (poId: string, actor: RequestUser, body: RequestPurchaseOrderAmendDTO): DecisionRequestKey => {
    const { idempotency_key: key, ...request } = body;
    return { scope: `po:${poId}:amend:${actor.id}`, key, hash: hashRequest(canonical(request)) };
};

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
