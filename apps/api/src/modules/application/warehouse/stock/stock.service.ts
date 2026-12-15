import { randomUUID } from "node:crypto";
import { Prisma, type ItemType, type WarehouseStockRole } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { addPeriodMonths, currentPeriodMonth, periodMonthDiff } from "@erp/shared/lib/period-month";
import { AppError, BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { postItemStockEntries, lockItemStockItems, lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { assertReportSize } from "../../../../lib/table-report.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { ReportCellDTO, ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import {
    ITEM_STOCK_SUMMARY_MAX_MONTHS,
    type QueryItemStockCardDTO,
    type QueryItemStockDTO,
    type QueryItemStockLocationsDTO,
    type QueryItemStockSummaryDTO,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
    type ResponseItemStockCardDTO,
    type ResponseItemStockDTO,
    type ResponseItemStockLocationsDTO,
    type ResponseItemStockSummaryDTO,
    type ResponseItemStockSummaryItemDTO,
} from "./stock.schema.js";
import {
    assertDaftarColumnsFor,
    daftarColumns,
    locationColumnKey,
    locationsOf,
    reportTable,
    summaryColumns,
    summaryReportTitle,
    summaryReportValues,
} from "./stock-report.shared.js";
import {
    adjustRequestHash,
    adjustScope,
    findAdjustReplay,
    type AdjustBody,
    type AdjustOutcome,
} from "./stock-write.shared.js";
import {
    ITEM_STOCK_READ_TX as READ_TX,
    beginItemStockRead,
    countItemStock,
    countItemStockSummary,
    goodReservationOf,
    readItemStockAsOf,
    readItemStockCardItem,
    readItemStockCardLocations,
    readItemStockCardPage,
    readItemStockCardSummary,
    readItemStockLive,
    readItemStockPage,
    readItemStockPageBalances,
    readItemStockRange,
    readItemStockReportRows,
    readItemStockSummaryPage,
    type ItemStockBalanceFilter,
    type ItemStockItems,
    type ItemStockPageBalanceRow,
    type ItemStockPageRow,
    type ItemStockQtyRow,
    type ItemStockReadClient,
    type ItemStockSnapshotClient,
} from "./stock-read.shared.js";

// Item stock reads (docs/modules/warehouse/item-stock-live/api.md, README BR5, BR13; parent BR10, BR35, BR40). They
// read only the item stock tables and the Warehouse table (BR21). Daftar and its report show the live balance with
// no month. Every money-like value is a Prisma.Decimal until the response (D07).

const filterOf = (query: QueryItemStockDTO): ItemStockBalanceFilter => ({
    locationSlug: query.location_slug,
    condition: query.stock_condition,
});

// `reserved`, `available`, and `shortage` are the GOOD values of BR51. Each Warehouse row gives its own values and an item
// adds them, so Tersedia and Kurang never come from summed totals (N4). S7e (BR72): `rejectReserved` and `rejectAvailable`
// are the Dipesan and Sisa of REJECT, and `returnReserved` and `returnAvailable` those of RETURN.
type BalanceTotals = {
    good: Prisma.Decimal;
    hold: Prisma.Decimal;
    reject: Prisma.Decimal;
    return: Prisma.Decimal;
    reserved: Prisma.Decimal;
    available: Prisma.Decimal;
    shortage: Prisma.Decimal;
    rejectReserved: Prisma.Decimal;
    rejectAvailable: Prisma.Decimal;
    returnReserved: Prisma.Decimal;
    returnAvailable: Prisma.Decimal;
};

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

// S7e (BR72): REJECT and RETURN reserve and sell the same way as GOOD, so each uses the GOOD rule of BR51 (`goodReservationOf`).
const totalsOf = (row: ItemStockPageBalanceRow): BalanceTotals => {
    const reject = goodReservationOf(row.reject_txt, row.reject_reserved_txt, row.standard);
    const returned = goodReservationOf(row.return_txt, row.return_reserved_txt, row.standard);
    return {
        good: new Prisma.Decimal(row.good_txt),
        hold: new Prisma.Decimal(row.hold_txt),
        reject: new Prisma.Decimal(row.reject_txt),
        return: new Prisma.Decimal(row.return_txt),
        ...goodReservationOf(row.good_txt, row.reserved_txt, row.standard),
        rejectReserved: reject.reserved,
        rejectAvailable: reject.available,
        returnReserved: returned.reserved,
        returnAvailable: returned.available,
    };
};

const ZERO_TOTALS: BalanceTotals = {
    good: new Prisma.Decimal(0),
    hold: new Prisma.Decimal(0),
    reject: new Prisma.Decimal(0),
    return: new Prisma.Decimal(0),
    reserved: new Prisma.Decimal(0),
    available: new Prisma.Decimal(0),
    shortage: new Prisma.Decimal(0),
    rejectReserved: new Prisma.Decimal(0),
    rejectAvailable: new Prisma.Decimal(0),
    returnReserved: new Prisma.Decimal(0),
    returnAvailable: new Prisma.Decimal(0),
};

const addTotals = (sum: BalanceTotals, next: BalanceTotals): BalanceTotals => ({
    good: sum.good.plus(next.good),
    hold: sum.hold.plus(next.hold),
    reject: sum.reject.plus(next.reject),
    return: sum.return.plus(next.return),
    reserved: sum.reserved.plus(next.reserved),
    available: sum.available.plus(next.available),
    shortage: sum.shortage.plus(next.shortage),
    rejectReserved: sum.rejectReserved.plus(next.rejectReserved),
    rejectAvailable: sum.rejectAvailable.plus(next.rejectAvailable),
    returnReserved: sum.returnReserved.plus(next.returnReserved),
    returnAvailable: sum.returnAvailable.plus(next.returnAvailable),
});

const sumBalances = (rows: ItemStockPageBalanceRow[]): BalanceTotals => rows.reduce<BalanceTotals>(
    (sum, row) => addTotals(sum, totalsOf(row)),
    ZERO_TOTALS,
);

// BR66, BR75: Total is every condition on hand. RETURN and REJECT add to it, never to Tersedia.
const totalOf = (totals: BalanceTotals): Prisma.Decimal => totals.good.plus(totals.hold).plus(totals.reject).plus(totals.return);

const bodyOf = (totals: BalanceTotals) => ({
    good_qty: totals.good.toNumber(),
    good_reserved_qty: totals.reserved.toNumber(),
    good_available_qty: totals.available.toNumber(),
    good_shortage_qty: totals.shortage.toNumber(),
    hold_qty: totals.hold.toNumber(),
    reject_qty: totals.reject.toNumber(),
    reject_reserved_qty: totals.rejectReserved.toNumber(),
    reject_available_qty: totals.rejectAvailable.toNumber(),
    return_qty: totals.return.toNumber(),
    return_reserved_qty: totals.returnReserved.toNumber(),
    return_available_qty: totals.returnAvailable.toNumber(),
    total_qty: totalOf(totals).toNumber(),
});

// A read with more than one statement, and every report, runs in one RepeatableRead transaction (L389, C05, READ_TX).
// Every statement then sees one committed state, so a posting that commits during the read is fully in it or fully out.

/**
 * Daftar: the page of live items of one type with the live balance of each Warehouse (item-stock-live BR5).
 * The statement count is fixed: the page, the count, and one read of the page balances (D09). The three statements
 * run in one RepeatableRead transaction, so the page, the total, and the balances show one committed state (L389).
 * The client parameter defaults to the module client (A05 parameter injection). Tests pass a counting client.
 */
export async function list(itemType: ItemType, query: QueryItemStockDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockDTO> {
    const filter = filterOf(query);
    const scope = { itemType, search: query.search, filter };
    const { skip } = GetPagination(query.page, query.take);

    return db.$transaction(async (tx) => {
        const [pageRows, total] = await Promise.all([
            readItemStockPage(tx, { ...scope, sortBy: query.sortBy, sortOrder: query.sortOrder, skip, take: query.take }),
            countItemStock(tx, scope),
        ]);
        const balanceRows = await readItemStockPageBalances(tx, pageRows.map((row) => row.item_id), filter);

        const balancesByItem = groupByItem(balanceRows);
        const items = pageRows.map((item) => {
            const rows = balancesByItem.get(item.item_id) ?? [];
            return {
                item_id: item.item_id,
                sku: item.sku,
                name: item.name,
                balances: rows.map((row) => ({ location_slug: row.location_slug, ...bodyOf(totalsOf(row)) })),
                ...bodyOf(sumBalances(rows)),
            };
        });

        // The Warehouses that have stock on the page, in name order (api.md → Response shapes).
        return { items, locations: locationsOf(balanceRows), total, page: query.page, take: query.take };
    }, READ_TX);
}

type SummaryRange = { from: string; to: string };

// The month range of a Ringkasan read. The query schema checks a range that holds both months. A report query holds
// optional months, so the service checks the range after the defaults: at most 12 months, the end not before the start (AB5).
const summaryRangeOf = (from: string | undefined, to: string | undefined): SummaryRange => {
    const current = currentPeriodMonth();
    const range = { from: from ?? current, to: to ?? current };
    const months = periodMonthDiff(range.from, range.to) + 1;
    if (months < 1 || months > ITEM_STOCK_SUMMARY_MAX_MONTHS) {
        const message = months < 1 ? "Bulan akhir tidak boleh sebelum bulan awal" : `Rentang bulan maksimal ${ITEM_STOCK_SUMMARY_MAX_MONTHS} bulan`;
        throw new ValidationError(message, [{ path: ["query", "period_month_to"], message }]);
    }
    return range;
};

const decimalOf = (text: string | undefined): Prisma.Decimal => new Prisma.Decimal(text ?? 0);

// Ringkasan rows of the items (item-stock-live BR7, BR15; flow.md → Reads): three statements for any number of items.
// Opening is the balance at the start of the first month. Masuk and Keluar come from the nets per posting group. Closing
// is the live balance when the range ends in the current month, else the balance at the start of the month after it.
// Tersedia is the current Tersedia when the range ends in the current month, else null: the reservation history is not stored (ADR 0025).
// The statements share one snapshot, so opening + in − out = closing holds; a difference is a ledger defect (Data rules 2).
// `source` names the items of the three statements: the ids of the page (the default), or the whole view for a report.
async function readSummaryRows(
    db: ItemStockReadClient,
    items: ItemStockPageRow[],
    range: SummaryRange,
    source: ItemStockItems = items.map((item) => item.item_id),
): Promise<ResponseItemStockSummaryItemDTO[]> {
    if (items.length === 0) return [];
    const afterRange = addPeriodMonths(range.to, 1);
    const endsNow = range.to === currentPeriodMonth();
    const opening = await readItemStockAsOf(db, source, range.from);
    const moves = await readItemStockRange(db, source, range.from, afterRange);
    // The live read has Tersedia now. The past balance has none, so `liveById` stays empty for a past range.
    const live = endsNow ? await readItemStockLive(db, source) : [];
    const closing: ItemStockQtyRow[] = endsNow ? live : await readItemStockAsOf(db, source, afterRange);

    const openingById = new Map(opening.map((row) => [row.item_id, row]));
    const movesById = new Map(moves.map((row) => [row.item_id, row]));
    const closingById = new Map(closing.map((row) => [row.item_id, row]));
    const liveById = new Map(live.map((row) => [row.item_id, row]));

    return items.map((item) => {
        const open = decimalOf(openingById.get(item.item_id)?.qty_txt);
        const masuk = decimalOf(movesById.get(item.item_id)?.in_txt);
        const keluar = decimalOf(movesById.get(item.item_id)?.out_txt);
        const close = decimalOf(closingById.get(item.item_id)?.qty_txt);
        if (!open.plus(masuk).minus(keluar).eq(close)) {
            // The log names the item id and the four quantities for the repair; the answer holds none of them (S02).
            logger.error("Item stock Ringkasan row breaks opening + in - out = closing", {
                item_id: item.item_id, opening: open.toString(), in: masuk.toString(), out: keluar.toString(), closing: close.toString(),
            });
            // E05: an invariant break is a bug, so it is a plain Error. The errorHandler logs it once and answers the
            // generic INTERNAL_SERVER_ERROR. The message holds no quantity (S02).
            throw new Error("Item stock Ringkasan row breaks opening + in - out = closing");
        }
        return {
            item_id: item.item_id,
            sku: item.sku,
            name: item.name,
            opening_qty: open.toNumber(),
            in_qty: masuk.toNumber(),
            out_qty: keluar.toNumber(),
            closing_qty: close.toNumber(),
            available_qty: endsNow ? decimalOf(liveById.get(item.item_id)?.available_txt).toNumber() : null,
        };
    });
}

/**
 * Ringkasan: the stock movement report of the live items of one type for a month range (item-stock-live BR7, BR15).
 * The statement count is fixed: the page, the count, and the three readers of the rows (D09). All run in one snapshot (L389).
 * The client parameter defaults to the module client (A05). A test passes a client that counts or hooks the statements.
 */
export async function summary(itemType: ItemType, query: QueryItemStockSummaryDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockSummaryDTO> {
    const range = summaryRangeOf(query.period_month, query.period_month_to);
    const { skip } = GetPagination(query.page, query.take);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const pageRows = await readItemStockSummaryPage(tx, {
            itemType, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder, skip, take: query.take,
        });
        const total = await countItemStockSummary(tx, itemType, query.search);
        const items = await readSummaryRows(tx, pageRows, range);
        return { items, period_month: range.from, period_month_to: range.to, total, page: query.page, take: query.take };
    }, READ_TX);
}

/**
 * Kartu Stok: the movements of one item at one Warehouse and one condition in a month range, oldest first, with Saldo
 * awal above the rows (item-stock-live BR16, BR17, BR18; flow.md → Reads). The query schema holds the range rules.
 * The statement count is fixed: the read-only mark, the item, the Warehouses, the summary, and the page (D09). All run
 * in one snapshot (L389). An item with no balance row answers 200 with no Warehouse, no row, and zeros.
 * The client parameter defaults to the module client (A05). A test passes a client that counts or hooks the statements.
 * @throws NotFoundError STOCK_ITEM_NOT_FOUND for a missing, trashed, or other-type item.
 * @throws NotFoundError STOCK_LOCATION_NOT_FOUND for a `location_slug` without a balance row of the item at a live Warehouse.
 */
export async function card(
    itemType: ItemType,
    itemId: string,
    query: QueryItemStockCardDTO,
    db: ItemStockSnapshotClient = prisma,
): Promise<ResponseItemStockCardDTO> {
    const { skip } = GetPagination(query.page, query.take);
    const fromMonth = query.period_month;
    const untilMonth = addPeriodMonths(query.period_month_to, 1);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const item = await readItemStockCardItem(tx, itemType, itemId);
        if (!item) throw new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
        const places = await readItemStockCardLocations(tx, itemId);
        // The default Warehouse is the first with stock above 0 over every condition, else the first with a balance row (BR18).
        const place = query.location_slug
            ? places.find((candidate) => candidate.slug === query.location_slug)
            : (places.find((candidate) => decimalOf(candidate.qty_txt).gt(0)) ?? places[0]);
        if (query.location_slug && !place) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");

        const head = {
            item: { id: item.id, sku: item.sku, name: item.name },
            locations: places.map(({ slug, name }) => ({ slug, name })),
            location: place ? { slug: place.slug, name: place.name } : null,
            stock_condition: query.stock_condition,
            period_month: query.period_month,
            period_month_to: query.period_month_to,
            page: query.page,
            take: query.take,
        };
        const empty = { ...head, items: [], total: 0, summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 } };
        if (!place) return empty;

        const key = { itemId: item.id, warehouseId: place.warehouse_id, condition: query.stock_condition };
        const sums = await readItemStockCardSummary(tx, key, fromMonth, untilMonth);
        const opening = decimalOf(sums.opening_txt);
        const masuk = decimalOf(sums.in_txt);
        const keluar = decimalOf(sums.out_txt);
        const summaryOf = { opening_qty: opening.toNumber(), in_qty: masuk.toNumber(), out_qty: keluar.toNumber(), closing_qty: opening.plus(masuk).minus(keluar).toNumber() };
        if (sums.total === 0) return { ...empty, summary: summaryOf };

        const movements = await readItemStockCardPage(tx, key, { fromMonth, untilMonth, openingTxt: sums.opening_txt, skip, take: query.take });
        return {
            ...head,
            summary: summaryOf,
            items: movements.map((row) => ({
                id: row.id,
                created_at: row.created_at,
                movement_type: row.movement_type,
                reason: row.reason,
                actor: row.actor,
                in_qty: decimalOf(row.in_txt).toNumber(),
                out_qty: decimalOf(row.out_txt).toNumber(),
                balance_qty: decimalOf(row.balance_txt).toNumber(),
            })),
            total: sums.total,
        };
    }, READ_TX);
}

// S22, D10: the most live STANDARD Warehouses the lookup holds. Over the bound it refuses; a cut list would hide Warehouses.
export const ITEM_STOCK_LOCATIONS_MAX = 500;

/**
 * Live STANDARD Warehouses for the filter, the panels, and the import page (api.md → Endpoints).
 * `purpose=disposal` adds the live QC Warehouse for the disposal form only (S4-2c N3, BR47); every other list stays STANDARD only (BR50).
 * The QC Warehouse is one row (BR35), so it does not count against the bound.
 * @throws BadRequestError with code STOCK_LOCATIONS_TOO_MANY when more than ITEM_STOCK_LOCATIONS_MAX Warehouses are live.
 */
export async function locations(purpose?: QueryItemStockLocationsDTO["purpose"]): Promise<ResponseItemStockLocationsDTO> {
    const roles: WarehouseStockRole[] = purpose === "disposal" ? ["STANDARD", "QC_INCOMING"] : ["STANDARD"];
    // Two rows more than the bound prove it is passed, with the one QC Warehouse in the list (take has a hard maximum, D10).
    const found = await prisma.warehouse.findMany({
        where: { deleted_at: null, stock_role: { in: roles } },
        select: { slug: true, name: true, stock_role: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: ITEM_STOCK_LOCATIONS_MAX + 2,
    });
    if (found.filter((row) => row.stock_role === "STANDARD").length > ITEM_STOCK_LOCATIONS_MAX) {
        throw new BadRequestError(`Gudang lebih dari ${ITEM_STOCK_LOCATIONS_MAX}, daftar lokasi tidak dapat ditampilkan`, "STOCK_LOCATIONS_TOO_MANY");
    }
    return { locations: found.map(({ slug, name }) => ({ slug, name })) };
}

// Reports (BR36): every row of the view, as the screen filters it. Each report runs in one read-only RepeatableRead
// transaction (C05, READ_TX). The count runs first, so an over-cap view is refused before any row is read (S18).
// The rows come from a fixed number of set-based statements over the filtered view, run one after another on the
// transaction client: never one statement per row or per id chunk, and never concurrent statements (D09, S22, L389).
const REPORT_TX = READ_TX;

// BR13: the Daftar report exports the live balance. The query has no month and the table has no month value.
// It runs the begin marks, the count, and one statement for the items with their balances.
// The client parameter defaults to the module client (A05). A test passes a client that hooks the transaction.
export async function reportDaftar(
    itemType: ItemType,
    request: RequestItemStockReportDTO,
    db: ItemStockSnapshotClient = prisma,
): Promise<ResponseTableReportDTO> {
    const query = request.query ?? {};
    const filter: ItemStockBalanceFilter = { locationSlug: query.location_slug, condition: query.stock_condition };
    const scope = { itemType, search: query.search, filter };
    assertDaftarColumnsFor(itemType, request.columns);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "report");
        const total = await countItemStock(tx, scope);
        assertReportSize(total);
        const { items: itemRows, balances: balanceRows } = await readItemStockReportRows(tx, {
            ...scope,
            sortBy: query.sortBy ?? "group",
            sortOrder: query.sortOrder ?? "asc",
            skip: 0,
            take: total,
        });
        const balancesByItem = groupByItem(balanceRows);
        const showHold = balanceRows.some((row) => new Prisma.Decimal(row.hold_txt).gt(0));
        const columns = daftarColumns(request.columns, locationsOf(balanceRows), { showHold, itemType });
        const rows = itemRows.map((item) => {
            const rowBalances = balancesByItem.get(item.item_id) ?? [];
            const values: Record<string, ReportCellDTO> = { sku: item.sku, name: item.name, ...bodyOf(sumBalances(rowBalances)) };
            for (const row of rowBalances) values[locationColumnKey(row.location_slug)] = bodyOf(totalsOf(row)).total_qty;
            return Object.fromEntries(columns.map((column) => [column.key, values[column.key] ?? 0]));
        });
        return reportTable(`Stok item ${itemType}`, columns, rows);
    }, REPORT_TX);
}

// BR13: the Ringkasan report exports the movement report of the range (BR7, BR15). It reads every matching item with
// the three statements of `summary` over the whole view, not over the ids of a page, in the one snapshot (L389).
export async function reportRingkasan(
    itemType: ItemType,
    request: RequestItemStockSummaryReportDTO,
    db: ItemStockSnapshotClient = prisma,
): Promise<ResponseTableReportDTO> {
    const query = request.query ?? {};
    const range = summaryRangeOf(query.period_month, query.period_month_to);
    const columns = summaryColumns(request.columns);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "report");
        const total = await countItemStockSummary(tx, itemType, query.search);
        assertReportSize(total);
        const itemRows = await readItemStockSummaryPage(tx, {
            itemType,
            search: query.search,
            sortBy: query.sortBy ?? "group",
            sortOrder: query.sortOrder ?? "asc",
            skip: 0,
            take: total,
        });
        const summaryRows = await readSummaryRows(tx, itemRows, range, { itemType, search: query.search });
        const rows = summaryRows.map((row) => {
            const values = summaryReportValues(row);
            // Tersedia of a past range is null and stays null: `?? 0` would show a false 0.
            return Object.fromEntries(columns.map((column) => {
                const cell = values[column.key];
                return [column.key, cell === undefined ? 0 : cell];
            }));
        });
        return reportTable(summaryReportTitle(itemType, range.from, range.to), columns, rows);
    }, REPORT_TX);
}

// Waits for a lock held by another posting, so the limit is the lock wait, not the default 2 s (flow.md → Lock order).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

// Adjust: one IN or OUT of GOOD for one item at one Warehouse (api.md → Adjust body, BR2–BR5, BR9, BR27; live BR4, BR12).
// The lock order is the Warehouse FOR SHARE, then the item FOR UPDATE (flow.md → Lock order). Every check after
// the locks reads the committed rows (L354). The posting goes through the item ledger. The movement time is the
// posting time on the server: the body has no month and no date.
export async function adjust(itemType: ItemType, body: AdjustBody, actor: { id: string; email: string }): Promise<AdjustOutcome> {
    const key = body.idempotency_key.toLowerCase();
    const scope = adjustScope(actor.id);
    const requestHash = adjustRequestHash(itemType, body);
    // The replay lookup runs before the balance checks (api.md → Behavior rules).
    const replay = await findAdjustReplay(prisma, scope, key, requestHash);
    if (replay) return replay;

    // The sign comes from mode. A zero, negative, or non-finite qty would flip or void the posted delta.
    if (!Number.isFinite(body.qty) || body.qty <= 0) throw new BadRequestError("Jumlah stok tidak valid", "STOCK_QTY_INVALID");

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

            // The ledger returns the movement id; the database set the posting time (BR4), so one read gives the response its time.
            const { created_at } = await tx.itemStockMovement.findUniqueOrThrow({ where: { id: posting!.movement_id }, select: { created_at: true } });

            return {
                data: {
                    movement: {
                        id: posting!.movement_id,
                        item_id: item.id,
                        location_slug: body.location_slug,
                        created_at,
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
