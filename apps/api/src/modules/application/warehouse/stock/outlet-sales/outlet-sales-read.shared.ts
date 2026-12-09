import { Prisma, type ItemStockSalesImportStatus } from "@prisma/client";
import { escapeLike } from "../../../../../lib/sql-like.js";
import type {
    QueryItemStockSalesImportDTO,
    QueryItemStockSalesImportLineDTO,
    ResponseItemStockSalesImportDTO,
    ResponseItemStockSalesImportLineDTO,
    ResponseItemStockSalesImportListItemDTO,
} from "./outlet-sales.schema.js";

// Read helpers of the posted sales import (api.md → S7g delta, Endpoints: list, detail, lines). The module client is passed in, so the
// service stays the only file that imports config/prisma (arch D1). A read of several statements runs in one snapshot (L389).

export type SalesImportReadClient = Pick<Prisma.TransactionClient, "itemStockSalesImport" | "itemStockSalesImportLine" | "$queryRaw">;

// The columns of one list row. A posted import of a trashed outlet or item still lists: no `deleted_at` filter.
export const salesImportListSelect = {
    slug: true,
    document_number: true,
    sales_date: true,
    status: true,
    outlet_count: true,
    line_count: true,
    sales_qty: true,
    customer_return_qty: true,
    created_by: true,
    posted_at: true,
} as const satisfies Prisma.ItemStockSalesImportSelect;

type ListRow = Prisma.ItemStockSalesImportGetPayload<{ select: typeof salesImportListSelect }>;

// `sales_date` is a plain calendar date (UTC midnight is stored).
export const salesImportListItemOf = (row: ListRow): ResponseItemStockSalesImportListItemDTO => ({
    slug: row.slug,
    document_number: row.document_number,
    sales_date: row.sales_date.toISOString().slice(0, 10),
    status: row.status,
    outlet_count: row.outlet_count,
    line_count: row.line_count,
    sales_qty: Number(row.sales_qty),
    customer_return_qty: Number(row.customer_return_qty),
    created_by: row.created_by,
    posted_at: row.posted_at,
});

// Prisma filters only, so no raw SQL carries user text (D05). The outlet filter matches one outlet row of the import.
export const salesImportListWhere = (query: QueryItemStockSalesImportDTO): Prisma.ItemStockSalesImportWhereInput => {
    const range: Prisma.DateTimeFilter = {
        ...(query.sales_date_from ? { gte: query.sales_date_from } : {}),
        ...(query.sales_date_to ? { lte: query.sales_date_to } : {}),
    };
    const status: ItemStockSalesImportStatus | undefined = query.status;
    return {
        ...(Object.keys(range).length > 0 ? { sales_date: range } : {}),
        ...(status ? { status } : {}),
        ...(query.outlet ? { outlets: { some: { outlet: { slug: query.outlet } } } } : {}),
    };
};

// Newest sales date first, then the newest posting. The id ends the sort, so a page never repeats or skips a tied row.
export const salesImportListOrderBy: Prisma.ItemStockSalesImportOrderByWithRelationInput[] = [
    { sales_date: "desc" },
    { created_at: "desc" },
    { id: "asc" },
];

type OutletTotalRow = { slug: string; code: string; name: string; sales_txt: string; return_txt: string };

/**
 * The detail of one import (api.md → Response shapes): the list row, the version, the file name, the cancel fields, and the totals of
 * each outlet from its lines. One statement for all outlets (D09). Text keeps the Decimal exact (D07). Null when the slug has no import.
 */
export async function readSalesImportDetail(client: SalesImportReadClient, slug: string): Promise<ResponseItemStockSalesImportDTO | null> {
    const row = await client.itemStockSalesImport.findUnique({
        where: { slug },
        select: { ...salesImportListSelect, id: true, version: true, original_filename: true, cancelled_by: true, cancelled_at: true, cancel_reason: true },
    });
    if (!row) return null;
    const totals = await client.$queryRaw<OutletTotalRow[]>`
        SELECT o.slug, o.code, o.name,
               COALESCE(SUM(l.qty) FILTER (WHERE l.qty > 0), 0)::text AS sales_txt,
               COALESCE(-SUM(l.qty) FILTER (WHERE l.qty < 0), 0)::text AS return_txt
        FROM item_stock_sales_import_outlets io
        JOIN outlets o ON o.id = io.outlet_id
        LEFT JOIN item_stock_sales_import_lines l ON l.import_id = io.import_id AND l.outlet_id = io.outlet_id
        WHERE io.import_id = ${row.id}::uuid
        GROUP BY o.slug, o.code, o.name
        ORDER BY o.code ASC`;
    return {
        ...salesImportListItemOf(row),
        version: row.version,
        original_filename: row.original_filename,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        cancel_reason: row.cancel_reason,
        outlets: totals.map((total) => ({
            slug: total.slug,
            code: total.code,
            name: total.name,
            sales_qty: Number(total.sales_txt),
            customer_return_qty: Number(total.return_txt),
        })),
    };
}

// The search matches a part of the SKU or the item name, ignoring case. `escapeLike` makes `%` and `_` match literally.
export const salesImportLineWhere = (importId: string, query: QueryItemStockSalesImportLineDTO): Prisma.ItemStockSalesImportLineWhereInput => {
    const term = query.search ? escapeLike(query.search) : undefined;
    return {
        import_id: importId,
        ...(query.outlet ? { import_outlet: { outlet: { slug: query.outlet } } } : {}),
        ...(term
            ? { item: { OR: [{ sku: { contains: term, mode: "insensitive" } }, { name: { contains: term, mode: "insensitive" } }] } }
            : {}),
    };
};

export const salesImportLineSelect = {
    qty: true,
    item: { select: { id: true, sku: true, name: true } },
    import_outlet: { select: { outlet: { select: { slug: true, code: true, name: true } } } },
} as const satisfies Prisma.ItemStockSalesImportLineSelect;

type LineRow = Prisma.ItemStockSalesImportLineGetPayload<{ select: typeof salesImportLineSelect }>;

// Outlet code, then SKU, then the item id: a fixed order for a stable page.
export const salesImportLineOrderBy: Prisma.ItemStockSalesImportLineOrderByWithRelationInput[] = [
    { import_outlet: { outlet: { code: "asc" } } },
    { item: { sku: "asc" } },
    { item_id: "asc" },
];

// `qty` is the signed file QTY: above 0 is a SALE, below 0 is a CUSTOMER_RETURN (BR90).
export const salesImportLineOf = (row: LineRow): ResponseItemStockSalesImportLineDTO => {
    const qty = Number(row.qty);
    return {
        outlet: { slug: row.import_outlet.outlet.slug, code: row.import_outlet.outlet.code, name: row.import_outlet.outlet.name },
        item: { id: row.item.id, sku: row.item.sku, name: row.item.name },
        qty,
        kind: qty > 0 ? "SALE" : "CUSTOMER_RETURN",
    };
};
