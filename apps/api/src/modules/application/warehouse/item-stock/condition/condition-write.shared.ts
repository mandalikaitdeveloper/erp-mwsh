import type { StockCondition } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestItemStockConditionDTO, RequestItemStockConditionReverseDTO, ResponseItemStockConditionDocumentDTO } from "./condition.schema.js";
import { readRejectDocument, type RejectReadClient } from "./condition-read.shared.js";
import { BadRequestError, ConflictError, ForbiddenError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Write helpers of the FG condition documents (api.md → Behavior rules; flow.md → Condition move, Reversal; S11). The module
// client is passed in, so the service stays the only file that imports config/prisma.

// `hasKey` answers the permission check of the request (lib/validator.ts hasPerm; a system position answers true).
export type RejectActor = { id: string; email: string; hasKey: (key: string) => boolean };

// Idempotency scope per actor (api.md → Behavior rules): the same key from another actor is a new request.
export const rejectCreateScope = (actorId: string): string => `ITEM_STOCK_REJECT:${actorId}`;

// The payload that a key stands for (api.md → Behavior rules, the JSON tuple form of L267). `notes` is null when absent.
// The GOOD to REJECT tuple keeps its S7b form, so a key stored before S7e still replays (L267).
export const rejectCreateRequestHash = (body: RequestItemStockConditionDTO): string =>
    body.from_condition === "GOOD" && body.to_condition === "REJECT"
        ? hashRequest(["item-stock-reject", body.item_id, body.location_slug, body.occurred_on, body.qty, body.reason, body.notes || null])
        : hashRequest(["item-stock-condition", body.from_condition, body.to_condition, body.item_id, body.location_slug, body.occurred_on, body.qty, body.reason, body.notes || null]);

// Idempotency scope of a reverse per actor (api.md → Behavior rules). The reversal document holds the key.
export const rejectReverseScope = (actorId: string): string => `ITEM_STOCK_REVERSE:${actorId}`;

// The payload that a reverse key stands for (api.md → Behavior rules, the JSON tuple form of L267).
export const rejectReverseRequestHash = (slug: string, body: RequestItemStockConditionReverseDTO): string =>
    hashRequest(["item-stock-reverse", slug, body.expected_version, body.reason]);

export const staleVersionError = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");

// The key of a move (api.md → Keys, BR74): GOOD to REJECT needs the reject key; GOOD to RETURN and RETURN to REJECT need the
// return key. A missing key answers 403 with the same message as requirePerm.
export function assertMoveKey(actor: RejectActor, fromCondition: StockCondition, toCondition: StockCondition): void {
    const key = fromCondition === "GOOD" && toCondition === "REJECT"
        ? PERMISSIONS.warehouse.itemStockFgReject
        : PERMISSIONS.warehouse.itemStockFgReturn;
    if (!actor.hasKey(key)) throw new ForbiddenError(`Permission required: ${key}`);
}

// The state checks of a reverse, in order (flow.md → Reversal, reverse checks 1 and 2): the document is a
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
): Promise<ResponseItemStockConditionDocumentDTO | null> {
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
