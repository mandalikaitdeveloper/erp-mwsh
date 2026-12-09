import type { ConditionDocumentOperation, ConditionDocumentStatus, Prisma, StockCondition } from "@prisma/client";
import type { ItemStockConditionMoveDTO } from "@erp/shared/enums";
import { AppError } from "../../../../../lib/errors.js";
import { escapeLike } from "../../../../../lib/sql-like.js";
import type {
    QueryItemStockConditionDTO,
    ResponseItemStockConditionDocumentDTO,
    ResponseItemStockConditionListItemDTO,
} from "./condition.schema.js";

// Read helpers of the FG condition documents (api.md → Response shapes; flow.md → Reads; S7b, S7e). The module client is passed
// in, so the service stays the only file that imports config/prisma (arch D1). A read of several statements runs in one snapshot (L389).

// Reads the document with its movements in the caller's client (a snapshot when the caller opens one).
export type RejectReadClient = Pick<Prisma.TransactionClient, "itemStockConditionDocument" | "itemStockMovement">;

// The two conditions of each move (README BR67). The list filter `move` maps to one from and one to condition.
export const CONDITION_MOVES: Record<ItemStockConditionMoveDTO, { from: StockCondition; to: StockCondition }> = {
    GOOD_REJECT: { from: "GOOD", to: "REJECT" },
    GOOD_RETURN: { from: "GOOD", to: "RETURN" },
    RETURN_REJECT: { from: "RETURN", to: "REJECT" },
};

// D05: each sort key maps to one fixed column. No other value reaches the query.
const REJECT_LIST_ORDER: Record<QueryItemStockConditionDTO["sortBy"], (order: "asc" | "desc") => Prisma.ItemStockConditionDocumentOrderByWithRelationInput> = {
    created_at: (order) => ({ created_at: order }),
    occurred_on: (order) => ({ occurred_on: order }),
    document_number: (order) => ({ document_number: order }),
};

// Riwayat Kondisi lists the FG documents. The search matches a part of the number, or the SKU or the name, ignoring case
// (A28). The move filter matches the from and to condition. It uses Prisma filters, so no raw SQL carries the text (D05).
export function rejectListWhere(search: string | undefined, move: ItemStockConditionMoveDTO | undefined): Prisma.ItemStockConditionDocumentWhereInput {
    // Prisma does not escape `%` and `_` in `contains`, so the text is escaped here and matches literally (lib/sql-like.ts).
    const term = search ? escapeLike(search) : undefined;
    const pair = move ? CONDITION_MOVES[move] : undefined;
    return {
        item_type: "FG",
        // Riwayat Kondisi is a Warehouse screen. The condition documents of an outlet (S7f) have no Warehouse and list elsewhere.
        warehouse_id: { not: null },
        ...(pair ? { from_condition: pair.from, to_condition: pair.to } : {}),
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
    sortBy: QueryItemStockConditionDTO["sortBy"],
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
    from_condition: true,
    to_condition: true,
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
    from_condition: StockCondition;
    to_condition: StockCondition;
    item: { id: string; sku: string; name: string };
    // Null for the document of an outlet (S7f, BR80). The Warehouse screens never select one.
    warehouse: { slug: string; name: string } | null;
};

// The Warehouse of a document of a Warehouse screen. An outlet document here means a stored document that breaks the filter of its read.
function warehouseOf(row: RejectListRow): { slug: string; name: string } {
    if (row.warehouse === null) throw new AppError("Data dokumen kondisi tidak lengkap. Hubungi admin.", 500, "STOCK_DOCUMENT_INTEGRITY");
    return row.warehouse;
}

// One row of Riwayat Kondisi (api.md → Response shapes). `occurred_on` is a plain calendar date (UTC midnight is stored).
export function rejectListItemOf(row: RejectListRow): ResponseItemStockConditionListItemDTO {
    const warehouse = warehouseOf(row);
    return {
        slug: row.slug,
        document_number: row.document_number,
        status: row.status,
        operation: row.operation,
        version: row.version,
        item: { id: row.item.id, sku: row.item.sku, name: row.item.name },
        location: { slug: warehouse.slug, name: warehouse.name },
        occurred_on: row.occurred_on.toISOString().slice(0, 10),
        qty: Number(row.qty),
        reason: row.reason,
        notes: row.notes,
        created_by: row.created_by,
        from_condition: row.from_condition,
        to_condition: row.to_condition,
    };
}

// The document of the response (api.md → Response shapes). `balances` has the two conditions of the move, in move order
// (from first). `posted_at` is the earliest movement time (A27); the date `occurred_on` is a plain calendar date.
export async function readRejectDocument(client: RejectReadClient, documentId: string): Promise<ResponseItemStockConditionDocumentDTO> {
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
    const from = movements.find((movement) => movement.stock_condition === row.from_condition);
    const to = movements.find((movement) => movement.stock_condition === row.to_condition);
    // A posted document has one movement per condition. A missing one means the stored document is damaged (B2-F1).
    if (!from || !to) {
        throw new AppError("Data dokumen kondisi tidak lengkap. Hubungi admin.", 500, "STOCK_DOCUMENT_INTEGRITY");
    }
    const postedAt = new Date(Math.min(...movements.map((movement) => movement.created_at.getTime())));

    return {
        ...rejectListItemOf(row),
        posted_at: postedAt,
        balances: [
            { condition: row.from_condition, before: Number(from.qty_before), after: Number(from.qty_after) },
            { condition: row.to_condition, before: Number(to.qty_before), after: Number(to.qty_after) },
        ],
        reversal_of: row.reversal_of,
        reversed_by: row.reversed_by,
        attachments: row.attachments.map((attachment) => ({
            slug: attachment.slug,
            title: attachment.title,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type as ResponseItemStockConditionDocumentDTO["attachments"][number]["mime_type"],
            size_bytes: attachment.size_bytes,
        })),
    };
}
