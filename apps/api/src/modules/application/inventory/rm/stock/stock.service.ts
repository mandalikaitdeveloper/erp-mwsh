import { Prisma, type StockCondition } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import { itemNotFound } from "../../shared/item-access.shared.js";
import { resolveItemId } from "../../shared/item-resolve.shared.js";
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
import { lockStockWarehouse, postStockEntries, stockRequestHash } from "../../../../../lib/stock-ledger.js";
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

type RMStockCondition = StockCondition;
type ConditionBalances = Pick<ResponseRMStockDTO, "good_qty" | "hold_qty" | "reject_qty" | "physical_qty" | "available_qty">;

// Balance of one item, location, and condition in the period month (item_stocks, IM8).
type StockRow = {
    item_id: string;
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

// The RM view lists items with an active RM role (IM2), outside Trash; search on SKU and name (IM1b).
function rmViewWhere(search: string | undefined): Prisma.ItemWhereInput {
    return {
        deleted_at: null,
        rm_detail: { is: { removed_at: null } },
        ...(search && {
            OR: [
                { sku: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
            ],
        }),
    };
}

type StockSortKey = "updated_at" | "sku" | "name";

// Whitelisted sort column (D05) with the id as a stable tie-breaker for paging.
function itemOrderBy(key: string | undefined, order: string | undefined, fallback: StockSortKey): Prisma.ItemOrderByWithRelationInput[] {
    const dir = order === "asc" ? "asc" : "desc";
    const sortKey: StockSortKey = key === "sku" || key === "name" || key === "updated_at" ? key : fallback;
    const primary: Prisma.ItemOrderByWithRelationInput =
        sortKey === "sku" ? { sku: dir } : sortKey === "name" ? { name: dir } : { updated_at: dir };
    return [primary, { id: "asc" }];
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
        sku: string;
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
        const list = stockByRm.get(s.item_id) ?? [];
        list.push(s);
        stockByRm.set(s.item_id, list);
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
            sku: rm.sku,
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

/**
 * "Belum SO bulan ini" (rm-stock BR8): for items without a row in the period month, the latest
 * earlier physical total per location and condition, and the newest month among those rows.
 * One query per page (D09). An item whose earlier total is 0 gets no entry.
 */
async function loadLastBalances(
    itemIds: string[],
    periodMonth: Date,
    locationFilter: Prisma.Sql,
): Promise<Map<string, NonNullable<ResponseRMStockDTO["last_balance"]>>> {
    if (itemIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<{ item_id: string; period_month: string; physical_qty: Prisma.Decimal }[]>`
        SELECT latest.item_id, to_char(MAX(latest.period_month), 'YYYY-MM') AS period_month, SUM(latest.qty) AS physical_qty
        FROM (
            SELECT DISTINCT ON (item_id, location_id, stock_condition) item_id, qty, period_month
            FROM item_stocks
            WHERE period_month < ${periodMonth}
              AND item_id IN (${Prisma.join(itemIds)})
              ${locationFilter}
            ORDER BY item_id, location_id, stock_condition, period_month DESC
        ) AS latest
        GROUP BY latest.item_id
    `;
    return new Map(rows
        .filter((row) => Number(row.physical_qty) !== 0)
        .map((row) => [row.item_id, { period_month: row.period_month, physical_qty: Number(row.physical_qty) }]));
}

export const list = async (
    query: QueryRMStockDTO,
): Promise<PaginatedResponse<ResponseRMStockDTO, QueryRMStockDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const rmWhere = rmViewWhere(query.search);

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
        const withCondition = await prisma.$queryRaw<{ item_id: string }[]>`
            SELECT DISTINCT item_id
            FROM item_stocks
            WHERE period_month = ${periodMonth}
              AND stock_condition = ${query.stock_condition}::"StockCondition"
              ${locationFilter}
              AND qty > 0
        `;
        rmWhere.id = { in: withCondition.map((s) => s.item_id) };
    } else if (resolvedLocationId) {
        const itemIdsAtLocation = await prisma.itemStock.findMany({
            where: { location_id: resolvedLocationId },
            select: { item_id: true },
            distinct: ["item_id"],
        });
        rmWhere.id = { in: itemIdsAtLocation.map((s) => s.item_id) };
    }

    const [rawMaterials, total] = await Promise.all([
        prisma.item.findMany({
            where: rmWhere,
            orderBy: itemOrderBy(query.sortBy, query.sortOrder, "updated_at"),
            skip,
            take,
            select: {
                id: true,
                slug: true,
                sku: true,
                name: true,
                updated_at: true,
            },
        }),
        prisma.item.count({ where: rmWhere }),
    ]);

    const rmIds = rawMaterials.map((rm) => rm.id);
    let stocks: StockRow[] = [];

    if (rmIds.length > 0) {
        // The exact period month only, the same month rule as the forecast stock (`loadOperationalRmStock`).
        const raw = await prisma.$queryRaw<{ item_id: string; location_id: string; stock_condition: RMStockCondition; qty: Prisma.Decimal; updated_at: Date }[]>`
            SELECT item_id, location_id, stock_condition, qty, updated_at
            FROM item_stocks
            WHERE period_month = ${periodMonth}
              AND item_id IN (${Prisma.join(rmIds)})
              ${locationFilter}
        `;
        stocks = raw.map((r) => ({ ...r, qty: Number(r.qty) }));
    }
    const counted = new Set(stocks.map((s) => s.item_id));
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

    const rmWhere = rmViewWhere(query.search);

    // Validate the range before any query (S09 resource limit).
    const months = summaryMonths(query);

    const [rawMaterials, total] = await Promise.all([
        prisma.item.findMany({
            where: rmWhere,
            orderBy: itemOrderBy(query.sortBy, query.sortOrder, "sku"),
            skip,
            take,
            select: { id: true, slug: true, sku: true, name: true },
        }),
        prisma.item.count({ where: rmWhere }),
    ]);
    const rmIds = rawMaterials.map((r) => r.id);

    // One read for every month of the range (D09); rows are grouped by month below.
    type SummaryStockRow = { item_id: string; location_id: string; stock_condition: RMStockCondition; period_month: Date; qty: Prisma.Decimal };
    const [rows, qcIds] = await Promise.all([
        rmIds.length === 0
            ? Promise.resolve([] as SummaryStockRow[])
            : prisma.$queryRaw<SummaryStockRow[]>`
                  SELECT item_id, location_id, stock_condition, period_month, qty
                  FROM item_stocks
                  WHERE period_month IN (${Prisma.join(months)}) AND item_id IN (${Prisma.join(rmIds)})
              `,
        qcWarehouseIds(),
    ]);

    const monthIndex = new Map(months.map((m, i) => [m.getTime(), i]));
    const balancesByRm = months.map(() => new Map<string, ConditionBalances>());
    for (const r of rows) {
        const map = balancesByRm[monthIndex.get(r.period_month.getTime()) ?? -1];
        if (!map) continue;
        const balances = map.get(r.item_id) ?? emptyBalances();
        addBalance(balances, r.stock_condition, Number(r.qty), !qcIds.has(r.location_id));
        map.set(r.item_id, balances);
    }

    const items: ResponseRMStockSummaryDTO[] = rawMaterials.map((rm) => ({
        slug: rm.slug,
        sku: rm.sku,
        name: rm.name,
        months: months.map((m, i) => {
            const balances = balancesByRm[i]!.get(rm.id) ?? emptyBalances();
            return { period_month: formatPeriodMonth(m), total_qty: balances.physical_qty, ...balances };
        }),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};

// Idempotency scope per actor (contract §4): the same key from another actor is a new request.
const ADJUST_SCOPE = "RM_STOCK_ADJUST";

type AdjustActor = Pick<RequestUser, "id" | "email">;
type ReplayClient = Pick<Prisma.TransactionClient, "stockMovement" | "item" | "warehouse">;

const RM_NOT_FOUND = "RM tidak ditemukan / sudah dihapus";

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
        client.item.findUnique({ where: { id: movement.item_id ?? movement.entity_id }, select: { name: true } }),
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
            // Canonical slug first, then the RM legacy slug (IM18, IM21); the state is checked after the item lock.
            const itemId = await resolveItemId(tx, data.rm_slug, "RM");
            if (!itemId) throw itemNotFound(RM_NOT_FOUND);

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
            // The item lock (level 3, N3) serializes identical requests and fixes the roles read below (IM4).
            const locked = (await lockItems(tx, [itemId])).get(itemId);
            if (!locked || locked.deleted_at !== null || !locked.rm_role) throw itemNotFound(RM_NOT_FOUND);
            // Check the replay again before the balance check (review r1 F3).
            const concurrent = await findAdjustReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return concurrent;
            const rm = await tx.item.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, name: true } });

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
