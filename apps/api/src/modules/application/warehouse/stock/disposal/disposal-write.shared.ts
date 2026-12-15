import type { ItemType } from "@prisma/client";
import type {
    RequestItemStockDisposalDTO,
    ResponseItemStockDisposalDocumentDTO,
} from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { readDisposalDocument, roundQty, type DisposalReadClient } from "./disposal-read.shared.js";

// Write helpers of the disposal (api.md → S7e delta, Request rules; flow.md → S7e, Disposal lifecycle; S11). The module client is
// passed in, so the service stays the only file that imports config/prisma (arch D1).

export type DisposalActor = { id: string; email: string };

// Idempotency scope of a disposal create per actor and item type (api.md → Behavior rules): the same key from another actor, or on
// the other item type, is a new request. The FG scope keeps its stored form, so a retry of an old FG document still replays (S4-2c).
export const disposalCreateScope = (actorId: string, itemType: ItemType = "FG"): string =>
    itemType === "FG" ? `ITEM_STOCK_DISPOSAL:${actorId}` : `ITEM_STOCK_DISPOSAL:${itemType}:${actorId}`;

// The payload that a create key stands for. `notes` is null when absent. Edit, cancel, and approve carry no key (their version does).
// The label names the item type; the FG label keeps its stored form, so an old FG retry still matches.
export const disposalCreateRequestHash = (body: RequestItemStockDisposalDTO, itemType: ItemType = "FG"): string =>
    hashRequest([
        itemType === "FG" ? "item-stock-disposal" : `item-stock-disposal-${itemType.toLowerCase()}`,
        body.location_slug,
        body.occurred_on,
        body.reason,
        body.notes || null,
        body.lines.map((line) => [line.item_id, line.qty]),
    ]);

export const staleVersionError = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");

// The state checks of an edit, a cancel, and an approval, in order (flow.md → Disposal lifecycle): the version equals
// `expected_version`, then the disposal still waits for its approval.
export function assertDisposalWaiting(document: { version: number; status: string }, expectedVersion: number): void {
    if (document.version !== expectedVersion) throw staleVersionError();
    if (document.status !== "WAITING_APPROVAL") throw disposalStatusError();
}

export const disposalStatusError = () => new ConflictError("Pemusnahan sudah disetujui atau dibatalkan", "DISPOSAL_STATUS");

// Returns the first disposal of an identical create retry. A different payload on the same key is a conflict (BR9).
export async function findDisposalReplay(
    client: DisposalReadClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockDisposalDocumentDTO | null> {
    const row = await client.itemStockDisposal.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, request_hash: true },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return readDisposalDocument(client, row.id);
}

// The reservation change of an edit per item: the new quantity minus the reserved quantity of the old line (BR72). Zero changes
// are dropped, so an unchanged line writes no reservation.
export function reservationDeltas(
    before: Array<{ item_id: string; reserved_qty: unknown }>,
    after: Array<{ item_id: string; qty: number }>,
): Array<{ item_id: string; delta: number }> {
    const reservedBefore = new Map(before.map((line) => [line.item_id, Number(line.reserved_qty)]));
    const qtyAfter = new Map(after.map((line) => [line.item_id, line.qty]));
    const itemIds = new Set([...reservedBefore.keys(), ...qtyAfter.keys()]);
    return [...itemIds]
        // Rounded to 2 decimals: an RM quantity such as 2.2 − 1.1 must not leave a float tail (FG deltas stay whole).
        .map((item_id) => ({ item_id, delta: roundQty((qtyAfter.get(item_id) ?? 0) - (reservedBefore.get(item_id) ?? 0)) }))
        .filter((change) => change.delta !== 0);
}
