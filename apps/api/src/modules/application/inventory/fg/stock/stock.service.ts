import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { NotFoundError, BadRequestError } from "../../../../../lib/errors.js";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "./stock.schema.js";

type FGWithStock = {
    fg_id: string;
    code: string;
    name: string;
    total: number;
    locations: { location_id: string; location_code: string; location_name: string; qty: number }[];
    updated_at: Date | null;
};

type StockRow = { fg_id: string; location_id: string; qty: number; updated_at: Date };

const pivotStocks = (
    fgs: { id: string; code: string; name: string; updated_at: Date }[],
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
            location_id: s.location_id,
            location_code: locationMap.get(s.location_id)?.code ?? "",
            location_name: locationMap.get(s.location_id)?.name ?? "",
            qty: s.qty,
        }));

        return {
            fg_id: fg.id,
            code: fg.code,
            name: fg.name,
            total: filtered.reduce((sum, s) => sum + s.qty, 0),
            locations,
            updated_at: fgStocks.length > 0
                ? fgStocks.reduce((latest, s) => s.updated_at > latest ? s.updated_at : latest, fgStocks[0]!.updated_at)
                : null,
        };
    });
};

export const list = async (
    query: QueryFGStockDTO,
): Promise<ResponseFGStockListDTO> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const fgWhere: {
        deleted_at: null;
        id?: { in: string[] };
        OR?: ({ code: { contains: string; mode: "insensitive" } } | { name: { contains: string; mode: "insensitive" } })[];
    } = {
        deleted_at: null,
    };

    if (query.search) {
        fgWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    if (query.location_id) {
        const fgIdsAtLocation = await prisma.fGStock.findMany({
            where: { location_id: query.location_id },
            select: { fg_id: true },
            distinct: ["fg_id"],
        });
        fgWhere.id = { in: fgIdsAtLocation.map((s) => s.fg_id) };
    }

    const orderBy: Record<string, "asc" | "desc"> = {
        [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc",
    };

    const [finishGoods, total] = await Promise.all([
        prisma.finishGood.findMany({ 
            where: fgWhere, orderBy, skip, take,
            select: { id: true, code: true, name: true, updated_at: true },
        }),
        prisma.finishGood.count({ where: fgWhere }),
    ]);

    const fgIds = finishGoods.map((fg) => fg.id);
    let stocks: StockRow[] = [];
    const stockWhere: { fg_id: { in: string[] }; location_id?: string } = { fg_id: { in: fgIds } };
    if (query.location_id) stockWhere.location_id = query.location_id;

    if (fgIds.length > 0) {
        stocks = await prisma.fGStock.findMany({
            where: stockWhere,
            select: { fg_id: true, location_id: true, qty: true, updated_at: true },
        });
    }

    const locIds = new Set(stocks.map((s) => s.location_id));
    const [warehouses, outlets] = locIds.size > 0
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
    for (const w of warehouses) locationMap.set(w.id, { code: w.slug, name: w.name });
    for (const o of outlets) locationMap.set(o.id, { code: o.code, name: o.name });

    return {
        items: pivotStocks(
            finishGoods,
            stocks,
            locationMap,
            query.location_id,
        ),
        total,
        page: Number(query.page ?? 1),
        take,
        query: query as ResponseFGStockListDTO["query"],
    };
};

export const summary = async (): Promise<ResponseFGStockSummaryDTO> => {
    const [qtyAgg, skuAgg, locAgg] = await Promise.all([
        prisma.fGStock.aggregate({ _sum: { qty: true } }),
        prisma.fGStock.findMany({ select: { fg_id: true }, distinct: ["fg_id"] }),
        prisma.fGStock.findMany({ select: { location_id: true }, distinct: ["location_id"] }),
    ]);

    return {
        total_qty: qtyAgg._sum.qty ?? 0,
        total_skus: skuAgg.length,
        total_locations: locAgg.length,
    };
};

export const adjust = async (
    data: RequestAdjustFGStockDTO,
    actorEmail: string,
): Promise<ResponseFGStockAdjustDTO> => {
    try {
        return await prisma.$transaction(async (tx) => {
            const wh = await tx.warehouse.findFirst({
                where: { id: data.location_id, type: { has: "FINISH_GOODS" }, deleted_at: null },
            });
            const outlet = wh ? null : await tx.outlet.findFirst({
                where: { id: data.location_id, deleted_at: null },
            });
            if (!wh && !outlet) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }
            const locationCode = wh?.slug ?? outlet!.code;

            const fg = await tx.finishGood.findFirst({
                where: { id: data.fg_id, deleted_at: null },
            });
            if (!fg) {
                throw new BadRequestError("FG tidak ditemukan / sudah dihapus");
            }

            const locked = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
                SELECT qty, qty_before FROM fg_stocks
                WHERE fg_id = ${data.fg_id} AND location_id = ${data.location_id}
                FOR UPDATE
            `;
            const qtyBefore = locked[0]?.qty ?? 0;
            const qtyAfter = data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "FG",
                    entity_id: data.fg_id,
                    location_id: data.location_id,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            await tx.fGStock.upsert({
                where: { fg_id_location_id: { fg_id: data.fg_id, location_id: data.location_id } },
                create: {
                    fg_id: data.fg_id,
                    location_id: data.location_id,
                    qty: qtyAfter,
                    qty_before: 0,
                    updated_by: actorEmail,
                },
                update: {
                    qty: qtyAfter,
                    qty_before: qtyBefore,
                    updated_by: actorEmail,
                },
            });

            return {
                fg_id: data.fg_id,
                fg_code: fg.code,
                location_id: data.location_id,
                location_code: locationCode,
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
            };
        });
    } catch (err) {
        if (err instanceof NotFoundError || err instanceof BadRequestError) throw err;
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Data tidak ditemukan");
        if (isPrismaUniqueError(err)) throw new BadRequestError("Konflik data, coba lagi");
        throw err;
    }
};
