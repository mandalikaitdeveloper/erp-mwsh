import type { Prisma } from "@prisma/client";
import type { RequestItemStockRejectDTO, RequestItemStockRejectReverseDTO, ResponseItemStockRejectDocumentDTO } from "./reject.schema.js";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Write helpers of the FG reject (api.md → Behavior rules; flow.md → Reject and reverse (S7b); S11). The module client is
// passed in, so the service stays the only file that imports config/prisma.

export type RejectActor = { id: string; email: string };

// Reads the document with its movements in the caller's client (a snapshot when the caller opens one).
export type RejectReadClient = Pick<Prisma.TransactionClient, "itemStockConditionDocument" | "itemStockMovement">;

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

// The document of the response (api.md → Response shapes). The balances are the GOOD and REJECT movements of the document.
// `posted_at` is the earliest movement time (A27); the date `occurred_on` is a plain calendar date.
export async function readRejectDocument(client: RejectReadClient, documentId: string): Promise<ResponseItemStockRejectDocumentDTO> {
    const row = await client.itemStockConditionDocument.findUniqueOrThrow({
        where: { id: documentId },
        include: {
            item: { select: { id: true, sku: true, name: true } },
            warehouse: { select: { slug: true, name: true } },
            reversal_of: { select: { slug: true, document_number: true } },
            reversed_by: { select: { slug: true, document_number: true } },
            attachments: { orderBy: { created_at: "asc" } },
        },
    });
    const movements = await client.itemStockMovement.findMany({
        where: { condition_document_id: documentId },
        select: { stock_condition: true, qty_before: true, qty_after: true, created_at: true },
        orderBy: { id: "asc" },
    });
    const good = movements.find((movement) => movement.stock_condition === "GOOD")!;
    const reject = movements.find((movement) => movement.stock_condition === "REJECT")!;
    const postedAt = new Date(Math.min(...movements.map((movement) => movement.created_at.getTime())));

    return {
        slug: row.slug,
        document_number: row.document_number,
        status: row.status,
        operation: row.operation,
        version: row.version,
        item: { id: row.item.id, sku: row.item.sku, name: row.item.name },
        location: { slug: row.warehouse.slug, name: row.warehouse.name },
        occurred_on: row.occurred_on.toISOString().slice(0, 10),
        qty: Number(row.qty),
        reason: row.reason,
        notes: row.notes,
        created_by: row.created_by,
        posted_at: postedAt,
        balances: {
            good: { before: Number(good.qty_before), after: Number(good.qty_after) },
            reject: { before: Number(reject.qty_before), after: Number(reject.qty_after) },
        },
        reversal_of: row.reversal_of,
        reversed_by: row.reversed_by,
        attachments: row.attachments.map((attachment) => ({
            slug: attachment.slug,
            title: attachment.title,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type as ResponseItemStockRejectDocumentDTO["attachments"][number]["mime_type"],
            size_bytes: attachment.size_bytes,
        })),
    };
}
