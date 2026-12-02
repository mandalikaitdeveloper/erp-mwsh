import type { ConditionDocumentOperation, ConditionDocumentStatus, Prisma } from "@prisma/client";
import { escapeLike } from "../../../../../lib/sql-like.js";
import type { QueryItemStockRejectDTO, ResponseItemStockRejectDocumentDTO, ResponseItemStockRejectListItemDTO } from "./reject.schema.js";

// Read helpers of the FG reject (api.md → Response shapes; flow.md → Reads; S7b). The module client is passed in, so the
// service stays the only file that imports config/prisma (arch D1). A read of several statements runs in one snapshot (L389).

// Reads the document with its movements in the caller's client (a snapshot when the caller opens one).
export type RejectReadClient = Pick<Prisma.TransactionClient, "itemStockConditionDocument" | "itemStockMovement">;

// D05: each sort key maps to one fixed column. No other value reaches the query.
const REJECT_LIST_ORDER: Record<QueryItemStockRejectDTO["sortBy"], (order: "asc" | "desc") => Prisma.ItemStockConditionDocumentOrderByWithRelationInput> = {
    created_at: (order) => ({ created_at: order }),
    occurred_on: (order) => ({ occurred_on: order }),
    document_number: (order) => ({ document_number: order }),
};

// Riwayat Reject lists the FG documents. The search matches a part of the number, or the SKU or the name, ignoring case
// (A28). It uses Prisma filters, so no raw SQL carries the text (D05).
export function rejectListWhere(search: string | undefined): Prisma.ItemStockConditionDocumentWhereInput {
    // Prisma does not escape `%` and `_` in `contains`, so the text is escaped here and matches literally (lib/sql-like.ts).
    const term = search ? escapeLike(search) : undefined;
    return {
        item_type: "FG",
        ...(term
            ? {
                  OR: [
                      { document_number: { contains: term, mode: "insensitive" } },
                      { item: { sku: { contains: term, mode: "insensitive" } } },
                      { item: { name: { contains: term, mode: "insensitive" } } },
                  ],
              }
            : {}),
    };
}

// The sort of the list ends on the id, so a page never repeats or skips a row that ties on the sort key.
export function rejectListOrderBy(
    sortBy: QueryItemStockRejectDTO["sortBy"],
    sortOrder: "asc" | "desc",
): Prisma.ItemStockConditionDocumentOrderByWithRelationInput[] {
    return [REJECT_LIST_ORDER[sortBy](sortOrder), { id: "asc" }];
}

// The columns of one list row. A document of a trashed item or Warehouse still lists (S7b-8), so no `deleted_at` filter.
export const rejectListSelect = {
    slug: true,
    document_number: true,
    status: true,
    operation: true,
    version: true,
    occurred_on: true,
    qty: true,
    reason: true,
    notes: true,
    created_by: true,
    item: { select: { id: true, sku: true, name: true } },
    warehouse: { select: { slug: true, name: true } },
} as const satisfies Prisma.ItemStockConditionDocumentSelect;

// The fields of a document row that the list row and the document page share.
export type RejectListRow = {
    slug: string;
    document_number: string;
    status: ConditionDocumentStatus;
    operation: ConditionDocumentOperation;
    version: number;
    occurred_on: Date;
    qty: Prisma.Decimal;
    reason: string;
    notes: string | null;
    created_by: string;
    item: { id: string; sku: string; name: string };
    warehouse: { slug: string; name: string };
};

// One row of Riwayat Reject (api.md → Response shapes). `occurred_on` is a plain calendar date (UTC midnight is stored).
export function rejectListItemOf(row: RejectListRow): ResponseItemStockRejectListItemDTO {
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
    };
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
        ...rejectListItemOf(row),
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
