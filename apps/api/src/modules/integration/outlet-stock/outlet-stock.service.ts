import { Prisma } from "@prisma/client";
import { encodeIntegrationCatalogFgCursor } from "@erp/shared/integration/catalog/catalog.schema";
import prisma from "../../../config/prisma.js";
import { NotFoundError, ValidationError, integrationBusyError } from "../../../lib/errors.js";
import { isPrismaTransactionStartTimeout } from "../../../lib/prisma-errors.js";
import {
    INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE,
    type QueryIntegrationOutletStockDTO, type ResponseIntegrationOutletStockDTO, type ResponseIntegrationOutletStockItemDTO,
} from "./outlet-stock.schema.js";

// Outlet stock on items (docs/modules/integration/items BR7–BR9, flow.md → Outlet stock read). The live item balance has no month:
// qty = GOOD + RETURN of the FG item at the outlet. REJECT and HOLD never sit at an outlet. The old fg_stocks rows are not read (BR18).

type ItemRow = ResponseIntegrationOutletStockItemDTO;
type LastUpdatedRow = { last_updated_at: Date | null };

const SELLABLE = Prisma.sql`b.stock_condition IN ('GOOD', 'RETURN')`;

// A code that is no live FG item (unknown, RM, or in Trash) → 422 that names the codes in input order (BR8).
const resolveFgItemIds = async (tx: Prisma.TransactionClient, codes: string[]): Promise<string[]> => {
    const rows = await tx.item.findMany({ where: { sku: { in: codes }, type: "FG", deleted_at: null }, select: { id: true, sku: true } });
    const found = new Set(rows.map((row) => row.sku));
    const missing = codes.filter((code) => !found.has(code));
    if (missing.length > 0) {
        throw new ValidationError("Validasi gagal", [
            { code: "custom", path: ["fg_codes"], message: `FG code tidak dikenal: ${missing.join(", ")}` },
        ]);
    }
    return rows.map((row) => row.id);
};

const itemsQuery = (outletId: string, itemIds: string[] | null, query: QueryIntegrationOutletStockDTO, take: number): Prisma.Sql => {
    if (itemIds) {
        // Every requested FG in one answer; without a balance row → qty 0, updated_at null (BR8).
        return Prisma.sql`
            SELECT i.sku AS fg_code, i.name AS fg_name, COALESCE(SUM(b.qty), 0)::int AS qty, MAX(b.updated_at) AS updated_at
            FROM items i
            LEFT JOIN item_stock_balances b ON b.item_id = i.id AND b.outlet_id = ${outletId} AND ${SELLABLE}
            WHERE i.id IN (${Prisma.join(itemIds)})
            GROUP BY i.id, i.sku, i.name
            ORDER BY i.sku ASC
        `;
    }
    const after = query.cursor ? Prisma.sql`AND i.sku > ${query.cursor.sku}` : Prisma.empty;
    return Prisma.sql`
        SELECT i.sku AS fg_code, i.name AS fg_name, SUM(b.qty)::int AS qty, MAX(b.updated_at) AS updated_at
        FROM item_stock_balances b
        JOIN items i ON i.id = b.item_id AND i.type = 'FG' AND i.deleted_at IS NULL
        WHERE b.outlet_id = ${outletId} AND ${SELLABLE} ${after}
        GROUP BY i.id, i.sku, i.name
        HAVING SUM(b.qty) <> 0
        ORDER BY i.sku ASC
        LIMIT ${take + 1}
    `;
};

export const getCurrentStock = async (code: string, query: QueryIntegrationOutletStockDTO): Promise<ResponseIntegrationOutletStockDTO> => {
    const serverTime = new Date();
    const take = query.take ?? INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE;

    // Semua bacaan (outlet, item, stok, last_updated_at) dalam satu snapshot RepeatableRead (spec §7.2, plan review r1 F1).
    // Transaction ini tidak menulis data; error 404/422 di dalamnya hanya mengakhiri transaction baca.
    // Pool penuh (P2028) → 503 INTEGRATION_BUSY + Retry-After agar consumer dapat mengulangi request (spec §13).
    const { outlet, itemIds, rows, lastUpdated } = await prisma.$transaction(async (tx) => {
        const outlet = await tx.outlet.findFirst({
            where: { code, deleted_at: null },
            select: { id: true, slug: true, code: true, name: true, type: true },
        });
        if (!outlet) throw new NotFoundError("Outlet tidak ditemukan");
        const itemIds = query.fg_codes ? await resolveFgItemIds(tx, query.fg_codes) : null;
        const rows = await tx.$queryRaw<ItemRow[]>(itemsQuery(outlet.id, itemIds, query, take));
        // BR9: the latest update of the GOOD and RETURN balances of live FG items at the outlet.
        const lastUpdated = await tx.$queryRaw<LastUpdatedRow[]>`
            SELECT MAX(b.updated_at) AS last_updated_at
            FROM item_stock_balances b
            JOIN items i ON i.id = b.item_id AND i.type = 'FG' AND i.deleted_at IS NULL
            WHERE b.outlet_id = ${outlet.id} AND ${SELLABLE}
        `;
        return { outlet, itemIds, rows, lastUpdated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }).catch((err: unknown) => {
        if (isPrismaTransactionStartTimeout(err)) {
            throw integrationBusyError();
        }
        throw err;
    });

    const items = itemIds ? rows : rows.slice(0, take);
    const last = items.at(-1);
    const next_cursor = !itemIds && rows.length > take && last
        ? encodeIntegrationCatalogFgCursor({ mode: "full", sku: last.fg_code })
        : null;

    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        items,
        last_updated_at: lastUpdated[0]?.last_updated_at ?? null,
        next_cursor,
        server_time: serverTime,
    };
};
