import { Prisma } from "@prisma/client";
import { encodeIntegrationCatalogCursor } from "@erp/shared/integration/catalog/catalog.schema";
import { currentPeriodMonth as currentBusinessMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "../../../lib/errors.js";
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
const resolveFgIds = async (tx: Prisma.TransactionClient, codes: string[]): Promise<string[]> => {
    const rows = await tx.finishGood.findMany({ where: { code: { in: codes }, deleted_at: null }, select: { id: true, code: true } });
    const found = new Set(rows.map((row) => row.code));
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
        // Semua FG yang diminta dalam satu respons; tanpa baris as-of → qty 0, updated_at null (spec U5/U7).
        return Prisma.sql`
            WITH latest AS (
                SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
                FROM fg_stocks s
                WHERE s.location_id = ${outletId} AND s.period_month <= ${period} AND ${GOOD_ONLY} AND s.fg_id IN (${Prisma.join(fgIds)})
                ORDER BY s.fg_id, s.period_month DESC
            )
            SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name, COALESCE(l.qty, 0)::int AS qty, l.updated_at
            FROM finish_goods f
            LEFT JOIN latest l ON l.fg_id = f.id
            WHERE f.id IN (${Prisma.join(fgIds)})
            ORDER BY f.slug ASC
        `;
    }
    const after = query.cursor ? Prisma.sql`AND f.slug > ${query.cursor.slug}` : Prisma.empty;
    return Prisma.sql`
        WITH latest AS (
            SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
            FROM fg_stocks s
            WHERE s.location_id = ${outletId} AND s.period_month <= ${period} AND ${GOOD_ONLY}
            ORDER BY s.fg_id, s.period_month DESC
        )
        SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name, l.qty, l.updated_at
        FROM latest l
        JOIN finish_goods f ON f.id = l.fg_id AND f.deleted_at IS NULL
        WHERE l.qty > 0 ${after}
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
                SELECT DISTINCT ON (s.fg_id) s.updated_at
                FROM fg_stocks s
                JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
                WHERE s.location_id = ${outlet.id} AND s.period_month <= ${period} AND ${GOOD_ONLY}
                ORDER BY s.fg_id, s.period_month DESC
            )
            SELECT MAX(updated_at) AS last_updated_at FROM latest
        `;
        return { outlet, fgIds, rows, lastUpdated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }).catch((err: unknown) => {
        if (isPrismaTransactionStartTimeout(err)) {
            throw new ServiceUnavailableError("ERP sedang sibuk. Ulangi request setelah waktu di header Retry-After.", "INTEGRATION_BUSY", 1);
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
