import type { Prisma } from "@prisma/client";
import { ResponsePurchaseOrderBulkSubmitSchema, type RequestPurchaseOrderBulkSubmitDTO, type ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type { RequestUser } from "../../../../../types/index.js";

// The bulk request claim of the bulk "Ajukan Persetujuan" (plan N12, flow.md → Bulk submit, data.md → Models).
// The row is inserted first, with `response` null, in its own short statement. The first complete run writes the
// response once, with a conditional update. A row with `response` null means a run is in progress or stopped.

/** The bulk response without `replayed`: the value that the row stores (data.md). */
export type StoredBulkResponse = Omit<ResponsePurchaseOrderBulkSubmitDTO, "replayed">;
const StoredBulkResponseSchema = ResponsePurchaseOrderBulkSubmitSchema.omit({ replayed: true });

/** S11, T08: the scope holds the actor, so another actor with the same key runs as a new request (AB11). */
export const bulkRequestScope = (actor: RequestUser): string => `po-bulk-submit:${actor.id}`;

/** SHA-256 of the canonical JSON of the items sorted by slug and the policy revision (api.md → Bulk submit). */
export const bulkRequestHash = (body: Pick<RequestPurchaseOrderBulkSubmitDTO, "items" | "expected_policy_revision">): string =>
    hashRequest({
        items: body.items
            .map((item) => ({ slug: item.slug, expected_version: item.expected_version }))
            .sort((left, right) => (left.slug < right.slug ? -1 : left.slug > right.slug ? 1 : 0)),
        expected_policy_revision: body.expected_policy_revision,
    });

export type BulkRequestRow = { id: string; request_hash: string; response: StoredBulkResponse | null };

const readRow = async (db: Prisma.TransactionClient, scope: string, key: string): Promise<BulkRequestRow | null> => {
    const row = await db.purchaseOrderBulkRequest.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: scope, idempotency_key: key } },
        select: { id: true, request_hash: true, response: true },
    });
    return row === null ? null : { id: row.id, request_hash: row.request_hash, response: row.response === null ? null : StoredBulkResponseSchema.parse(row.response) };
};

/**
 * Claims the key before any draft effect. A new claim returns `claimed: true`. When the key is taken (P2002), the stored
 * row is read and its hash is compared first: another body is 409 `IDEMPOTENCY_CONFLICT` with no draft change.
 */
export async function claimBulkRequest(db: Prisma.TransactionClient, scope: string, key: string, hash: string): Promise<{ claimed: boolean; row: BulkRequestRow }> {
    try {
        const created = await db.purchaseOrderBulkRequest.create({ data: { idempotency_scope: scope, idempotency_key: key, request_hash: hash }, select: { id: true } });
        return { claimed: true, row: { id: created.id, request_hash: hash, response: null } };
    } catch (error) {
        if (!isPrismaUniqueError(error)) throw error;
        const stored = await readRow(db, scope, key);
        if (stored === null) throw error;
        assertSameRequest(stored.request_hash, hash, "IDEMPOTENCY_CONFLICT");
        return { claimed: false, row: stored };
    }
}

/**
 * The conditional write of the result: `response` changes only from null to a value. Returns the stored response when
 * this run wrote it (`wrote: true`), else the response of the run that wrote first.
 */
export async function storeBulkResponse(db: Prisma.TransactionClient, row: BulkRequestRow, response: StoredBulkResponse): Promise<{ wrote: boolean; response: StoredBulkResponse }> {
    const updated = await db.$executeRaw`
        UPDATE "purchase_order_bulk_requests" SET "response" = ${JSON.stringify(response)}::jsonb
        WHERE "id" = ${row.id} AND "response" IS NULL`;
    if (updated === 1) return { wrote: true, response };
    const stored = await db.purchaseOrderBulkRequest.findUniqueOrThrow({ where: { id: row.id }, select: { response: true } });
    return { wrote: false, response: StoredBulkResponseSchema.parse(stored.response) };
}
