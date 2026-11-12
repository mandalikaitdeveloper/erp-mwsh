import { Prisma } from "@prisma/client";
import { assertSameRequest } from "../../../../lib/idempotency.js";

// Idempotency keys of every PO draft create (Add To PO and the manual create) share
// purchase_candidate_draft_requests; the scope tells them apart (po-draft-idempotency data.md).
export type DraftRequestKey = { scope: string; key: string; hash: string };

const DRAFT_KEY_LOCK_NAMESPACE = "purchase:po:candidate-draft-key";

/** Transaction-scoped advisory lock on one request key. Take it before the replay lookup, so a parallel request waits and then replays. */
export const lockDraftRequestKey = async (lockTx: Prisma.TransactionClient, key: Pick<DraftRequestKey, "scope" | "key">): Promise<void> => {
    await lockTx.$queryRaw<Array<{ lock_acquired: string }>>(Prisma.sql`
        SELECT pg_advisory_xact_lock(
            hashtext(${DRAFT_KEY_LOCK_NAMESPACE}),
            hashtext(${`${key.scope}:${key.key}`})
        )::text AS lock_acquired
    `);
};

/** The PO of an earlier request with this key, or null; another payload under the same key is 409. */
export const findDraftRequest = async (
    db: Prisma.TransactionClient,
    key: DraftRequestKey,
): Promise<{ slug: string; supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" } } | null> => {
    const row = await db.purchaseCandidateDraftRequest.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: key.scope, idempotency_key: key.key } },
        select: { request_hash: true, po: { select: { slug: true, supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    if (!row) return null;
    assertSameRequest(row.request_hash, key.hash, "IDEMPOTENCY_CONFLICT");
    return row.po;
};

/** Stores the key in the draft write transaction, so it commits with the PO or not at all. */
export const storeDraftRequest = async (tx: Prisma.TransactionClient, key: DraftRequestKey, poId: string): Promise<void> => {
    await tx.purchaseCandidateDraftRequest.create({ data: { idempotency_scope: key.scope, idempotency_key: key.key, request_hash: key.hash, po_id: poId } });
};
