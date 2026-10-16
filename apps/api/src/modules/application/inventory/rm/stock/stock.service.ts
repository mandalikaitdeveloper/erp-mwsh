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
    QueryRMStockDTO,
    QueryRMStockSummaryDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockDTO,
    ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustDTO,
} from "./stock.schema.js";

type RMWithStock = ResponseRMStockDTO;

type RMStockCondition = NonNullable<QueryRMStockDTO["stock_condition"]>;
type ConditionBalances = Pick<ResponseRMStockDTO, "good_qty" | "hold_qty" | "reject_qty" | "physical_qty" | "available_qty">;

// Latest-as-of balance of one RM, location, and condition.
type StockRow = {
    rm_id: string;
    location_id: string;
    stock_condition: RMStockCondition;
    qty: number;
    updated_at: Date;
};

const emptyBalances = (): ConditionBalances => ({ good_qty: 0, hold_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0 });

// RM keeps two decimals; summing in floating point must not leak drift into the response.
const round2 = (value: number) => Math.round(value * 100) / 100;

// physical = GOOD + HOLD + REJECT. available = GOOD outside QC_INCOMING warehouses (contract §3).
function addBalance(target: ConditionBalances, condition: RMStockCondition, qty: number, operational: boolean): void {
    if (condition === "GOOD") {
        target.good_qty = round2(target.good_qty + qty);
        if (operational) target.available_qty = round2(target.available_qty + qty);
    } else if (condition === "HOLD") {
        target.hold_qty = round2(target.hold_qty + qty);
    } else {
        target.reject_qty = round2(target.reject_qty + qty);
    }
    target.physical_qty = round2(target.physical_qty + qty);
}

async function qcWarehouseIds(): Promise<Set<string>> {
    const rows = await prisma.warehouse.findMany({ where: { stock_role: "QC_INCOMING" }, select: { id: true } });
    return new Set(rows.map((row) => row.id));
}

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
    rmId: string,
    locationId: string,
    targetMonth: Date,
): Promise<{ exact: boolean; qty: number; qty_before: number }> {
    const exact = await tx.$queryRaw<{ qty: number; qty_before: number }[]>`
        SELECT qty, qty_before FROM rm_stocks
        WHERE rm_id = ${rmId} AND location_id = ${locationId} AND stock_condition = 'GOOD' AND period_month = ${targetMonth}
        FOR UPDATE
    `;
    if (exact[0]) return { exact: true, qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before) };

    const asOf = await tx.$queryRaw<{ qty: number }[]>`
        SELECT qty FROM rm_stocks
        WHERE rm_id = ${rmId} AND location_id = ${locationId} AND stock_condition = 'GOOD' AND period_month < ${targetMonth}
        ORDER BY period_month DESC
        LIMIT 1
    `;
    // Carry-forward: a month without its own row opens at the latest earlier month's qty.
    const carried = asOf[0] ? Number(asOf[0].qty) : 0;
    return { exact: false, qty: carried, qty_before: carried };
}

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
    qcIds: Set<string>,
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

        const totals = emptyBalances();
        const byLocation = new Map<string, ConditionBalances>();
        for (const s of filtered) {
            const operational = !qcIds.has(s.location_id);
            const balances = byLocation.get(s.location_id) ?? emptyBalances();
            addBalance(balances, s.stock_condition, s.qty, operational);
            addBalance(totals, s.stock_condition, s.qty, operational);
            byLocation.set(s.location_id, balances);
        }
        const locations = [...byLocation].map(([locationId, balances]) => ({
            location_code: locationMap.get(locationId)?.code ?? "",
            location_name: locationMap.get(locationId)?.name ?? "",
            qty: balances.physical_qty,
            ...balances,
        }));

        return {
            slug: rm.slug,
            barcode: rm.barcode,
            name: rm.name,
            total: totals.physical_qty,
            ...totals,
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

const RM_STOCK_SORT_KEYS = new Set(["updated_at", "barcode", "name"]);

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

    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();
    const locationFilter = resolvedLocationId
        ? Prisma.sql`AND location_id = ${resolvedLocationId}`
        : Prisma.empty;

    if (query.stock_condition) {
        // Items with a positive latest balance in the filtered condition; totals still show every condition.
        const withCondition = await prisma.$queryRaw<{ rm_id: string }[]>`
            SELECT DISTINCT latest.rm_id
            FROM (
                SELECT DISTINCT ON (rm_id, location_id) rm_id, qty
                FROM rm_stocks
                WHERE period_month <= ${periodMonth}
                  AND stock_condition = ${query.stock_condition}::"StockCondition"
                  ${locationFilter}
                ORDER BY rm_id, location_id, period_month DESC
            ) AS latest
            WHERE latest.qty > 0
        `;
        rmWhere.id = { in: withCondition.map((s) => s.rm_id) };
    } else if (resolvedLocationId) {
        const rmIdsAtLocation = await prisma.rMStock.findMany({
            where: { location_id: resolvedLocationId },
            select: { rm_id: true },
            distinct: ["rm_id"],
        });
        rmWhere.id = { in: rmIdsAtLocation.map((s) => s.rm_id) };
    }

    const sortKey = RM_STOCK_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "updated_at";
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy: Record<string, "asc" | "desc"> = { [sortKey]: sortDir };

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

    if (rmIds.length > 0) {
        const raw = await prisma.$queryRaw<{ rm_id: string; location_id: string; stock_condition: RMStockCondition; qty: Prisma.Decimal; updated_at: Date }[]>`
            SELECT DISTINCT ON (rm_id, location_id, stock_condition) rm_id, location_id, stock_condition, qty, updated_at
            FROM rm_stocks
            WHERE period_month <= ${periodMonth}
              AND rm_id IN (${Prisma.join(rmIds)})
              ${locationFilter}
            ORDER BY rm_id, location_id, stock_condition, period_month DESC
        `;
        stocks = raw.map((r) => ({ ...r, qty: Number(r.qty) }));
    }

    const locIds = new Set(stocks.map((s) => s.location_id));
    const [warehouses, qcIds] = await Promise.all([
        locIds.size > 0
            ? prisma.warehouse.findMany({
                  where: { id: { in: [...locIds] }, deleted_at: null },
                  select: { id: true, slug: true, name: true },
              })
            : [],
        qcWarehouseIds(),
    ]);

    const locationMap = new Map<string, { code: string; name: string }>();
    for (const w of warehouses)
        locationMap.set(w.id, { code: w.slug, name: w.name });

    return {
        items: pivotStocks(
            rawMaterials,
            stocks,
            locationMap,
            qcIds,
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

export const summary = async (
    query: QueryRMStockSummaryDTO,
): Promise<PaginatedResponse<ResponseRMStockSummaryDTO, QueryRMStockSummaryDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const rmWhere: {
        deleted_at: null;
        OR?: (
            | { barcode: { contains: string; mode: "insensitive" } }
            | { name: { contains: string; mode: "insensitive" } }
        )[];
    } = { deleted_at: null };
    if (query.search) {
        rmWhere.OR = [
            { barcode: { contains: query.search, mode: "insensitive" } },
            { name: { contains: query.search, mode: "insensitive" } },
        ];
    }

    const sortKey2 = RM_STOCK_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "barcode";
    const sortDir2 = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy2: Record<string, "asc" | "desc"> = { [sortKey2]: sortDir2 };

    const [rawMaterials, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where: rmWhere,
            orderBy: orderBy2,
            skip,
            take,
            select: { id: true, slug: true, barcode: true, name: true },
        }),
        prisma.rawMaterial.count({ where: rmWhere }),
    ]);
    const rmIds = rawMaterials.map((r) => r.id);

    const months = last7Months();
    type SummaryStockRow = { rm_id: string; location_id: string; stock_condition: RMStockCondition; qty: Prisma.Decimal };
    const [perMonth, qcIds] = await Promise.all([
        rmIds.length === 0
            ? months.map((): SummaryStockRow[] => [])
            : Promise.all(
                  months.map((m) =>
                      prisma.$queryRaw<SummaryStockRow[]>`
                          SELECT DISTINCT ON (rm_id, location_id, stock_condition) rm_id, location_id, stock_condition, qty
                          FROM rm_stocks
                          WHERE period_month <= ${m} AND rm_id IN (${Prisma.join(rmIds)})
                          ORDER BY rm_id, location_id, stock_condition, period_month DESC
                      `,
                  ),
              ),
        qcWarehouseIds(),
    ]);

    const balancesByRm = perMonth.map((rows) => {
        const map = new Map<string, ConditionBalances>();
        for (const r of rows) {
            const balances = map.get(r.rm_id) ?? emptyBalances();
            addBalance(balances, r.stock_condition, Number(r.qty), !qcIds.has(r.location_id));
            map.set(r.rm_id, balances);
        }
        return map;
    });

    const items: ResponseRMStockSummaryDTO[] = rawMaterials.map((rm) => ({
        slug: rm.slug,
        barcode: rm.barcode,
        name: rm.name,
        months: months.map((m, i) => {
            const balances = balancesByRm[i]!.get(rm.id) ?? emptyBalances();
            return { period_month: formatPeriodMonth(m), total_qty: balances.physical_qty, ...balances };
        }),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};

export const adjust = async (
    data: RequestAdjustRMStockDTO,
    actorEmail: string,
): Promise<ResponseRMStockAdjustDTO> => {
    const targetMonth = data.period_month
        ? parsePeriodMonth(data.period_month)
        : currentPeriodMonth();
    assertWithinCorrectionWindow(targetMonth);

    try {
        return await prisma.$transaction(async (tx) => {
            const rm = await tx.rawMaterial.findFirst({
                where: { slug: data.rm_slug, deleted_at: null },
            });
            if (!rm) {
                throw new BadRequestError("RM tidak ditemukan / sudah dihapus");
            }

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

            const { qty: qtyBefore } = await resolveExactOrAsOf(tx, rm.id, wh.id, targetMonth);
            const qtyAfter =
                data.mode === "IN" ? qtyBefore + data.qty : qtyBefore - data.qty;

            const movement = await tx.stockMovement.create({
                data: {
                    entity_type: "RM",
                    entity_id: rm.id,
                    location_id: wh.id,
                    period_month: targetMonth,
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
                    rm_stock_period_unique: {
                        rm_id: rm.id,
                        location_id: wh.id,
                        stock_condition: "GOOD", // BRIDGE (S02B → S05)
                        period_month: targetMonth,
                    },
                },
                create: {
                    rm_id: rm.id,
                    location_id: wh.id,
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
                rm_name: rm.name,
                location_code: wh.slug,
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
