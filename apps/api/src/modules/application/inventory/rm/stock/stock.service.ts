import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import {
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../../lib/prisma-errors.js";
import {
    addPeriodMonths,
    currentPeriodMonth as currentBusinessMonth,
    periodMonthDiff,
    periodMonthRange,
} from "@erp/shared/lib/period-month";
import { AppError, NotFoundError, BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { lockStockItem, lockStockWarehouse, postStockEntries, stockRequestHash } from "../../../../../lib/stock-ledger.js";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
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
// Internal sums stay Decimal until the response is built (BR8).
type DecimalBalances = Record<keyof ConditionBalances, Prisma.Decimal>;

// Balance of one RM, location, and condition in the period month.
type StockRow = {
    rm_id: string;
    location_id: string;
    stock_condition: RMStockCondition;
    qty: Prisma.Decimal;
    updated_at: Date;
};

const ZERO = new Prisma.Decimal(0);
const emptyBalances = (): DecimalBalances => ({ good_qty: ZERO, hold_qty: ZERO, reject_qty: ZERO, physical_qty: ZERO, available_qty: ZERO });

// The wire value is rounded once, after the Decimal sum (BR8). "+ 0" turns a negative zero into 0 (qc.shared.ts toQty).
const toWireQty = (value: Prisma.Decimal): number => Number(value.toFixed(2)) + 0;
const toWireBalances = (balances: DecimalBalances): ConditionBalances => ({
    good_qty: toWireQty(balances.good_qty),
    hold_qty: toWireQty(balances.hold_qty),
    reject_qty: toWireQty(balances.reject_qty),
    physical_qty: toWireQty(balances.physical_qty),
    available_qty: toWireQty(balances.available_qty),
});

// physical = GOOD + HOLD + REJECT. available = GOOD outside QC_INCOMING warehouses (contract §3).
function addBalance(target: DecimalBalances, condition: RMStockCondition, qty: Prisma.Decimal, operational: boolean): void {
    if (condition === "GOOD") {
        target.good_qty = target.good_qty.add(qty);
        if (operational) target.available_qty = target.available_qty.add(qty);
    } else if (condition === "HOLD") {
        target.hold_qty = target.hold_qty.add(qty);
    } else {
        target.reject_qty = target.reject_qty.add(qty);
    }
    target.physical_qty = target.physical_qty.add(qty);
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

// The business month is the Asia/Jakarta month (shared helper); stored months stay the UTC first day.
function currentPeriodMonth(): Date {
    return parsePeriodMonth(currentBusinessMonth());
}

function formatPeriodMonth(d: Date): string {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function assertWithinCorrectionWindow(target: Date): void {
    const monthsBack = periodMonthDiff(formatPeriodMonth(target), currentBusinessMonth());
    if (monthsBack < 0 || monthsBack > 6) {
        throw new BadRequestError(
            "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
        );
    }
}

const SUMMARY_DEFAULT_MONTHS_BACK = 6;
const SUMMARY_MAX_MONTHS = 12;

// Ascending months from `period_month` to `period_month_to` (default: 7 months ending this month).
function summaryMonths(query: QueryRMStockSummaryDTO): Date[] {
    const to = query.period_month_to ?? currentBusinessMonth();
    const from = query.period_month ?? addPeriodMonths(to, -SUMMARY_DEFAULT_MONTHS_BACK);
    const span = periodMonthDiff(from, to) + 1;
    if (span < 1) {
        throw new BadRequestError("Bulan awal tidak boleh setelah bulan akhir");
    }
    if (span > SUMMARY_MAX_MONTHS) {
        throw new BadRequestError(`Rentang bulan maksimal ${SUMMARY_MAX_MONTHS} bulan`);
    }
    return periodMonthRange(from, to).map(parsePeriodMonth);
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
        const byLocation = new Map<string, DecimalBalances>();
        for (const s of filtered) {
            const operational = !qcIds.has(s.location_id);
            const balances = byLocation.get(s.location_id) ?? emptyBalances();
            addBalance(balances, s.stock_condition, s.qty, operational);
            addBalance(totals, s.stock_condition, s.qty, operational);
            byLocation.set(s.location_id, balances);
        }
        const locations = [...byLocation].map(([locationId, balances]) => {
            const wire = toWireBalances(balances);
            return {
                location_code: locationMap.get(locationId)?.code ?? "",
                location_name: locationMap.get(locationId)?.name ?? "",
                qty: wire.physical_qty,
                ...wire,
            };
        });
        const totalWire = toWireBalances(totals);

        return {
            slug: rm.slug,
            barcode: rm.barcode,
            name: rm.name,
            total: totalWire.physical_qty,
            ...totalWire,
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

/**
 * "Belum SO bulan ini" (rm-stock BR8): for items without a row in the period month, the latest
 * earlier physical total per location and condition, and the newest month among those rows.
 * One query per page (D09). An item whose earlier total is 0 gets no entry.
 */
async function loadLastBalances(
    rmIds: string[],
    periodMonth: Date,
    locationFilter: Prisma.Sql,
): Promise<Map<string, NonNullable<ResponseRMStockDTO["last_balance"]>>> {
    if (rmIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<{ rm_id: string; period_month: string; physical_qty: Prisma.Decimal }[]>`
        SELECT latest.rm_id, to_char(MAX(latest.period_month), 'YYYY-MM') AS period_month, SUM(latest.qty) AS physical_qty
        FROM (
            SELECT DISTINCT ON (rm_id, location_id, stock_condition) rm_id, qty, period_month
            FROM rm_stocks
            WHERE period_month < ${periodMonth}
              AND rm_id IN (${Prisma.join(rmIds)})
              ${locationFilter}
            ORDER BY rm_id, location_id, stock_condition, period_month DESC
        ) AS latest
        GROUP BY latest.rm_id
    `;
    return new Map(rows
        .filter((row) => Number(row.physical_qty) !== 0)
        .map((row) => [row.rm_id, { period_month: row.period_month, physical_qty: Number(row.physical_qty) }]));
}

// D05: the keys are the shared enum of the list query and of the summary query; each key names its column.
const RM_STOCK_SORT_COLUMN: Record<NonNullable<QueryRMStockDTO["sortBy"]>, keyof Prisma.RawMaterialOrderByWithRelationInput> = {
    updated_at: "updated_at", barcode: "barcode", name: "name",
};
const RM_SUMMARY_SORT_COLUMN: Record<NonNullable<QueryRMStockSummaryDTO["sortBy"]>, keyof Prisma.RawMaterialOrderByWithRelationInput> = {
    barcode: "barcode", name: "name",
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

    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();
    const locationFilter = resolvedLocationId
        ? Prisma.sql`AND location_id = ${resolvedLocationId}`
        : Prisma.empty;

    if (query.stock_condition) {
        // Items with a positive balance of the exact month in the filtered condition; totals still show every condition.
        const withCondition = await prisma.$queryRaw<{ rm_id: string }[]>`
            SELECT DISTINCT rm_id
            FROM rm_stocks
            WHERE period_month = ${periodMonth}
              AND stock_condition = ${query.stock_condition}::"StockCondition"
              ${locationFilter}
              AND qty > 0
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

    const sortKey = RM_STOCK_SORT_COLUMN[query.sortBy ?? "updated_at"];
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
        // The exact period month only, the same month rule as the forecast stock (`loadOperationalRmStock`).
        const raw = await prisma.$queryRaw<{ rm_id: string; location_id: string; stock_condition: RMStockCondition; qty: Prisma.Decimal; updated_at: Date }[]>`
            SELECT rm_id, location_id, stock_condition, qty, updated_at
            FROM rm_stocks
            WHERE period_month = ${periodMonth}
              AND rm_id IN (${Prisma.join(rmIds)})
              ${locationFilter}
        `;
        stocks = raw;
    }
    const counted = new Set(stocks.map((s) => s.rm_id));
    const lastBalances = await loadLastBalances(rmIds.filter((id) => !counted.has(id)), periodMonth, locationFilter);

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
        ).map((item, index) => ({ ...item, last_balance: lastBalances.get(rawMaterials[index]!.id) ?? null })),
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

    // Validate the range before any query (S09 resource limit).
    const months = summaryMonths(query);

    const sortKey2 = RM_SUMMARY_SORT_COLUMN[query.sortBy ?? "barcode"];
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

    type SummaryStockRow = { rm_id: string; location_id: string; stock_condition: RMStockCondition; qty: Prisma.Decimal };
    const [perMonth, qcIds] = await Promise.all([
        rmIds.length === 0
            ? months.map((): SummaryStockRow[] => [])
            : Promise.all(
                  months.map((m) =>
                      prisma.$queryRaw<SummaryStockRow[]>`
                          SELECT rm_id, location_id, stock_condition, qty
                          FROM rm_stocks
                          WHERE period_month = ${m} AND rm_id IN (${Prisma.join(rmIds)})
                      `,
                  ),
              ),
        qcWarehouseIds(),
    ]);

    const balancesByRm = perMonth.map((rows) => {
        const map = new Map<string, DecimalBalances>();
        for (const r of rows) {
            const balances = map.get(r.rm_id) ?? emptyBalances();
            addBalance(balances, r.stock_condition, r.qty, !qcIds.has(r.location_id));
            map.set(r.rm_id, balances);
        }
        return map;
    });

    const items: ResponseRMStockSummaryDTO[] = rawMaterials.map((rm) => ({
        slug: rm.slug,
        barcode: rm.barcode,
        name: rm.name,
        months: months.map((m, i) => {
            const balances = toWireBalances(balancesByRm[i]!.get(rm.id) ?? emptyBalances());
            return { period_month: formatPeriodMonth(m), total_qty: balances.physical_qty, ...balances };
        }),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};

// Idempotency scope per actor (contract §4): the same key from another actor is a new request.
const ADJUST_SCOPE = "RM_STOCK_ADJUST";

type AdjustActor = Pick<RequestUser, "id" | "email">;
type ReplayClient = Pick<Prisma.TransactionClient, "stockMovement" | "rawMaterial" | "warehouse">;

const adjustRequestHash = (data: RequestAdjustRMStockDTO): string =>
    stockRequestHash({
        rm_slug: data.rm_slug,
        location_slug: data.location_slug,
        period_month: data.period_month ?? null,
        mode: data.mode,
        qty: new Prisma.Decimal(data.qty).toFixed(2),
        reason: data.reason,
    });

// Returns the first result for an identical retry; a different payload on the same key is a conflict.
async function findAdjustReplay(
    client: ReplayClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseRMStockAdjustDTO | null> {
    const movement = await client.stockMovement.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
    });
    if (!movement) return null;
    if (movement.request_hash !== requestHash) {
        throw new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
    }
    const [rm, wh] = await Promise.all([
        client.rawMaterial.findUnique({ where: { id: movement.entity_id }, select: { name: true } }),
        client.warehouse.findUnique({ where: { id: movement.location_id }, select: { slug: true } }),
    ]);
    return {
        rm_name: rm?.name ?? "",
        location_code: wh?.slug ?? "",
        period_month: formatPeriodMonth(movement.period_month),
        qty: Number(movement.qty_after),
        qty_before: Number(movement.qty_before),
        movement_id: movement.id,
        replayed: true,
    };
}

export const adjust = async (
    data: RequestAdjustRMStockDTO,
    actor: AdjustActor,
): Promise<ResponseRMStockAdjustDTO> => {
    const scope = `${ADJUST_SCOPE}:${actor.id}`;
    const requestHash = adjustRequestHash(data);
    // The replay lookup runs before the window and balance checks.
    const replay = await findAdjustReplay(prisma, scope, data.idempotency_key, requestHash);
    if (replay) return replay;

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
            // Lock order (lib/stock-ledger.ts): warehouse share lock, then the role committed at lock time (review r1 F2).
            const role = await lockStockWarehouse(tx, wh.id);
            if (role === null) throw new NotFoundError("Lokasi tidak ditemukan");
            if (role === "QC_INCOMING") {
                throw new BadRequestError(
                    "Saldo gudang QC_INCOMING hanya berubah melalui dokumen QC",
                    "WAREHOUSE_STOCK_ROLE_INVALID",
                );
            }
            // The item lock serializes identical requests; check the replay again before the balance check (review r1 F3).
            await lockStockItem(tx, "RM", rm.id);
            const concurrent = await findAdjustReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return concurrent;

            // Generic adjustment targets GOOD only; HOLD and REJECT keep their balances.
            const [posting] = await postStockEntries(
                tx,
                [{
                    entity_type: "RM",
                    entity_id: rm.id,
                    location_id: wh.id,
                    stock_condition: "GOOD",
                    period_month: targetMonth,
                    delta: data.mode === "IN" ? data.qty : -data.qty,
                }],
                {
                    posting_group_id: crypto.randomUUID(),
                    actor: actor.email,
                    reason: data.reason,
                    idempotency: { scope, key: data.idempotency_key, request_hash: requestHash },
                },
            );

            return {
                rm_name: rm.name,
                location_code: wh.slug,
                period_month: formatPeriodMonth(targetMonth),
                qty: posting!.qty_after.toNumber(),
                qty_before: posting!.qty_before.toNumber(),
                movement_id: posting!.movement_id,
                replayed: false,
            };
        });
    } catch (err) {
        if (err instanceof AppError) throw err;
        if (isPrismaUniqueError(err)) {
            // A concurrent identical request committed first: return its result.
            const concurrent = await findAdjustReplay(prisma, scope, data.idempotency_key, requestHash);
            if (concurrent) return concurrent;
            throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
        }
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Data tidak ditemukan");
        throw err;
    }
};
