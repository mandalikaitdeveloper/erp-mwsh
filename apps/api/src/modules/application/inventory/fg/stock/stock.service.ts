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
import {
    integrationManagedLocationError, lockOutletsForStockWrite, lockStockWarehouse, postStockEntries, stockRequestHash,
} from "../../../../../lib/stock-ledger.js";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
import type {
    QueryFGStockDTO,
    QueryFGStockSummaryDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "./stock.schema.js";

type FGWithStock = ResponseFGStockDTO;

type ConditionBalances = Pick<ResponseFGStockDTO, "good_qty" | "hold_qty" | "reject_qty" | "physical_qty" | "available_qty">;

// Balance of one item, location, and condition in the period month (item_stocks, IM8).
type StockRow = {
    item_id: string;
    location_id: string;
    stock_condition: StockCondition;
    qty: number;
    updated_at: Date;
};

const emptyBalances = (): ConditionBalances => ({ good_qty: 0, hold_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0 });

// physical = GOOD + HOLD + REJECT. available = GOOD outside QC_INCOMING warehouses (contract §3).
// AC13: HOLD of a dual-role item (or of a role item in QC, IM10) has its own column, never REJECT.
function addBalance(target: ConditionBalances, condition: StockCondition, qty: number, operational: boolean): void {
    if (condition === "GOOD") {
        target.good_qty += qty;
        if (operational) target.available_qty += qty;
    } else if (condition === "HOLD") {
        target.hold_qty += qty;
    } else {
        target.reject_qty += qty;
    }
    target.physical_qty += qty;
}

// The FG view lists items with an active FG role (IM2), outside Trash; search on SKU and name (IM1b).
function fgViewWhere(search: string | undefined): Prisma.ItemWhereInput {
    return {
        deleted_at: null,
        fg_detail: { is: { removed_at: null } },
        ...(search && {
            OR: [
                { sku: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
            ],
        }),
    };
}

async function qcWarehouseIds(): Promise<Set<string>> {
    const rows = await prisma.warehouse.findMany({ where: { stock_role: "QC_INCOMING" }, select: { id: true } });
    return new Set(rows.map((row) => row.id));
}

/**
 * "Belum SO bulan ini" (rm-stock BR8): for items without a row in the period month, the latest
 * earlier physical total per location and condition, and the newest month among those rows.
 * One query per page (D09). An item whose earlier total is 0 gets no entry.
 */
async function loadLastBalances(
    itemIds: string[],
    periodMonth: Date,
    locationFilter: Prisma.Sql,
): Promise<Map<string, NonNullable<ResponseFGStockDTO["last_balance"]>>> {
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
function summaryMonths(query: QueryFGStockSummaryDTO): Date[] {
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
    fgs: {
        id: string;
        slug: string;
        sku: string;
        name: string;
        updated_at: Date;
    }[],
    stocks: StockRow[],
    locationMap: Map<string, { code: string; name: string }>,
    qcIds: Set<string>,
    locationFilter?: string,
): FGWithStock[] => {
    const stockByFg = new Map<string, StockRow[]>();
    for (const s of stocks) {
        const list = stockByFg.get(s.item_id) ?? [];
        list.push(s);
        stockByFg.set(s.item_id, list);
    }

    return fgs.map((fg) => {
        const fgStocks = stockByFg.get(fg.id) ?? [];
        const filtered = locationFilter
            ? fgStocks.filter((s) => s.location_id === locationFilter)
            : fgStocks;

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
            slug: fg.slug,
            sku: fg.sku,
            name: fg.name,
            total: totals.physical_qty,
            ...totals,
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

type StockSortKey = "updated_at" | "sku" | "name";

// Whitelisted sort column (D05) with the id as a stable tie-breaker for paging.
function itemOrderBy(key: string | undefined, order: string | undefined, fallback: StockSortKey): Prisma.ItemOrderByWithRelationInput[] {
    const dir = order === "asc" ? "asc" : "desc";
    const sortKey: StockSortKey = key === "sku" || key === "name" || key === "updated_at" ? key : fallback;
    const primary: Prisma.ItemOrderByWithRelationInput =
        sortKey === "sku" ? { sku: dir } : sortKey === "name" ? { name: dir } : { updated_at: dir };
    return [primary, { id: "asc" }];
}

export const list = async (
    query: QueryFGStockDTO,
): Promise<PaginatedResponse<ResponseFGStockDTO, QueryFGStockDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const fgWhere = fgViewWhere(query.search);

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

    const periodMonth = query.period_month
        ? parsePeriodMonth(query.period_month)
        : currentPeriodMonth();
    const locationFilter = resolvedLocationId
        ? Prisma.sql`AND location_id = ${resolvedLocationId}`
        : Prisma.empty;

    if (query.stock_condition) {
        // Items with a nonzero balance of the exact month in the filtered condition (BR19: negative GOOD included); totals still show every condition.
        const withCondition = await prisma.$queryRaw<{ item_id: string }[]>`
            SELECT DISTINCT item_id
            FROM item_stocks
            WHERE period_month = ${periodMonth}
              AND stock_condition = ${query.stock_condition}::"StockCondition"
              ${locationFilter}
              AND qty <> 0
        `;
        fgWhere.id = { in: withCondition.map((s) => s.item_id) };
    } else if (resolvedLocationId) {
        const itemIdsAtLocation = await prisma.itemStock.findMany({
            where: { location_id: resolvedLocationId },
            select: { item_id: true },
            distinct: ["item_id"],
        });
        fgWhere.id = { in: itemIdsAtLocation.map((s) => s.item_id) };
    }

    const orderBy = itemOrderBy(query.sortBy, query.sortOrder, "updated_at");

    const [finishGoods, total] = await Promise.all([
        prisma.item.findMany({
            where: fgWhere,
            orderBy,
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
        prisma.item.count({ where: fgWhere }),
    ]);

    const fgIds = finishGoods.map((fg) => fg.id);
    let stocks: StockRow[] = [];
    if (fgIds.length > 0) {
        // The exact period month only (rm-stock BR10), the same month rule as the RM stock list.
        const raw = await prisma.$queryRaw<Array<Omit<StockRow, "qty"> & { qty: Prisma.Decimal }>>`
            SELECT item_id, location_id, stock_condition, qty, updated_at
            FROM item_stocks
            WHERE period_month = ${periodMonth}
              AND item_id IN (${Prisma.join(fgIds)})
              ${locationFilter}
        `;
        stocks = raw.map((row) => ({ ...row, qty: Number(row.qty) }));
    }
    const counted = new Set(stocks.map((s) => s.item_id));
    const lastBalances = await loadLastBalances(fgIds.filter((id) => !counted.has(id)), periodMonth, locationFilter);

    const locIds = new Set(stocks.map((s) => s.location_id));
    const [[warehouses, outlets], qcIds] = await Promise.all([
        locIds.size > 0
            ? Promise.all([
                  prisma.warehouse.findMany({
                      where: { id: { in: [...locIds] }, deleted_at: null },
                      select: { id: true, slug: true, name: true },
                  }),
                  prisma.outlet.findMany({
                      where: { id: { in: [...locIds] }, deleted_at: null },
                      select: { id: true, code: true, name: true },
                  }),
              ])
            : Promise.resolve([[], []] as const),
        qcWarehouseIds(),
    ]);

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
            qcIds,
            resolvedLocationId,
        ).map((item, index) => ({ ...item, last_balance: lastBalances.get(finishGoods[index]!.id) ?? null })),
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

    const fgWhere = fgViewWhere(query.search);

    // Validate the range before any query (S09 resource limit).
    const months = summaryMonths(query);

    const [finishGoods, total] = await Promise.all([
        prisma.item.findMany({
            where: fgWhere,
            orderBy: itemOrderBy(query.sortBy, query.sortOrder, "sku"),
            skip,
            take,
            select: { id: true, slug: true, sku: true, name: true },
        }),
        prisma.item.count({ where: fgWhere }),
    ]);
    const fgIds = finishGoods.map((f) => f.id);

    // One read for every month of the range (D09); rows are grouped by month below.
    type SummaryStockRow = { item_id: string; location_id: string; stock_condition: StockCondition; period_month: Date; qty: Prisma.Decimal };
    const [rows, qcIds] = await Promise.all([
        fgIds.length === 0
            ? Promise.resolve([] as SummaryStockRow[])
            : prisma.$queryRaw<SummaryStockRow[]>`
                  SELECT item_id, location_id, stock_condition, period_month, qty
                  FROM item_stocks
                  WHERE period_month IN (${Prisma.join(months)}) AND item_id IN (${Prisma.join(fgIds)})
              `,
        qcWarehouseIds(),
    ]);

    const monthIndex = new Map(months.map((m, i) => [m.getTime(), i]));
    const balancesByFg = months.map(() => new Map<string, ConditionBalances>());
    for (const r of rows) {
        const map = balancesByFg[monthIndex.get(r.period_month.getTime()) ?? -1];
        if (!map) continue;
        const balances = map.get(r.item_id) ?? emptyBalances();
        addBalance(balances, r.stock_condition, Number(r.qty), !qcIds.has(r.location_id));
        map.set(r.item_id, balances);
    }

    const items: ResponseFGStockSummaryDTO[] = finishGoods.map((fg) => ({
        slug: fg.slug,
        sku: fg.sku,
        name: fg.name,
        months: months.map((m, i) => {
            const balances = balancesByFg[i]!.get(fg.id) ?? emptyBalances();
            return { period_month: formatPeriodMonth(m), total_qty: balances.physical_qty, ...balances };
        }),
    }));

    return { items, total, page: Number(query.page ?? 1), take, query };
};

// Idempotency scope per actor (contract §4): the same key from another actor is a new request.
const ADJUST_SCOPE = "FG_STOCK_ADJUST";

type AdjustActor = Pick<RequestUser, "id" | "email">;
type ReplayClient = Pick<Prisma.TransactionClient, "stockMovement" | "item" | "warehouse" | "outlet">;

const FG_NOT_FOUND = "FG tidak ditemukan / sudah dihapus";

const adjustRequestHash = (data: RequestAdjustFGStockDTO): string =>
    stockRequestHash({
        fg_slug: data.fg_slug,
        location_slug: data.location_slug,
        period_month: data.period_month ?? null,
        mode: data.mode,
        qty: data.qty,
        reason: data.reason,
    });

// Returns the first result for an identical retry; a different payload on the same key is a conflict.
async function findAdjustReplay(
    client: ReplayClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseFGStockAdjustDTO | null> {
    const movement = await client.stockMovement.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
    });
    if (!movement) return null;
    if (movement.request_hash !== requestHash) {
        throw new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
    }
    const [item, wh, outlet] = await Promise.all([
        client.item.findUnique({ where: { id: movement.item_id ?? movement.entity_id }, select: { sku: true } }),
        client.warehouse.findUnique({ where: { id: movement.location_id }, select: { slug: true } }),
        client.outlet.findUnique({ where: { id: movement.location_id }, select: { code: true } }),
    ]);
    return {
        fg_sku: item?.sku ?? "",
        location_code: wh?.slug ?? outlet?.code ?? "",
        period_month: formatPeriodMonth(movement.period_month),
        qty: Number(movement.qty_after),
        qty_before: Number(movement.qty_before),
        movement_id: movement.id,
        replayed: true,
    };
}

export const adjust = async (
    data: RequestAdjustFGStockDTO,
    actor: AdjustActor,
): Promise<ResponseFGStockAdjustDTO> => {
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
            // Canonical slug first, then the FG legacy slug (IM18, IM21); the state is checked after the item lock.
            const itemId = await resolveItemId(tx, data.fg_slug, "FG");
            if (!itemId) throw itemNotFound(FG_NOT_FOUND);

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
            if (!wh) {
                // Plan 2 N10: outlet share lock, then the replay check, then the guard, so a retry never gets 409.
                const owners = await lockOutletsForStockWrite(tx, [locationId]);
                if (owners.get(locationId)) {
                    const replay = await findAdjustReplay(tx, scope, data.idempotency_key, requestHash);
                    if (replay) return replay;
                    throw integrationManagedLocationError();
                }
            }
            if (wh) {
                // Lock order (lib/stock-ledger.ts): warehouse share lock, then the role committed at lock time (review r1 F2).
                const role = await lockStockWarehouse(tx, wh.id);
                if (role === null) throw new NotFoundError("Lokasi tidak ditemukan");
                if (role === "QC_INCOMING") {
                    throw new BadRequestError(
                        "Saldo gudang QC_INCOMING hanya berubah melalui dokumen QC",
                        "WAREHOUSE_STOCK_ROLE_INVALID",
                    );
                }
            }
            // The item lock (level 3, N3) serializes identical requests and fixes the roles read below (IM4).
            const fg = (await lockItems(tx, [itemId])).get(itemId);
            if (!fg || fg.deleted_at !== null || !fg.fg_role) throw itemNotFound(FG_NOT_FOUND);
            // Check the replay again before the balance check (review r1 F3).
            const concurrent = await findAdjustReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return concurrent;
            const { sku } = await tx.item.findUniqueOrThrow({ where: { id: itemId }, select: { sku: true } });

            // Generic adjustment targets GOOD only; HOLD and REJECT keep their balances.
            const [posting] = await postStockEntries(
                tx,
                [{
                    entity_type: "FG",
                    entity_id: fg.id,
                    location_id: locationId,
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
                fg_sku: sku,
                location_code: locationCode,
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
