import { Prisma, type ItemType } from "@prisma/client";
import type {
    QueryItemStockDisposalDTO,
    QueryItemStockDisposalItemOptionDTO,
    ResponseItemStockDisposalDocumentDTO,
    ResponseItemStockDisposalItemOptionDTO,
    ResponseItemStockDisposalListItemDTO,
} from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { escapeLike } from "../../../../../lib/sql-like.js";

// Read helpers of the disposal (api.md → S7e delta, Response shapes; flow.md → Reads; S7e). The module client is passed in, so the
// service stays the only file that imports config/prisma (arch D1). A read of several statements runs in one snapshot (L389).

export type DisposalReadClient = Pick<Prisma.TransactionClient, "itemStockDisposal" | "itemStockBalance" | "$queryRaw">;

// The header fields that the list row and the document share. `lines` needs only the quantity here.
type DisposalHeader = {
    slug: string;
    document_number: string;
    status: ResponseItemStockDisposalListItemDTO["status"];
    version: number;
    occurred_on: Date;
    reason: string;
    notes: string | null;
    created_by: string;
    approved_by: string | null;
    warehouse: { slug: string; name: string };
    lines: Array<{ qty: Prisma.Decimal }>;
};

// RM quantities carry 2 decimals: a float sum or difference is rounded back (D07). FG quantities stay whole.
export const roundQty = (value: number): number => new Prisma.Decimal(value).toDecimalPlaces(2).toNumber();

const headerOf = (row: DisposalHeader): ResponseItemStockDisposalListItemDTO => ({
    slug: row.slug,
    document_number: row.document_number,
    status: row.status,
    version: row.version,
    location: { slug: row.warehouse.slug, name: row.warehouse.name },
    line_count: row.lines.length,
    total_qty: roundQty(row.lines.reduce((sum, line) => sum + Number(line.qty), 0)),
    occurred_on: row.occurred_on.toISOString().slice(0, 10),
    reason: row.reason,
    notes: row.notes,
    created_by: row.created_by,
    approved_by: row.approved_by,
});

// The search text matches the document number (api.md → S7e delta, Endpoints). Prisma escapes the pattern.
export function disposalListWhere(query: Pick<QueryItemStockDisposalDTO, "search" | "status">, itemType: ItemType = "FG"): Prisma.ItemStockDisposalWhereInput {
    return {
        // Each route set shows the documents of its own item type only (S4-2c N2).
        item_type: itemType,
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { document_number: { contains: query.search, mode: "insensitive" } } : {}),
    };
}

// The count of the same filter, in the same snapshot as the page (L389).
export const countDisposals = (client: DisposalReadClient, where: Prisma.ItemStockDisposalWhereInput): Promise<number> =>
    client.itemStockDisposal.count({ where });

// One page, newest first. The id is the last key, so a page never repeats a row that ties on the time.
export async function pageDisposals(
    client: DisposalReadClient,
    where: Prisma.ItemStockDisposalWhereInput,
    skip: number,
    take: number,
): Promise<ResponseItemStockDisposalListItemDTO[]> {
    const rows = await client.itemStockDisposal.findMany({
        where,
        orderBy: [{ created_at: "desc" }, { id: "asc" }],
        skip,
        take,
        include: { warehouse: { select: { slug: true, name: true } }, lines: { select: { qty: true } } },
    });
    return rows.map(headerOf);
}

// The document of the response (api.md → Response shapes). The REJECT balance of each line comes from one read of the balances.
export async function readDisposalDocument(client: DisposalReadClient, documentId: string): Promise<ResponseItemStockDisposalDocumentDTO> {
    const row = await client.itemStockDisposal.findUniqueOrThrow({
        where: { id: documentId },
        include: {
            warehouse: { select: { slug: true, name: true } },
            lines: { include: { item: { select: { id: true, sku: true, name: true } } }, orderBy: { item: { sku: "asc" } } },
            attachments: { orderBy: { created_at: "asc" } },
        },
    });
    const balances = await client.itemStockBalance.findMany({
        where: {
            warehouse_id: row.warehouse_id,
            stock_condition: "REJECT",
            item_id: { in: row.lines.map((line) => line.item_id) },
        },
        select: { item_id: true, qty: true, reserved_qty: true },
    });
    const balanceOf = new Map(balances.map((balance) => [balance.item_id, balance]));

    return {
        ...headerOf(row),
        approved_at: row.approved_at,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        cancel_reason: row.cancel_reason,
        lines: row.lines.map((line) => {
            const balance = balanceOf.get(line.item_id);
            return {
                item: { id: line.item.id, sku: line.item.sku, name: line.item.name },
                qty: Number(line.qty),
                reserved_qty: Number(line.reserved_qty),
                reject_qty: Number(balance?.qty ?? 0),
                reject_reserved_qty: Number(balance?.reserved_qty ?? 0),
            };
        }),
        attachments: row.attachments.map((attachment) => ({
            slug: attachment.slug,
            title: attachment.title,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type as ResponseItemStockDisposalDocumentDTO["attachments"][number]["mime_type"],
            size_bytes: attachment.size_bytes,
        })),
    };
}

// The item picker of the disposal form (api.md → Endpoints): items of the route's type with REJECT Sisa above 0 at the Warehouse. One query.
export async function disposalItemOptions(
    client: DisposalReadClient,
    query: QueryItemStockDisposalItemOptionDTO,
    itemType: ItemType = "FG",
): Promise<ResponseItemStockDisposalItemOptionDTO[]> {
    const pattern = query.search ? `%${escapeLike(query.search)}%` : null;
    const searchWhere = pattern ? Prisma.sql`AND (i.sku ILIKE ${pattern} OR i.name ILIKE ${pattern})` : Prisma.empty;
    const rows = await client.$queryRaw<Array<{ item_id: string; sku: string; name: string; reject_qty: Prisma.Decimal; reject_reserved_qty: Prisma.Decimal }>>`
        SELECT i.id AS item_id, i.sku, i.name, b.qty AS reject_qty, b.reserved_qty AS reject_reserved_qty
        FROM item_stock_balances b
        JOIN items i ON i.id = b.item_id
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE w.slug = ${query.location_slug}
          AND w.deleted_at IS NULL
          AND b.stock_condition = 'REJECT'
          AND i.type = ${itemType}::"ItemType"
          AND i.deleted_at IS NULL
          AND b.qty > b.reserved_qty
          ${searchWhere}
        ORDER BY i.sku ASC
        LIMIT ${query.take}
    `;
    return rows.map((row) => {
        const onHand = Number(row.reject_qty);
        const reserved = Number(row.reject_reserved_qty);
        return {
            item_id: row.item_id,
            sku: row.sku,
            name: row.name,
            reject_qty: onHand,
            reject_reserved_qty: reserved,
            reject_available_qty: roundQty(onHand - reserved),
        };
    });
}
