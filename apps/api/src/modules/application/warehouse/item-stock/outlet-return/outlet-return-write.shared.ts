import type {
    RequestItemStockOutletReturnDTO,
    RequestItemStockOutletReturnReverseDTO,
    ResponseItemStockOutletReturnDocumentDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { readOutletReturnDocument, type OutletReturnReadClient } from "./outlet-return-read.shared.js";

// Write helpers of the outlet return receipts (api.md → S7e delta, Behavior rules; flow.md → Outlet return receipt, Reversal; S11).
// The module client is passed in, so the service stays the only file that imports config/prisma (arch D1).

export type OutletReturnActor = { id: string; email: string };

// Idempotency scope of a receipt per actor (api.md → Behavior rules): the same key from another actor is a new request.
export const outletReturnCreateScope = (actorId: string): string => `ITEM_STOCK_OUTLET_RETURN:${actorId}`;

// The payload that a receipt key stands for (the JSON tuple form of L267). `notes` is null when absent.
export const outletReturnCreateRequestHash = (body: RequestItemStockOutletReturnDTO): string =>
    hashRequest([
        "item-stock-outlet-return",
        body.location_slug,
        body.outlet_slug,
        body.occurred_on,
        body.reason,
        body.notes || null,
        body.lines.map((line) => [line.item_id, line.qty]),
    ]);

// The payload that a reverse key stands for. The reverse key is kept on the receipt itself (the receipt has no reversal document).
export const outletReturnReverseRequestHash = (slug: string, body: RequestItemStockOutletReturnReverseDTO): string =>
    hashRequest(["item-stock-outlet-return-reverse", slug, body.expected_version, body.reason]);

export const staleVersionError = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");

// The state checks of a reversal, in order (flow.md → Reversal, step 1): the version equals `expected_version`, then the
// receipt is not reversed yet.
export function assertReceiptReversible(document: { version: number; status: string }, expectedVersion: number): void {
    if (document.version !== expectedVersion) throw staleVersionError();
    if (document.status === "REVERSED") {
        throw new ConflictError("Dokumen retur outlet sudah dibalik", "STOCK_DOCUMENT_REVERSED");
    }
}

// Returns the first receipt of an identical retry. A different payload on the same key is a conflict (BR9).
export async function findOutletReturnReplay(
    client: OutletReturnReadClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockOutletReturnDocumentDTO | null> {
    const row = await client.itemStockOutletReturn.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, request_hash: true },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return readOutletReturnDocument(client, row.id);
}

// Returns the reversal of an identical retry of one receipt. The key matches only a reverse of this receipt (its own column).
export async function findOutletReturnReversalReplay(
    client: OutletReturnReadClient,
    slug: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockOutletReturnDocumentDTO | null> {
    const row = await client.itemStockOutletReturn.findFirst({
        where: { slug, reversal_idempotency_key: key },
        select: { id: true, reversal_request_hash: true },
    });
    if (!row) return null;
    if (row.reversal_request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return readOutletReturnDocument(client, row.id);
}
