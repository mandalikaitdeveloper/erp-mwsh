import type { Prisma } from "@prisma/client";
import type {
    RequestItemStockOutletConditionDTO,
    RequestItemStockOutletConditionReverseDTO,
    ResponseItemStockOutletConditionDocumentDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { AppError, BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Helpers of the outlet condition documents (docs/modules/warehouse/item-stock/api.md → S7f delta; flow.md → S7f Entries per write; README
// BR80; S11). The document reuses item_stock_condition_documents with `outlet_id` set. The module client is passed in, so the service
// stays the only file that imports config/prisma.

// Reads a document with its movements in the caller's client (a snapshot when the caller opens one).
export type OutletConditionReadClient = Pick<Prisma.TransactionClient, "itemStockConditionDocument" | "itemStockMovement">;

// Idempotency scope per actor: the same key from another actor is a new request. Both scopes differ from the Warehouse documents,
// so a Warehouse key and an outlet key never meet in the unique (scope, key) of the documents. The column holds 64 characters.
export const outletConditionCreateScope = (actorId: string): string => `OUTLET_ITEM_CONDITION:${actorId}`;
export const outletConditionReverseScope = (actorId: string): string => `OUTLET_ITEM_REVERSE:${actorId}`;

// The payload that a key stands for (the JSON tuple form of L267). `notes` is null when absent or empty.
export const outletConditionCreateHash = (body: RequestItemStockOutletConditionDTO): string =>
    hashRequest(["outlet-item-condition", body.item_id, body.outlet_slug, body.occurred_on, body.qty, body.reason, body.notes || null]);

export const outletConditionReverseHash = (slug: string, body: RequestItemStockOutletConditionReverseDTO): string =>
    hashRequest(["outlet-item-reverse", slug, body.expected_version, body.reason]);

export const staleVersionError = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");

// The state checks of a reverse, in order (flow.md → S7f Entries per write): the document is a move (not a reversal), the version equals
// `expected_version`, and the document is not reversed yet (D12).
export function assertOutletReversible(
    document: { operation: string; version: number; status: string; reversed_by: { id: string } | null },
    expectedVersion: number,
): void {
    if (document.operation !== "RECLASSIFY") {
        throw new BadRequestError("Dokumen pembalik tidak dapat dibalik lagi", "STOCK_DOCUMENT_STATE_INVALID");
    }
    if (document.version !== expectedVersion) throw staleVersionError();
    if (document.status === "REVERSED" || document.reversed_by) {
        throw new ConflictError("Dokumen kondisi sudah dibalik", "STOCK_DOCUMENT_REVERSED");
    }
}

// A document of the outlet screens: an FG document with an outlet. A Warehouse document never matches (its `outlet_id` is null).
export const outletDocumentWhere = { item_type: "FG", outlet_id: { not: null } } as const satisfies Prisma.ItemStockConditionDocumentWhereInput;

const integrityError = () => new AppError("Data dokumen kondisi tidak lengkap. Hubungi admin.", 500, "STOCK_DOCUMENT_INTEGRITY");

// The document of the response (api.md → S7f delta). `balances` has the two conditions of the move, in move order (from first).
// `posted_at` is the earliest movement time; `occurred_on` is a plain calendar date (UTC midnight is stored).
export async function readOutletConditionDocument(
    client: OutletConditionReadClient,
    documentId: string,
): Promise<ResponseItemStockOutletConditionDocumentDTO> {
    const row = await client.itemStockConditionDocument.findUniqueOrThrow({
        where: { id: documentId },
        include: {
            item: { select: { id: true, sku: true, name: true } },
            outlet: { select: { slug: true, code: true, name: true } },
            reversal_of: { select: { slug: true, document_number: true } },
            reversed_by: { select: { slug: true, document_number: true } },
        },
    });
    if (row.outlet === null) throw integrityError();
    const movements = await client.itemStockMovement.findMany({
        where: { condition_document_id: documentId },
        select: { stock_condition: true, qty_before: true, qty_after: true, created_at: true },
        orderBy: { id: "asc" },
    });
    const from = movements.find((movement) => movement.stock_condition === row.from_condition);
    const to = movements.find((movement) => movement.stock_condition === row.to_condition);
    // A posted document has one movement per condition. A missing one means the stored document is damaged.
    if (!from || !to) throw integrityError();

    return {
        slug: row.slug,
        document_number: row.document_number,
        status: row.status,
        operation: row.operation,
        version: row.version,
        item: row.item,
        outlet: row.outlet,
        occurred_on: row.occurred_on.toISOString().slice(0, 10),
        qty: Number(row.qty),
        reason: row.reason,
        notes: row.notes,
        created_by: row.created_by,
        from_condition: row.from_condition,
        to_condition: row.to_condition,
        posted_at: new Date(Math.min(...movements.map((movement) => movement.created_at.getTime()))),
        balances: [
            { condition: row.from_condition, before: Number(from.qty_before), after: Number(from.qty_after) },
            { condition: row.to_condition, before: Number(to.qty_before), after: Number(to.qty_after) },
        ],
        reversal_of: row.reversal_of,
        reversed_by: row.reversed_by,
    };
}

// Returns the first document of an identical retry. A different payload on the same key is a conflict (BR9).
export async function findOutletConditionReplay(
    client: OutletConditionReadClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockOutletConditionDocumentDTO | null> {
    const row = await client.itemStockConditionDocument.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, request_hash: true },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return readOutletConditionDocument(client, row.id);
}
