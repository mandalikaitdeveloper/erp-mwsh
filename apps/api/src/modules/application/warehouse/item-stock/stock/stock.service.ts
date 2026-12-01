import { randomUUID } from "node:crypto";
import { Prisma, type ItemType } from "@prisma/client";
import { periodMonthDiff } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { postItemStockEntries, lockItemStockItems, lockItemStockWarehouse } from "../../../../../lib/item-stock-ledger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { assertReportSize, REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS } from "../../../../../lib/table-report.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { ReportCellDTO, ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { formatPeriodMonth, resolvePeriodMonth } from "../../stock/stock.utils.js";
import type {
    QueryItemStockDTO,
    QueryItemStockSummaryDTO,
    RequestItemStockReportDTO,
    RequestItemStockSummaryReportDTO,
    ResponseItemStockDTO,
    ResponseItemStockLocationsDTO,
    ResponseItemStockSummaryDTO,
} from "./stock.schema.js";
import { ITEM_STOCK_SUMMARY_MAX_MONTHS, ITEM_STOCK_SUMMARY_REPORT_FIELDS } from "./stock.schema.js";
import {
    REPORT_ID_BATCH,
    daftarColumns,
    locationColumnKey,
    locationsOf,
    monthKeysOf,
    periodColumnKey,
    reportTable,
    summaryColumns,
} from "./stock-report.shared.js";
import {
    adjustRequestHash,
    adjustScope,
    assertAdjustPeriod,
    findAdjustReplay,
    type AdjustBody,
    type AdjustOutcome,
} from "./stock-write.shared.js";
import {
    countItemStock,
    countItemStockSummary,
    readItemStockLastBalances,
    readItemStockMonths,
    readItemStockPage,
    readItemStockPageBalances,
    readItemStockSummaryPage,
    type ItemStockBalanceFilter,
    type ItemStockMonthRow,
    type ItemStockPageBalanceRow,
    type ItemStockReadClient,
} from "./stock-read.shared.js";

// Item stock reads (docs/modules/warehouse/item-stock/api.md, BR7, BR10, BR20, BR35, BR40). They read only the item
// stock tables and the Warehouse table (BR21). Every money-like value is a Prisma.Decimal until the response (D07).

const toNumber = (text: string): number => new Prisma.Decimal(text).toNumber();

// The Daftar and Ringkasan views use the Asia/Jakarta month when the request has no month (api.md → Request rules).
const monthOf = (value: string | undefined): Date => resolvePeriodMonth(value);

const filterOf = (query: QueryItemStockDTO): ItemStockBalanceFilter => ({
    locationSlug: query.location_slug,
    condition: query.stock_condition,
});

type BalanceTotals = { good: Prisma.Decimal; hold: Prisma.Decimal; reject: Prisma.Decimal };

// Groups the page balances by item. The item totals are sums of its Warehouse rows.
const groupByItem = (rows: ItemStockPageBalanceRow[]): Map<string, ItemStockPageBalanceRow[]> => {
    const grouped = new Map<string, ItemStockPageBalanceRow[]>();
    for (const row of rows) {
        const list = grouped.get(row.item_id) ?? [];
        list.push(row);
        grouped.set(row.item_id, list);
    }
    return grouped;
};

const totalsOf = (row: ItemStockPageBalanceRow): BalanceTotals => ({
    good: new Prisma.Decimal(row.good_txt),
    hold: new Prisma.Decimal(row.hold_txt),
    reject: new Prisma.Decimal(row.reject_txt),
});

const sumBalances = (rows: ItemStockPageBalanceRow[]): BalanceTotals => rows.reduce<BalanceTotals>(
    (sum, row) => {
        const next = totalsOf(row);
        return { good: sum.good.plus(next.good), hold: sum.hold.plus(next.hold), reject: sum.reject.plus(next.reject) };
    },
    { good: new Prisma.Decimal(0), hold: new Prisma.Decimal(0), reject: new Prisma.Decimal(0) },
);

const totalOf = (totals: BalanceTotals): Prisma.Decimal => totals.good.plus(totals.hold).plus(totals.reject);

const bodyOf = (totals: BalanceTotals) => ({
    good_qty: totals.good.toNumber(),
    hold_qty: totals.hold.toNumber(),
    reject_qty: totals.reject.toNumber(),
    total_qty: totalOf(totals).toNumber(),
});

// The client parameter defaults to the module client (A05 parameter injection). Tests pass a counting client (D09).
export async function list(itemType: ItemType, query: QueryItemStockDTO, db: ItemStockReadClient = prisma): Promise<ResponseItemStockDTO> {
    const period = monthOf(query.period_month);
    const filter = filterOf(query);
    const scope = { itemType, period, search: query.search, filter };
    const { skip } = GetPagination(query.page, query.take);

    const [pageRows, total] = await Promise.all([
        readItemStockPage(db, { ...scope, sortBy: query.sortBy, sortOrder: query.sortOrder, skip, take: query.take }),
        countItemStock(db, scope),
    ]);
    const itemIds = pageRows.map((row) => row.item_id);
    const [balanceRows, lastRows] = await Promise.all([
        readItemStockPageBalances(db, period, itemIds, filter),
        readItemStockLastBalances(db, period, itemIds),
    ]);

    const balancesByItem = groupByItem(balanceRows);
    const lastByItem = new Map(lastRows.map((row) => [row.item_id, row]));
    const items = pageRows.map((item) => {
        const rows = balancesByItem.get(item.item_id) ?? [];
        const last = lastByItem.get(item.item_id);
        const lastBalance = last && !last.has_period_row && last.prev_period && last.prev_total_txt !== null
            ? { period_month: formatPeriodMonth(last.prev_period), total_qty: toNumber(last.prev_total_txt) }
            : null;
        return {
            item_id: item.item_id,
            sku: item.sku,
            name: item.name,
            balances: rows.map((row) => ({ location_slug: row.location_slug, ...bodyOf(totalsOf(row)) })),
            ...bodyOf(sumBalances(rows)),
            last_balance: lastBalance,
        };
    });

    // The Warehouses that have stock on the page, in name order (api.md → Response shapes).
    const locations = locationsOf(balanceRows);

    return {
        items,
        locations,
        period_month: formatPeriodMonth(period),
        total,
        page: query.page,
        take: query.take,
    };
}

/**
 * Ringkasan: the page of live items of one type, with one cell per month of the range (BR7, BR10).
 * A missing month takes the other month of the range, or the current month when neither is given.
 * @throws ValidationError when the range ends before it starts, or spans more than ITEM_STOCK_SUMMARY_MAX_MONTHS months.
 */
export async function summary(itemType: ItemType, query: QueryItemStockSummaryDTO, db: ItemStockReadClient = prisma): Promise<ResponseItemStockSummaryDTO> {
    // A missing month takes the other month of the range, or the current month when neither is given.
    const from = monthOf(query.period_month ?? query.period_month_to);
    const to = monthOf(query.period_month_to ?? query.period_month);
    const months = periodMonthDiff(formatPeriodMonth(from), formatPeriodMonth(to)) + 1;
    if (months < 1) {
        throw new ValidationError("Bulan akhir tidak boleh sebelum bulan awal", [{ path: ["period_month_to"], message: "Bulan akhir tidak boleh sebelum bulan awal" }]);
    }
    if (months > ITEM_STOCK_SUMMARY_MAX_MONTHS) {
        const message = `Rentang bulan maksimal ${ITEM_STOCK_SUMMARY_MAX_MONTHS} bulan`;
        throw new ValidationError(message, [{ path: ["period_month_to"], message }]);
    }
    const { skip } = GetPagination(query.page, query.take);
    const search = query.search;

    const [pageRows, total] = await Promise.all([
        readItemStockSummaryPage(db, { itemType, search, sortBy: query.sortBy, sortOrder: query.sortOrder, skip, take: query.take }),
        countItemStockSummary(db, itemType, search),
    ]);
    const monthRows = await readItemStockMonths(db, from, to, pageRows.map((row) => row.item_id));

    const monthKeys = monthKeysOf(from, months);
    const monthsByItem = new Map<string, Map<string, ItemStockMonthRow>>();
    for (const row of monthRows) {
        const byMonth = monthsByItem.get(row.item_id) ?? new Map<string, ItemStockMonthRow>();
        byMonth.set(formatPeriodMonth(row.period_month), row);
        monthsByItem.set(row.item_id, byMonth);
    }

    return {
        items: pageRows.map((item) => {
            const byMonth = monthsByItem.get(item.item_id);
            return {
                item_id: item.item_id,
                sku: item.sku,
                name: item.name,
                months: monthKeys.map((period_month) => {
                    const row = byMonth?.get(period_month);
                    return {
                        period_month,
                        total_qty: row ? toNumber(row.total_txt) : 0,
                        available_qty: row ? toNumber(row.available_txt) : 0,
                        good_qty: row ? toNumber(row.good_txt) : 0,
                        hold_qty: row ? toNumber(row.hold_txt) : 0,
                        reject_qty: row ? toNumber(row.reject_txt) : 0,
                    };
                }),
            };
        }),
        period_month: formatPeriodMonth(from),
        period_month_to: formatPeriodMonth(to),
        total,
        page: query.page,
        take: query.take,
    };
}

// S22, D10: the most live STANDARD Warehouses the lookup holds. Over the bound it refuses; a cut list would hide Warehouses.
export const ITEM_STOCK_LOCATIONS_MAX = 500;

/**
 * Live STANDARD Warehouses for the filter, the panels, and the import page (api.md → Endpoints).
 * @throws BadRequestError with code STOCK_LOCATIONS_TOO_MANY when more than ITEM_STOCK_LOCATIONS_MAX Warehouses are live.
 */
export async function locations(): Promise<ResponseItemStockLocationsDTO> {
    // One row more than the bound proves the bound is passed (take has a hard maximum, D10).
    const rows = await prisma.warehouse.findMany({
        where: { deleted_at: null, stock_role: "STANDARD" },
        select: { slug: true, name: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: ITEM_STOCK_LOCATIONS_MAX + 1,
    });
    if (rows.length > ITEM_STOCK_LOCATIONS_MAX) {
        throw new BadRequestError(`Gudang lebih dari ${ITEM_STOCK_LOCATIONS_MAX}, daftar lokasi tidak dapat ditampilkan`, "STOCK_LOCATIONS_TOO_MANY");
    }
    return { locations: rows };
}

// Reports (BR36): every row of the view, as the screen filters it. Each report runs in one read-only RepeatableRead
// transaction (C05). The count runs first, so an over-cap view is refused before any row is read (S18).
// The batched readers take chunks of REPORT_ID_BATCH ids, never one statement per row (D09).
const REPORT_TX = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: REPORT_TX_MAX_WAIT_MS,
    timeout: REPORT_TX_TIMEOUT_MS,
};

const SUMMARY_TEXT_FIELD = {
    total: "total_txt",
    available: "available_txt",
    good: "good_txt",
    hold: "hold_txt",
    reject: "reject_txt",
} as const;

export async function reportDaftar(itemType: ItemType, request: RequestItemStockReportDTO): Promise<ResponseTableReportDTO> {
    const query = request.query ?? {};
    const period = monthOf(query.period_month);
    const filter: ItemStockBalanceFilter = { locationSlug: query.location_slug, condition: query.stock_condition };
    const scope = { itemType, period, search: query.search, filter };
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const total = await countItemStock(tx, scope);
        assertReportSize(total);
        const itemRows = await readItemStockPage(tx, {
            ...scope,
            sortBy: query.sortBy ?? "sku",
            sortOrder: query.sortOrder ?? "asc",
            skip: 0,
            take: total,
        });
        const balanceRows = (await Promise.all(
            chunk(itemRows.map((row) => row.item_id), REPORT_ID_BATCH).map((ids) => readItemStockPageBalances(tx, period, ids, filter)),
        )).flat();
        const balancesByItem = groupByItem(balanceRows);
        const showHold = balanceRows.some((row) => new Prisma.Decimal(row.hold_txt).gt(0));
        const columns = daftarColumns(request.columns, locationsOf(balanceRows), { showHold });
        const rows = itemRows.map((item) => {
            const rowBalances = balancesByItem.get(item.item_id) ?? [];
            const values: Record<string, ReportCellDTO> = { sku: item.sku, name: item.name, ...bodyOf(sumBalances(rowBalances)) };
            for (const row of rowBalances) values[locationColumnKey(row.location_slug)] = bodyOf(totalsOf(row)).total_qty;
            return Object.fromEntries(columns.map((column) => [column.key, values[column.key] ?? 0]));
        });
        return reportTable(`Stok item ${itemType}`, columns, rows);
    }, REPORT_TX);
}

export async function reportRingkasan(itemType: ItemType, request: RequestItemStockSummaryReportDTO): Promise<ResponseTableReportDTO> {
    const query = request.query ?? {};
    // A missing month takes the other month of the range, as the Ringkasan screen does. The schema checks the range.
    const from = monthOf(query.period_month ?? query.period_month_to);
    const to = monthOf(query.period_month_to ?? query.period_month);
    const keys = monthKeysOf(from, periodMonthDiff(formatPeriodMonth(from), formatPeriodMonth(to)) + 1);
    const search = query.search;
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const total = await countItemStockSummary(tx, itemType, search);
        assertReportSize(total);
        const itemRows = await readItemStockSummaryPage(tx, {
            itemType,
            search,
            sortBy: query.sortBy ?? "sku",
            sortOrder: query.sortOrder ?? "asc",
            skip: 0,
            take: total,
        });
        const monthRows = (await Promise.all(
            chunk(itemRows.map((row) => row.item_id), REPORT_ID_BATCH).map((ids) => readItemStockMonths(tx, from, to, ids)),
        )).flat();
        const monthsByItem = new Map<string, Map<string, ItemStockMonthRow>>();
        for (const row of monthRows) {
            const byMonth = monthsByItem.get(row.item_id) ?? new Map<string, ItemStockMonthRow>();
            byMonth.set(formatPeriodMonth(row.period_month), row);
            monthsByItem.set(row.item_id, byMonth);
        }
        const showHold = monthRows.some((row) => new Prisma.Decimal(row.hold_txt).gt(0));
        const columns = summaryColumns(request.columns, keys, { showHold });
        const rows = itemRows.map((item) => {
            const byMonth = monthsByItem.get(item.item_id);
            const values: Record<string, ReportCellDTO> = { sku: item.sku, name: item.name };
            for (const key of keys) {
                const row = byMonth?.get(key);
                for (const field of ITEM_STOCK_SUMMARY_REPORT_FIELDS) {
                    values[periodColumnKey(key, field)] = row ? toNumber(row[SUMMARY_TEXT_FIELD[field]]) : 0;
                }
            }
            return Object.fromEntries(columns.map((column) => [column.key, values[column.key] ?? 0]));
        });
        return reportTable(`Stok item ${itemType} Ringkasan`, columns, rows);
    }, REPORT_TX);
}

// Waits for a lock held by another posting, so the limit is the lock wait, not the default 2 s (flow.md → Lock order).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

// Adjust: one IN or OUT of GOOD for one item at one Warehouse (api.md → Adjust body, BR2–BR5, BR9, BR14, BR27).
// The lock order is the Warehouse FOR SHARE, then the item FOR UPDATE (flow.md → Lock order). Every check after
// the locks reads the committed rows (L354). The posting goes through the item ledger (BR4).
export async function adjust(itemType: ItemType, body: AdjustBody, actor: { id: string; email: string }): Promise<AdjustOutcome> {
    const key = body.idempotency_key.toLowerCase();
    const scope = adjustScope(actor.id);
    const requestHash = adjustRequestHash(itemType, body);
    // The replay lookup runs before the month and balance checks (api.md → Behavior rules).
    const replay = await findAdjustReplay(prisma, scope, key, requestHash);
    if (replay) return replay;

    // The sign comes from mode. A zero, negative, or non-finite qty would flip or void the posted delta.
    if (!Number.isFinite(body.qty) || body.qty <= 0) throw new BadRequestError("Jumlah stok tidak valid", "STOCK_QTY_INVALID");
    const period = resolvePeriodMonth(body.period_month);
    assertAdjustPeriod(period);

    try {
        return await prisma.$transaction(async (tx) => {
            const place = await tx.warehouse.findUnique({ where: { slug: body.location_slug }, select: { id: true } });
            if (!place) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
            const warehouse = await lockItemStockWarehouse(tx, place.id);
            const [item] = await lockItemStockItems(tx, [body.item_id]);
            // The locks wait for an identical posting that holds them. Its committed key answers first, before the
            // state guards, so a retry still gets the first result after an item or Warehouse went to Trash (S11).
            const concurrent = await findAdjustReplay(tx, scope, key, requestHash);
            if (concurrent) return concurrent;

            if (!warehouse) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
            // Only a live STANDARD Warehouse takes item stock: not the QC Warehouse, not "Dalam Perjalanan" (BR14, BR15).
            if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") {
                throw new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
            }
            if (!item || item.deleted_at || item.type !== itemType) {
                throw new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
            }
            const { sku } = await tx.item.findUniqueOrThrow({ where: { id: item.id }, select: { sku: true } });

            const [posting] = await postItemStockEntries(
                tx,
                [{
                    item_id: item.id,
                    item_type: itemType,
                    warehouse_id: place.id,
                    // Adjust posts GOOD only (BR2): the body has no condition field.
                    stock_condition: "GOOD",
                    period_month: period,
                    delta: body.mode === "IN" ? body.qty : -body.qty,
                    idempotency_key: key,
                }],
                {
                    posting_group_id: randomUUID(),
                    actor: actor.email,
                    reason: body.reason,
                    idempotency: { scope, request_hash: requestHash },
                },
            );

            return {
                data: {
                    movement: {
                        id: posting!.movement_id,
                        item_id: item.id,
                        location_slug: body.location_slug,
                        period_month: body.period_month,
                        movement_type: body.mode,
                        qty: body.qty,
                        qty_before: posting!.qty_before.toNumber(),
                        qty_after: posting!.qty_after.toNumber(),
                    },
                    replayed: false,
                },
                item_sku: sku,
            };
        }, WRITE_TX);
    } catch (err) {
        if (err instanceof AppError) throw err;
        if (isPrismaUniqueError(err)) {
            // A concurrent identical request committed first: return its result.
            const concurrent = await findAdjustReplay(prisma, scope, key, requestHash);
            if (concurrent) return concurrent;
            throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
        }
        throw err;
    }
}
