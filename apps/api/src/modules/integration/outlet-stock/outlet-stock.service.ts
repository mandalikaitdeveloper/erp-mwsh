import { Prisma } from "@prisma/client";
import { encodeIntegrationCatalogCursor } from "@erp/shared/integration/catalog/catalog.schema";
import { currentPeriodMonth as currentBusinessMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { NotFoundError, ValidationError, integrationBusyError } from "../../../lib/errors.js";
import { isPrismaTransactionStartTimeout } from "../../../lib/prisma-errors.js";
import {
    INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE,
    type QueryIntegrationOutletStockDTO, type ResponseIntegrationOutletStockDTO, type ResponseIntegrationOutletStockItemDTO,
} from "./outlet-stock.schema.js";

type ItemRow = ResponseIntegrationOutletStockItemDTO;
type LastUpdatedRow = { last_updated_at: Date | null };

// qty = stok layak jual: hanya baris GOOD. REJECT bukan stok tersedia (stock condition spec §143/§154).
const GOOD_ONLY = Prisma.sql`s.stock_condition = 'GOOD'`;

// "Saat ini" = hari pertama bulan bisnis berjalan (Asia/Jakarta), disimpan sebagai tanggal UTC (spec A5, issue #140).
const currentPeriodMonth = (now: Date): Date => new Date(`${currentBusinessMonth(now)}-01T00:00:00.000Z`);

// Code FG tidak dikenal atau terhapus → 422 yang menyebut code dalam urutan input (spec §6.4).
// An FG is an item with an active FG role (the role row exists with removed_at NULL) that is not in Trash;
// an RM-only item, an item whose FG role was removed, and a general item are unknown here (T19).
const resolveFgIds = async (tx: Prisma.TransactionClient, codes: string[]): Promise<string[]> => {
    const rows = await tx.item.findMany({
        where: { sku: { in: codes }, deleted_at: null, fg_detail: { is: { removed_at: null } } },
        select: { id: true, sku: true },
    });
    const found = new Set(rows.map((row) => row.sku));
    const missing = codes.filter((code) => !found.has(code));
    if (missing.length > 0) {
        throw new ValidationError("Validasi gagal", [
            { code: "custom", path: ["fg_codes"], message: `FG code tidak dikenal: ${missing.join(", ")}` },
        ]);
    }
    return rows.map((row) => row.id);
};

const itemsQuery = (outletId: string, period: Date, fgIds: string[] | null, query: QueryIntegrationOutletStockDTO, take: number): Prisma.Sql => {
    if (fgIds) {
        // Semua FG yang diminta dalam satu respons; tanpa baris bulan berjalan → qty 0, updated_at null (spec U5/U7).
        // Hanya baris bulan berjalan; bulan sebelumnya tidak dibawa (rm-stock BR10).
        return Prisma.sql`
            WITH latest AS (
                SELECT s.item_id, s.qty, s.updated_at
                FROM item_stocks s
                WHERE s.location_id = ${outletId} AND s.period_month = ${period} AND ${GOOD_ONLY} AND s.item_id IN (${Prisma.join(fgIds)})
            )
            SELECT f.slug AS fg_slug, f.sku AS fg_code, f.name AS fg_name, COALESCE(l.qty, 0)::float8 AS qty, l.updated_at
            FROM items f
            LEFT JOIN latest l ON l.item_id = f.id
            WHERE f.id IN (${Prisma.join(fgIds)})
            ORDER BY f.slug ASC
        `;
    }
    const after = query.cursor ? Prisma.sql`AND f.slug > ${query.cursor.slug}` : Prisma.empty;
    return Prisma.sql`
        WITH latest AS (
            SELECT s.item_id, s.qty, s.updated_at
            FROM item_stocks s
            WHERE s.location_id = ${outletId} AND s.period_month = ${period} AND ${GOOD_ONLY}
        )
        SELECT f.slug AS fg_slug, f.sku AS fg_code, f.name AS fg_name, l.qty::float8 AS qty, l.updated_at
        FROM latest l
        JOIN items f ON f.id = l.item_id AND f.deleted_at IS NULL
        JOIN finish_good_details d ON d.item_id = f.id AND d.removed_at IS NULL
        WHERE l.qty <> 0 ${after}
        ORDER BY f.slug ASC
        LIMIT ${take + 1}
    `;
};

export const getCurrentStock = async (code: string, query: QueryIntegrationOutletStockDTO): Promise<ResponseIntegrationOutletStockDTO> => {
    const serverTime = new Date();
    const period = currentPeriodMonth(serverTime);
    const take = query.take ?? INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE;

    // Semua bacaan (outlet, FG, stok, last_updated_at) dalam satu snapshot RepeatableRead (spec §7.2, plan review r1 F1).
    // Transaction ini tidak menulis data; error 404/422 di dalamnya hanya mengakhiri transaction baca.
    // Pool penuh (P2028) → 503 INTEGRATION_BUSY + Retry-After agar consumer dapat mengulangi request (spec §13).
    const { outlet, fgIds, rows, lastUpdated } = await prisma.$transaction(async (tx) => {
        const outlet = await tx.outlet.findFirst({
            where: { code, deleted_at: null },
            select: { id: true, slug: true, code: true, name: true, type: true },
        });
        if (!outlet) throw new NotFoundError("Outlet tidak ditemukan");
        const fgIds = query.fg_codes ? await resolveFgIds(tx, query.fg_codes) : null;
        const rows = await tx.$queryRaw<ItemRow[]>(itemsQuery(outlet.id, period, fgIds, query, take));
        const lastUpdated = await tx.$queryRaw<LastUpdatedRow[]>`
            WITH latest AS (
                SELECT s.updated_at
                FROM item_stocks s
                JOIN items f ON f.id = s.item_id AND f.deleted_at IS NULL
                JOIN finish_good_details d ON d.item_id = f.id AND d.removed_at IS NULL
                WHERE s.location_id = ${outlet.id} AND s.period_month = ${period} AND ${GOOD_ONLY}
            )
            SELECT MAX(updated_at) AS last_updated_at FROM latest
        `;
        return { outlet, fgIds, rows, lastUpdated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }).catch((err: unknown) => {
        if (isPrismaTransactionStartTimeout(err)) {
            throw integrationBusyError();
        }
        throw err;
    });

    const items = fgIds ? rows : rows.slice(0, take);
    const last = items.at(-1);
    const next_cursor = !fgIds && rows.length > take && last
        ? encodeIntegrationCatalogCursor({ mode: "full", slug: last.fg_slug })
        : null;

    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        items,
        last_updated_at: lastUpdated[0]?.last_updated_at ?? null,
        next_cursor,
        server_time: serverTime,
    };
};
