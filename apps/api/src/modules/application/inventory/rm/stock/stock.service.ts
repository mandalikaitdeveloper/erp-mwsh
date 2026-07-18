import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../../lib/prisma-errors.js";
import { NotFoundError, BadRequestError } from "../../../../../lib/errors.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockDTO,
    ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustDTO,
} from "./stock.schema.js";

type RMWithStock = {
    slug: string;
    barcode: string | null;
    name: string;
    total: number;
    locations: {
        location_code: string;
        location_name: string;
        qty: number;
    }[];
    updated_at: Date | null;
};

type StockRow = {
    rm_id: string;
    location_id: string;
    qty: number;
    updated_at: Date;
};

const pivotStocks = (
    rms: {
        id: string;
        slug: string;
        barcode: string | null;
        name: string;
        updated_at: Date | null;
    }[],
    stocks: StockRow[],
    locationMap: Map<string, { code: string; name: string }>,
    locationFilter?: string,
): RMWithStock[] => {
    const stockByRm = new Map<string, StockRow[]>();
    for (const s of stocks) {
        const list = stockByRm.get(s.rm_id) ?? [];
        list.push(s);
        stockByRm.set(s.rm_id, list);
    }

    return rms.map((rm) => {
        const rmStocks = stockByRm.get(rm.id) ?? [];
        const filtered = locationFilter
            ? rmStocks.filter((s) => s.location_id === locationFilter)
            : rmStocks;

        const locations = filtered.map((s) => ({
            location_code: locationMap.get(s.location_id)?.code ?? "",
            location_name: locationMap.get(s.location_id)?.name ?? "",
            qty: s.qty,
        }));

        return {
            slug: rm.slug,
            barcode: rm.barcode,
            name: rm.name,
            total: filtered.reduce((sum, s) => sum + s.qty, 0),
            locations,
            updated_at:
                rmStocks.length > 0
                    ? rmStocks.reduce(
                          (latest, s) =>
                              s.updated_at > latest ? s.updated_at : latest,
                          rmStocks[0]!.updated_at,
                      )
                    : null,
        };
    });
};

export const list = async (
    query: QueryRMStockDTO,
): Promise<PaginatedResponse<ResponseRMStockDTO, QueryRMStockDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const rmWhere: {
        deleted_at: null;
        id?: { in: string[] };
        OR?: (
            | { barcode: { contains: string; mode: "insensitive" } }
            | { name: { contains: string; mode: "insensitive" } }
        )[];
    } = {
        deleted_at: null,
    };

    if (query.search) {
        rmWhere.OR = [
            { barcode: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    let resolvedLocationId: string | undefined;
    if (query.location_slug) {
        const wh = await prisma.warehouse.findFirst({
            where: {
                slug: query.location_slug,
                type: { has: "RAW_MATERIAL" },
                deleted_at: null,
            },
            select: { id: true },
        });
        resolvedLocationId = wh?.id ?? undefined;
    }

    if (resolvedLocationId) {
        const rmIdsAtLocation = await prisma.rMStock.findMany({
            where: { location_id: resolvedLocationId },
            select: { rm_id: true },
            distinct: ["rm_id"],
        });
        rmWhere.id = { in: rmIdsAtLocation.map((s) => s.rm_id) };
    }

    const orderBy: Record<string, "asc" | "desc"> = {
        [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc",
    };

    const [rawMaterials, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where: rmWhere,
            orderBy,
            skip,
            take,
            select: {
                id: true,
                slug: true,
                barcode: true,
                name: true,
                updated_at: true,
            },
        }),
        prisma.rawMaterial.count({ where: rmWhere }),
    ]);

    const rmIds = rawMaterials.map((rm) => rm.id);
    let stocks: StockRow[] = [];
    const stockWhere: { rm_id: { in: string[] }; location_id?: string } = {
        rm_id: { in: rmIds },
    };
    if (resolvedLocationId) stockWhere.location_id = resolvedLocationId;

    if (rmIds.length > 0) {
        const rawStocks = await prisma.rMStock.findMany({
            where: stockWhere,
            select: {
                rm_id: true,
                location_id: true,
                qty: true,
                updated_at: true,
            },
        });
        stocks = rawStocks.map((s) => ({ ...s, qty: Number(s.qty) }));
    }

    const locIds = new Set(stocks.map((s) => s.location_id));
    const warehouses =
        locIds.size > 0
            ? await prisma.warehouse.findMany({
                  where: { id: { in: [...locIds] }, deleted_at: null },
                  select: { id: true, slug: true, name: true },
              })
            : [];

    const locationMap = new Map<string, { code: string; name: string }>();
    for (const w of warehouses)
        locationMap.set(w.id, { code: w.slug, name: w.name });

    return {
        items: pivotStocks(
            rawMaterials,
            stocks,
            locationMap,
            resolvedLocationId,
        ),
        total,
        page: Number(query.page ?? 1),
        take,
        query: query as PaginatedResponse<
            ResponseRMStockDTO,
            QueryRMStockDTO
        >["query"],
    };
};

export const summary = async (): Promise<ResponseRMStockSummaryDTO> => {
    const [qtyAgg, skuAgg, locAgg] = await Promise.all([
        prisma.rMStock.aggregate({ _sum: { qty: true } }),
        prisma.rMStock.findMany({
            select: { rm_id: true },
            distinct: ["rm_id"],
        }),
        prisma.rMStock.findMany({
            select: { location_id: true },
            distinct: ["location_id"],
        }),
    ]);

    return {
        total_qty: Number(qtyAgg._sum.qty ?? 0),
        total_skus: skuAgg.length,
        total_locations: locAgg.length,
    };
};

export const adjust = async (
    data: RequestAdjustRMStockDTO,
    actorEmail: string,
): Promise<ResponseRMStockAdjustDTO> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // 1. Resolve RM slug → id
            const rm = await tx.rawMaterial.findFirst({
                where: { slug: data.rm_slug, deleted_at: null },
            });
            if (!rm) {
                throw new BadRequestError("RM tidak ditemukan / sudah dihapus");
            }

            // 2. Resolve location slug → id
            const wh = await tx.warehouse.findFirst({
                where: {
                    slug: data.location_slug,
                    type: { has: "RAW_MATERIAL" },
                    deleted_at: null,
                },
            });
            if (!wh) {
                throw new NotFoundError("Lokasi tidak ditemukan");
            }

            const locked = await tx.$queryRaw<
                { qty: number; qty_before: number }[]
            >`
                SELECT qty, qty_before FROM rm_stocks
                WHERE rm_id = ${rm.id} AND location_id = ${wh.id}
                FOR UPDATE
            `;
            const qtyBefore = Number(locked[0]?.qty ?? 0);
            const qtyAfter =
                data.mode === "IN"
                    ? qtyBefore + data.qty
                    : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "RM",
                    entity_id: rm.id,
                    location_id: wh.id,
                    type: data.mode,
                    qty: data.qty,
                    qty_before: qtyBefore,
                    qty_after: qtyAfter,
                    reason: data.reason,
                    created_by: actorEmail,
                },
            });

            await tx.rMStock.upsert({
                where: {
                    rm_id_location_id: { rm_id: rm.id, location_id: wh.id },
                },
                create: {
                    rm_id: rm.id,
                    location_id: wh.id,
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
                rm_name: rm.name,
                location_code: wh.slug,
                qty: qtyAfter,
                qty_before: qtyBefore,
                movement_id: movement.id,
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
