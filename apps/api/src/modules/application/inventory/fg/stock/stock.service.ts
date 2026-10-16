import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../../lib/prisma-errors.js";
import { NotFoundError, BadRequestError } from "../../../../../lib/errors.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryFGStockDTO,
    QueryFGStockSummaryDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "./stock.schema.js";

type FGWithStock = ResponseFGStockDTO;

// BRIDGE (S02B → S04): every balance row is GOOD until S04 reads per condition.
const baselineBalances = (qty: number) => ({
    good_qty: qty,
    reject_qty: 0,
    physical_qty: qty,
    available_qty: qty,
});

type StockRow = {
    fg_id: string;
    location_id: string;
    qty: number;
    updated_at: Date;
};

// ─── Period helpers ────────────────────────────────────────────────────
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function parsePeriodMonth(value: string): Date {
    const m = MONTH_RE.exec(value);
    if (!m) throw new BadRequestError("Format bulan tidak valid (YYYY-MM)");
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
}

function currentPeriodMonth(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function formatPeriodMonth(d: Date): string {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function assertWithinCorrectionWindow(target: Date): void {
    const now = currentPeriodMonth();
    const monthsBack =
        (now.getUTCFullYear() - target.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - target.getUTCMonth());
    if (monthsBack < 0 || monthsBack > 6) {
        throw new BadRequestError(
            "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
        );
    }
}

function last7Months(): Date[] {
    const now = currentPeriodMonth();
    return Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (6 - i), 1)),
    );
}

async function resolveExactOrAsOf(
    tx: Prisma.TransactionClient,
    fgId: string,
    locationId: string,
    targetMonth: Date,
): Promise<{ exact: boolean; qty: number; qty_before: number }> {
    const exact = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
        SELECT qty, qty_before FROM fg_stocks
        WHERE fg_id = ${fgId} AND location_id = ${locationId} AND stock_condition = 'GOOD' AND period_month = ${targetMonth}
        FOR UPDATE
    `;
    if (exact[0]) return { exact: true, qty: exact[0].qty, qty_before: exact[0].qty_before };

    const asOf = await tx.$queryRaw<{ qty: number }[]>`
        SELECT qty FROM fg_stocks
        WHERE fg_id = ${fgId} AND location_id = ${locationId} AND stock_condition = 'GOOD' AND period_month < ${targetMonth}
        ORDER BY period_month DESC
        LIMIT 1
    `;
    // Carry-forward: a month without its own row opens at the latest earlier month's qty.
    const carried = asOf[0]?.qty ?? 0;
    return { exact: false, qty: carried, qty_before: carried };
}

const pivotStocks = (
    fgs: {
        id: string;
        slug: string;
        code: string;
        name: string;
        updated_at: Date;
    }[],
    stocks: StockRow[],
    locationMap: Map<string, { code: string; name: string }>,
    locationFilter?: string,
): FGWithStock[] => {
    const stockByFg = new Map<string, StockRow[]>();
    for (const s of stocks) {
        const list = stockByFg.get(s.fg_id) ?? [];
        list.push(s);
        stockByFg.set(s.fg_id, list);
    }

    return fgs.map((fg) => {
        const fgStocks = stockByFg.get(fg.id) ?? [];
        const filtered = locationFilter
            ? fgStocks.filter((s) => s.location_id === locationFilter)
            : fgStocks;

        const locations = filtered.map((s) => ({
            location_code: locationMap.get(s.location_id)?.code ?? "",
            location_name: locationMap.get(s.location_id)?.name ?? "",
            qty: s.qty,
            ...baselineBalances(s.qty),
        }));
        const physical = filtered.reduce((sum, s) => sum + s.qty, 0);

        return {
            slug: fg.slug,
            code: fg.code,
            name: fg.name,
            total: physical,
            ...baselineBalances(physical),
            locations,
            updated_at:
                fgStocks.length > 0
                    ? fgStocks.reduce(
                          (latest, s) =>
                              s.updated_at > latest ? s.updated_at : latest,
                          fgStocks[0]!.updated_at,
                      )
                    : null,
        };
    });
};

const STOCK_SORT_KEYS = new Set(["updated_at", "code", "name"]);

export const list = async (
    query: QueryFGStockDTO,
): Promise<PaginatedResponse<ResponseFGStockDTO, QueryFGStockDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const fgWhere: {
        deleted_at: null;
        id?: { in: string[] };
        OR?: (
            | { code: { contains: string; mode: "insensitive" } }
            | { name: { contains: string; mode: "insensitive" } }
        )[];
    } = {
        deleted_at: null,
    };

    if (query.search) {
        fgWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    let resolvedLocationId: string | undefined;
    if (query.location_slug) {
        const [wh, outlet] = await Promise.all([
            prisma.warehouse.findFirst({
                where: {
                    slug: query.location_slug,
                    type: { has: "FINISH_GOODS" },
                    deleted_at: null,
                },
                select: { id: true },
            }),
            prisma.outlet.findFirst({
                where: { code: query.location_slug, deleted_at: null },
                select: { id: true },
            }),
        ]);
        resolvedLocationId = wh?.id ?? outlet?.id ?? undefined;
    }

    if (resolvedLocationId) {
        const fgIdsAtLocation = await prisma.fGStock.findMany({
            where: { location_id: resolvedLocationId },
            select: { fg_id: true },
            distinct: ["fg_id"],
        });
        fgWhere.id = { in: fgIdsAtLocation.map((s) => s.fg_id) };
    }

    const sortKey = STOCK_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "updated_at";
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy: Record<string, "asc" | "desc"> = { [sortKey]: sortDir };

    const [finishGoods, total] = await Promise.all([
        prisma.finishGood.findMany({
            where: fgWhere,
            orderBy,
            skip,
            take,
            select: {
                id: true,
                slug: true,
                code: true,
                name: true,
                updated_at: true,
            },
        }),
        prisma.finishGood.count({ where: fgWhere }),
    ]);

    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();

    const fgIds = finishGoods.map((fg) => fg.id);
    let stocks: StockRow[] = [];
    if (fgIds.length > 0) {
        const locationFilter = resolvedLocationId
            ? Prisma.sql`AND location_id = ${resolvedLocationId}`
            : Prisma.empty;
        stocks = await prisma.$queryRaw<StockRow[]>`
            SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty, updated_at
            FROM fg_stocks
            WHERE period_month <= ${periodMonth}
              AND fg_id IN (${Prisma.join(fgIds)})
              ${locationFilter}
            ORDER BY fg_id, location_id, period_month DESC
        `;
    }

    const locIds = new Set(stocks.map((s) => s.location_id));
    const [warehouses, outlets] =
        locIds.size > 0
            ? await Promise.all([
                  prisma.warehouse.findMany({
                      where: { id: { in: [...locIds] }, deleted_at: null },
                      select: { id: true, slug: true, name: true },
                  }),
                  prisma.outlet.findMany({
                      where: { id: { in: [...locIds] }, deleted_at: null },
                      select: { id: true, code: true, name: true },
                  }),
              ])
            : [[], []];

    const locationMap = new Map<string, { code: string; name: string }>();
    for (const w of warehouses)
        locationMap.set(w.id, { code: w.slug, name: w.name });
    for (const o of outlets)
        locationMap.set(o.id, { code: o.code, name: o.name });

    return {
        items: pivotStocks(
            finishGoods,
            stocks,
            locationMap,
            resolvedLocationId,
        ),
        total,
        page: Number(query.page ?? 1),
        take,
        query: query as PaginatedResponse<
            ResponseFGStockDTO,
            QueryFGStockDTO
        >["query"],
    };
};

export const summary = async (
    query: QueryFGStockSummaryDTO,
): Promise<PaginatedResponse<ResponseFGStockSummaryDTO, QueryFGStockSummaryDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const fgWhere: {
        deleted_at: null;
        OR?: (
            | { code: { contains: string; mode: "insensitive" } }
            | { name: { contains: string; mode: "insensitive" } }
        )[];
    } = { deleted_at: null };
    if (query.search) {
        fgWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    const sortKey = STOCK_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "code";
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy: Record<string, "asc" | "desc"> = { [sortKey]: sortDir };

    const [finishGoods, total] = await Promise.all([
        prisma.finishGood.findMany({
            where: fgWhere,
            orderBy,
            skip,
            take,
            select: { id: true, slug: true, code: true, name: true },
        }),
        prisma.finishGood.count({ where: fgWhere }),
    ]);
    const fgIds = finishGoods.map((f) => f.id);

    const months = last7Months();
    const perMonth =
        fgIds.length === 0
            ? months.map(() => [] as { fg_id: string; location_id: string; qty: number }[])
            : await Promise.all(
                  months.map((m) =>
                      prisma.$queryRaw<{ fg_id: string; location_id: string; qty: number }[]>`
                          SELECT DISTINCT ON (fg_id, location_id) fg_id, location_id, qty
                          FROM fg_stocks
                          WHERE period_month <= ${m} AND fg_id IN (${Prisma.join(fgIds)})
                          ORDER BY fg_id, location_id, period_month DESC
                      `,
                  ),
              );

    const sumByFg = perMonth.map((rows) => {
        const map = new Map<string, number>();
        for (const r of rows) map.set(r.fg_id, (map.get(r.fg_id) ?? 0) + r.qty);
        return map;
    });

    const items: ResponseFGStockSummaryDTO[] = finishGoods.map((fg) => ({
        slug: fg.slug,
        code: fg.code,
        name: fg.name,
        months: months.map((m, i) => {
            const qty = sumByFg[i]!.get(fg.id) ?? 0;
            return { period_month: formatPeriodMonth(m), total_qty: qty, ...baselineBalances(qty) };
        }),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};

export const adjust = async (
    data: RequestAdjustFGStockDTO,
    actorEmail: string,
): Promise<ResponseFGStockAdjustDTO> => {
    const targetMonth = data.period_month
        ? parsePeriodMonth(data.period_month)
        : currentPeriodMonth();
    assertWithinCorrectionWindow(targetMonth);

    try {
        return await prisma.$transaction(async (tx) => {
            const fg = await tx.finishGood.findFirst({
                where: { slug: data.fg_slug, deleted_at: null },
            });
            if (!fg) {
                throw new BadRequestError("FG tidak ditemukan / sudah dihapus");
            }

            const [wh, outlet] = await Promise.all([
                tx.warehouse.findFirst({
                    where: {
                        slug: data.location_slug,
                        type: { has: "FINISH_GOODS" },
                        deleted_at: null,
                    },
                }),
                tx.outlet.findFirst({
                    where: { code: data.location_slug, deleted_at: null },
                }),
            ]);
            if (!wh && !outlet) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }
            const locationId = wh?.id ?? outlet!.id;
            const locationCode = wh?.slug ?? outlet!.code;

            const { qty: qtyBefore } = await resolveExactOrAsOf(tx, fg.id, locationId, targetMonth);
            const qtyAfter =
                data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "FG",
                    entity_id: fg.id,
                    location_id: locationId,
                    period_month: targetMonth,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            await tx.fGStock.upsert({
                where: {
                    fg_stock_period_unique: {
                        fg_id: fg.id,
                        location_id: locationId,
                        stock_condition: "GOOD", // BRIDGE (S02B → S05)
                        period_month: targetMonth,
                    },
                },
                create: {
                    fg_id: fg.id,
                    location_id: locationId,
                    stock_condition: "GOOD", // BRIDGE (S02B → S05)
                    period_month: targetMonth,
                    qty: qtyAfter,
                    qty_before: qtyBefore,
                    updated_by: actorEmail,
                },
                update: {
                    qty: qtyAfter,
                    qty_before: qtyBefore,
                    updated_by: actorEmail,
                },
            });

            return {
                fg_code: fg.code,
                location_code: locationCode,
                period_month: formatPeriodMonth(targetMonth),
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
                replayed: false, // BRIDGE (S02B → S05): no replay until S05 Step 2c
            };
        });
    } catch (err) {
        if (err instanceof NotFoundError || err instanceof BadRequestError)
            throw err;
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Data tidak ditemukan");
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Konflik data, coba lagi");
        throw err;
    }
};
