import { Prisma } from "@prisma/client";
import type {
    ResponseItemStockOutletReturnDocumentDTO,
    ResponseItemStockOutletReturnListItemDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { escapeLike } from "../../../../../lib/sql-like.js";

// Read helpers of the outlet return receipts (api.md → S7e delta, Response shapes; flow.md → Reads; S7e). The module client is
// passed in, so the service stays the only file that imports config/prisma (arch D1). A read of several statements runs in one
// snapshot (L389).

export type OutletReturnReadClient = Pick<Prisma.TransactionClient, "itemStockOutletReturn" | "itemStockMovement" | "$queryRaw">;

// The page row of Riwayat Retur Outlet. One statement carries `line_count` and `total_qty` (no per-row read).
type OutletReturnListRow = {
    slug: string;
    document_number: string;
    status: ResponseItemStockOutletReturnListItemDTO["status"];
    version: number;
    occurred_on: Date;
    reason: string;
    notes: string | null;
    created_by: string;
    location_slug: string;
    location_name: string;
    outlet_slug: string;
    outlet_code: string;
    outlet_name: string;
    line_count: number;
    total_qty: Prisma.Decimal;
};

// The search text matches the number, the outlet code or name, or one SKU of a line (api.md → S7e delta, Endpoints). The text is
// escaped, so `%` and `_` match literally (lib/sql-like.ts).
export function outletReturnListWhere(search: string | undefined): Prisma.Sql {
    if (!search) return Prisma.sql`TRUE`;
    const pattern = `%${escapeLike(search)}%`;
    return Prisma.sql`(
        h.document_number ILIKE ${pattern}
        OR o.code ILIKE ${pattern}
        OR o.name ILIKE ${pattern}
        OR EXISTS (
            SELECT 1 FROM item_stock_outlet_return_lines sl
            JOIN items si ON si.id = sl.item_id
            WHERE sl.outlet_return_id = h.id AND si.sku ILIKE ${pattern}
        )
    )`;
}

// The count of the same filter, in the same snapshot as the page (L389).
export async function countOutletReturns(client: OutletReturnReadClient, where: Prisma.Sql): Promise<number> {
    const [row] = await client.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total FROM item_stock_outlet_returns h JOIN outlets o ON o.id = h.outlet_id WHERE ${where}
    `;
    return row?.total ?? 0;
}

// One page, newest first. The id is the last key, so a page never repeats a row that ties on the time.
export async function pageOutletReturns(
    client: OutletReturnReadClient,
    where: Prisma.Sql,
    skip: number,
    take: number,
): Promise<ResponseItemStockOutletReturnListItemDTO[]> {
    const rows = await client.$queryRaw<OutletReturnListRow[]>`
        SELECT h.slug, h.document_number, h.status, h.version, h.occurred_on, h.reason, h.notes, h.created_by,
               w.slug AS location_slug, w.name AS location_name,
               o.slug AS outlet_slug, o.code AS outlet_code, o.name AS outlet_name,
               COUNT(l.id)::int AS line_count,
               COALESCE(SUM(l.qty), 0) AS total_qty
        FROM item_stock_outlet_returns h
        JOIN warehouses w ON w.id = h.warehouse_id
        JOIN outlets o ON o.id = h.outlet_id
        LEFT JOIN item_stock_outlet_return_lines l ON l.outlet_return_id = h.id
        WHERE ${where}
        GROUP BY h.id, w.id, o.id
        ORDER BY h.created_at DESC, h.id ASC
        LIMIT ${take} OFFSET ${skip}
    `;
    return rows.map((row) => ({
        slug: row.slug,
        document_number: row.document_number,
        status: row.status,
        version: row.version,
        location: { slug: row.location_slug, name: row.location_name },
        outlet: { slug: row.outlet_slug, code: row.outlet_code, name: row.outlet_name },
        line_count: row.line_count,
        total_qty: Number(row.total_qty),
        occurred_on: row.occurred_on.toISOString().slice(0, 10),
        reason: row.reason,
        notes: row.notes,
        created_by: row.created_by,
    }));
}

// The document of the response (api.md → Response shapes). `return_before` and `return_after` come from the posting group of the
// receipt, so a reversal's movements do not change them. `posted_at` is the earliest movement time (A27).
export async function readOutletReturnDocument(client: OutletReturnReadClient, documentId: string): Promise<ResponseItemStockOutletReturnDocumentDTO> {
    const row = await client.itemStockOutletReturn.findUniqueOrThrow({
        where: { id: documentId },
        include: {
            warehouse: { select: { slug: true, name: true } },
            outlet: { select: { slug: true, code: true, name: true } },
            lines: { include: { item: { select: { id: true, sku: true, name: true } } }, orderBy: { item: { sku: "asc" } } },
            attachments: { orderBy: { created_at: "asc" } },
        },
    });
    const movements = await client.itemStockMovement.findMany({
        where: { posting_group_id: row.posting_group_id, outlet_return_id: documentId, stock_condition: "RETURN" },
        select: { item_id: true, qty_before: true, qty_after: true, created_at: true },
        orderBy: { id: "asc" },
    });
    const postedAt = movements.length > 0
        ? new Date(Math.min(...movements.map((movement) => movement.created_at.getTime())))
        : row.created_at;
    const totalQty = row.lines.reduce((sum, line) => sum + Number(line.qty), 0);

    return {
        slug: row.slug,
        document_number: row.document_number,
        status: row.status,
        version: row.version,
        location: { slug: row.warehouse.slug, name: row.warehouse.name },
        outlet: { slug: row.outlet.slug, code: row.outlet.code, name: row.outlet.name },
        line_count: row.lines.length,
        total_qty: totalQty,
        occurred_on: row.occurred_on.toISOString().slice(0, 10),
        reason: row.reason,
        notes: row.notes,
        created_by: row.created_by,
        posted_at: postedAt,
        reversed_at: row.reversed_at,
        reversed_by: row.reversed_by,
        reversal_reason: row.reversal_reason,
        lines: row.lines.map((line) => {
            const movement = movements.find((entry) => entry.item_id === line.item_id)!;
            return {
                item: { id: line.item.id, sku: line.item.sku, name: line.item.name },
                qty: Number(line.qty),
                return_before: Number(movement.qty_before),
                return_after: Number(movement.qty_after),
            };
        }),
        attachments: row.attachments.map((attachment) => ({
            slug: attachment.slug,
            title: attachment.title,
            original_name: attachment.original_name,
            mime_type: attachment.mime_type as ResponseItemStockOutletReturnDocumentDTO["attachments"][number]["mime_type"],
            size_bytes: attachment.size_bytes,
        })),
    };
}
