import type { RequestItemStockRejectDTO, RequestItemStockRejectReverseDTO, ResponseItemStockRejectDocumentDTO } from "./reject.schema.js";
import { readRejectDocument, type RejectReadClient } from "./reject-read.shared.js";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Write helpers of the FG reject (api.md → Behavior rules; flow.md → Reject and reverse (S7b); S11). The module client is
// passed in, so the service stays the only file that imports config/prisma.

export type RejectActor = { id: string; email: string };

// Idempotency scope per actor (api.md → Behavior rules): the same key from another actor is a new request.
export const rejectCreateScope = (actorId: string): string => `ITEM_STOCK_REJECT:${actorId}`;

// The payload that a key stands for (api.md → Behavior rules, the JSON tuple form of L267). `notes` is null when absent.
export const rejectCreateRequestHash = (body: RequestItemStockRejectDTO): string =>
    hashRequest(["item-stock-reject", body.item_id, body.location_slug, body.occurred_on, body.qty, body.reason, body.notes || null]);

// Idempotency scope of a reverse per actor (api.md → Behavior rules). The reversal document holds the key.
export const rejectReverseScope = (actorId: string): string => `ITEM_STOCK_REVERSE:${actorId}`;

// The payload that a reverse key stands for (api.md → Behavior rules, the JSON tuple form of L267).
export const rejectReverseRequestHash = (slug: string, body: RequestItemStockRejectReverseDTO): string =>
    hashRequest(["item-stock-reverse", slug, body.expected_version, body.reason]);

export const staleVersionError = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");

// The state checks of a reverse, in order (flow.md → Reject and reverse (S7b), reverse checks 3 and 5): the document is a
// RECLASSIFY, the version equals `expected_version`, and the document is not reversed yet (D12).
export function assertReversible(
    document: { operation: string; version: number; status: string; reversed_by: { id: string } | null },
    expectedVersion: number,
): void {
    if (document.operation !== "RECLASSIFY") {
        throw new BadRequestError("Dokumen pembalik tidak dapat dibalik lagi", "STOCK_DOCUMENT_STATE_INVALID");
    }
    if (document.version !== expectedVersion) throw staleVersionError();
    if (document.status === "REVERSED" || document.reversed_by) {
        throw new ConflictError("Dokumen reject sudah dibalik", "STOCK_DOCUMENT_REVERSED");
    }
}

// Returns the first document of an identical retry. A different payload on the same key is a conflict (BR9).
export async function findRejectReplay(
    client: RejectReadClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockRejectDocumentDTO | null> {
    const row = await client.itemStockConditionDocument.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, request_hash: true },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return readRejectDocument(client, row.id);
}
