import { Prisma, type ItemType, type PrismaClient, type StockCondition } from "@prisma/client";
import { BUSINESS_TIME_ZONE } from "@erp/shared/lib/period-month";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS } from "../../../../../lib/table-report.js";
import { likeContains } from "../../../../../lib/sql-like.js";
import type { QueryItemStockDTO, QueryItemStockSummaryDTO } from "./stock.schema.js";

// Read SQL of Daftar and Ringkasan (docs/modules/warehouse/item-stock-live/flow.md → Reads). The statements read the
// item stock tables and the Warehouse table only (BR21). They show live items (BR40) and live Warehouses only. The
// Daftar reads the live balance row of each key, with no month (item-stock-live BR1, BR5). The caller passes the
// client, so only the service imports config/prisma (arch D1). Each statement count is fixed per request (D09): the
// service never runs one statement per row.

export type ItemStockReadClient = Pick<Prisma.TransactionClient, "$queryRaw">;

// A Daftar filter keeps the balance rows that match it (AC63). The filter restricts the balances and the totals.
export type ItemStockBalanceFilter = {
    locationSlug: string | undefined;
    condition: StockCondition | undefined;
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

export type ItemStockOrder = "asc" | "desc";

// The joins that the `group` order reads: the category name of the item and the FG size (decision k). One join each,
// so the order never adds a statement (D09). A read that can sort by `group` adds these after `FROM items i`.
export const ITEM_STOCK_GROUP_JOINS = Prisma.sql`
    LEFT JOIN item_categories ic ON ic.id = i.category_id
    LEFT JOIN finish_good_sizes fgs ON fgs.id = i.size_id`;

// The Forecast category rank of an FG row (`forecast.read.shared.ts` groupedOrder): Display or Tester 6; Ext or Parfum
// with size 2 → 2; Atomizer 3; size 15 → 4; Ext or Parfum with another size → 1; other 5.
const FG_CATEGORY_RANK = Prisma.sql`
    CASE
        WHEN ic.name ~* '(display|tester)' THEN 6
        WHEN ic.name ~* '^(ext|parfum|perfume)([[:space:]]|$)' AND fgs.size = 2 THEN 2
        WHEN ic.name ~* 'atomizer' THEN 3
        WHEN fgs.size = 15 THEN 4
        WHEN ic.name ~* '^(ext|parfum|perfume)([[:space:]]|$)' AND (fgs.size IS NULL OR fgs.size NOT IN (2, 15)) THEN 1
        ELSE 5
    END`;

const FG_PARFUM_FIRST = Prisma.sql`
    CASE
        WHEN ic.name ~* '(parfum|perfume)' THEN 0
        WHEN ic.name ~* '(^|[[:space:]])ext([[:space:]]|$)' THEN 1
        ELSE 2
    END`;

/**
 * The `group` row order of the item stock lists (S7c1 decision k, BR55), like the Forecast FG list.
 * FG: item name A-Z (case-insensitive), then the Forecast category rank, size descending, parfum before ext, then SKU.
 * RM: category name A-Z, then item name A-Z, then SKU. A read of both types (the Warehouse tab without `item_type`)
 * shows FG rows first. `order` flips the group key only (the FG name or the RM category), like Forecast flips its
 * inner sort. The caller joins ITEM_STOCK_GROUP_JOINS. The result is a fixed fragment (D05).
 */
export const itemStockGroupOrder = (order: ItemStockOrder): Prisma.Sql => Prisma.sql`
    (i.type = 'RM'::"ItemType") ASC,
    CASE WHEN i.type = 'RM'::"ItemType" THEN lower(ic.name) ELSE lower(i.name) END ${direction(order)},
    CASE WHEN i.type = 'RM'::"ItemType" THEN lower(i.name) END ASC NULLS LAST,
    CASE WHEN i.type = 'FG'::"ItemType" THEN ${FG_CATEGORY_RANK} END ASC NULLS LAST,
    CASE WHEN i.type = 'FG'::"ItemType" THEN fgs.size END DESC NULLS LAST,
    CASE WHEN i.type = 'FG'::"ItemType" THEN ${FG_PARFUM_FIRST} END ASC NULLS LAST,
    i.sku ASC, i.id ASC`;

// An ORDER BY body: the sort column in the order, then the SKU and the id for a stable page cut.
const columnOrder = (column: Prisma.Sql) => (order: ItemStockOrder): Prisma.Sql =>
    Prisma.sql`${column} ${direction(order)}, i.sku ASC, i.id ASC`;

// D05: every sort key maps to a fixed ORDER BY fragment. No other value reaches SQL.
export const ITEM_STOCK_LIST_SORT: Record<QueryItemStockDTO["sortBy"], (order: ItemStockOrder) => Prisma.Sql> = {
    group: itemStockGroupOrder,
    sku: columnOrder(Prisma.sql`i.sku`),
    name: columnOrder(Prisma.sql`i.name`),
    total_qty: columnOrder(Prisma.sql`COALESCE(t.total_qty, 0)`),
};

export const ITEM_STOCK_SUMMARY_SORT: Record<QueryItemStockSummaryDTO["sortBy"], (order: ItemStockOrder) => Prisma.Sql> = {
    group: itemStockGroupOrder,
    sku: columnOrder(Prisma.sql`i.sku`),
    name: columnOrder(Prisma.sql`i.name`),
};

// Live items of one type, with the search of SKU or name (api.md → Request rules).
const itemWhere = (itemType: ItemType, search: string | undefined): Prisma.Sql => {
    const text = search
        ? Prisma.sql`AND (i.sku ILIKE ${likeContains(search)} OR i.name ILIKE ${likeContains(search)})`
        : Prisma.empty;
    return Prisma.sql`i.type = ${itemType}::"ItemType" AND i.deleted_at IS NULL ${text}`;
};

// Live balance rows in live Warehouses, narrowed by the filter.
const balanceWhere = (filter: ItemStockBalanceFilter): Prisma.Sql => {
    const location = filter.locationSlug ? Prisma.sql`AND w.slug = ${filter.locationSlug}` : Prisma.empty;
    const condition = filter.condition ? Prisma.sql`AND b.stock_condition = ${filter.condition}::"StockCondition"` : Prisma.empty;
    return Prisma.sql`w.deleted_at IS NULL ${location} ${condition}`;
};

const hasFilter = (filter: ItemStockBalanceFilter): boolean => Boolean(filter.locationSlug || filter.condition);

// One row per item with its live totals. `positive_rows` counts the matching rows above 0.
const liveTotalsCte = (filter: ItemStockBalanceFilter): Prisma.Sql => Prisma.sql`
    live_totals AS (
        SELECT b.item_id,
               COALESCE(SUM(b.qty), 0) AS total_qty,
               COUNT(*) FILTER (WHERE b.qty > 0) AS positive_rows
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE ${balanceWhere(filter)}
        GROUP BY b.item_id
    )`;

const liveTotals = (filter: ItemStockBalanceFilter): Prisma.Sql => Prisma.sql`WITH ${liveTotalsCte(filter)}`;

// Items that a Daftar view shows. With a filter, an item shows only when a matching row is above 0 (AC63).
// `extraJoin` adds a join of the caller after the totals (the report rows).
const listFrom = (
    itemType: ItemType,
    search: string | undefined,
    filter: ItemStockBalanceFilter,
    extraJoin: Prisma.Sql = Prisma.empty,
): Prisma.Sql => Prisma.sql`
    FROM items i
    LEFT JOIN live_totals t ON t.item_id = i.id
    ${extraJoin}
    WHERE ${itemWhere(itemType, search)}
    ${hasFilter(filter) ? Prisma.sql`AND COALESCE(t.positive_rows, 0) > 0` : Prisma.empty}`;

export type ItemStockListScope = {
    itemType: ItemType;
    search: string | undefined;
    filter: ItemStockBalanceFilter;
};

export type ItemStockPageInput = ItemStockListScope & {
    sortBy: QueryItemStockDTO["sortBy"];
    sortOrder: "asc" | "desc";
    skip: number;
    take: number;
};

export type ItemStockPageRow = { item_id: string; sku: string; name: string };

export async function readItemStockPage(client: ItemStockReadClient, input: ItemStockPageInput): Promise<ItemStockPageRow[]> {
    return client.$queryRaw<ItemStockPageRow[]>`
        ${liveTotals(input.filter)}
        SELECT i.id AS item_id, i.sku, i.name
        ${listFrom(input.itemType, input.search, input.filter, ITEM_STOCK_GROUP_JOINS)}
        ORDER BY ${ITEM_STOCK_LIST_SORT[input.sortBy](input.sortOrder)}
        LIMIT ${input.take} OFFSET ${input.skip}`;
}

export async function countItemStock(client: ItemStockReadClient, scope: ItemStockListScope): Promise<number> {
    const rows = await client.$queryRaw<Array<{ total: number }>>`
        ${liveTotals(scope.filter)}
        SELECT COUNT(*)::int AS total
        ${listFrom(scope.itemType, scope.search, scope.filter)}`;
    return rows[0]?.total ?? 0;
}

// `reserved_txt` is the GOOD reservation (Dipesan) and `standard` tells whether the Warehouse is STANDARD, so the service
// derives Tersedia and Kurang per Warehouse (BR51, N4). S7e (BR66, BR72): `return_txt` is RETURN on hand, and the
// reservations of REJECT and RETURN come with their on-hand values.
export type ItemStockPageBalanceRow = {
    item_id: string;
    location_slug: string;
    location_name: string;
    good_txt: string;
    hold_txt: string;
    reject_txt: string;
    return_txt: string;
    reserved_txt: string;
    reject_reserved_txt: string;
    return_reserved_txt: string;
    standard: boolean;
};

// The condition sums of one Warehouse row of an item: on hand of each condition, and the Dipesan of GOOD, REJECT, and RETURN.
// Both Daftar statements read this fragment, so the lists and the report show the same values (D09).
const CONDITION_SUMS = Prisma.sql`
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0)::text AS good_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'HOLD'), 0)::text AS hold_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0)::text AS reject_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0)::text AS return_txt,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0)::text AS reserved_txt,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0)::text AS reject_reserved_txt,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0)::text AS return_reserved_txt`;

export type GoodReservation = { reserved: Prisma.Decimal; available: Prisma.Decimal; shortage: Prisma.Decimal };

/**
 * Dipesan, Tersedia, and Kurang of GOOD stock at one Warehouse (BR51, AC104): Tersedia is max(on hand − Dipesan, 0) and
 * Kurang is max(Dipesan − on hand, 0). Only a STANDARD Warehouse counts; any other Warehouse adds 0 to all three
 * (api.md → S7c1 delta). HOLD never reaches this function. A row of several Warehouses adds the results of its
 * Warehouses: the sum of the maxima is not the max of the sums (N4).
 * S7e (BR72): the same rule gives Dipesan and Sisa of REJECT and RETURN. The caller passes that condition's on hand and Dipesan.
 */
export function goodReservationOf(good: Prisma.Decimal.Value, reserved: Prisma.Decimal.Value, standard: boolean): GoodReservation {
    const zero = new Prisma.Decimal(0);
    if (!standard) return { reserved: zero, available: zero, shortage: zero };
    const onHand = new Prisma.Decimal(good);
    const booked = new Prisma.Decimal(reserved);
    return { reserved: booked, available: Prisma.Decimal.max(onHand.minus(booked), zero), shortage: Prisma.Decimal.max(booked.minus(onHand), zero) };
}

// The balances of the page items, one row per item and Warehouse. An empty page reads nothing (Prisma.join needs a value).
export async function readItemStockPageBalances(
    client: ItemStockReadClient,
    itemIds: string[],
    filter: ItemStockBalanceFilter,
): Promise<ItemStockPageBalanceRow[]> {
    if (itemIds.length === 0) return [];
    return client.$queryRaw<ItemStockPageBalanceRow[]>`
        SELECT b.item_id, w.slug AS location_slug, w.name AS location_name,
               ${CONDITION_SUMS},
               (w.stock_role = 'STANDARD') AS standard
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE ${balanceWhere(filter)} AND b.item_id IN (${Prisma.join(itemIds)})
        GROUP BY b.item_id, w.id, w.slug, w.name, w.stock_role
        ORDER BY w.name ASC, w.slug ASC`;
}

type ItemStockReportRow = ItemStockPageRow & {
    location_slug: string | null;
    location_name: string | null;
    good_txt: string | null;
    hold_txt: string | null;
    reject_txt: string | null;
    return_txt: string | null;
    reserved_txt: string | null;
    reject_reserved_txt: string | null;
    return_reserved_txt: string | null;
    standard: boolean | null;
};

export type ItemStockReportRows = { items: ItemStockPageRow[]; balances: ItemStockPageBalanceRow[] };

/**
 * The Daftar report rows in one statement (D09, S22): every item of the view in the sort order, each with its balances
 * of the live Warehouses, narrowed by the filter. The items join the balances, so no id list reaches SQL and the
 * statement count does not depend on the rows. An item with no matching balance has one row with no Warehouse.
 */
export async function readItemStockReportRows(client: ItemStockReadClient, input: ItemStockPageInput): Promise<ItemStockReportRows> {
    const rows = await client.$queryRaw<ItemStockReportRow[]>`
        WITH ${liveTotalsCte(input.filter)},
        live_rows AS (
            SELECT b.item_id, w.slug AS location_slug, w.name AS location_name,
                   ${CONDITION_SUMS},
                   (w.stock_role = 'STANDARD') AS standard
            FROM item_stock_balances b
            JOIN warehouses w ON w.id = b.warehouse_id
            WHERE ${balanceWhere(input.filter)}
            GROUP BY b.item_id, w.id, w.slug, w.name, w.stock_role
        )
        SELECT i.id AS item_id, i.sku, i.name, r.location_slug, r.location_name, r.good_txt, r.hold_txt, r.reject_txt,
               r.return_txt, r.reserved_txt, r.reject_reserved_txt, r.return_reserved_txt, r.standard
        ${listFrom(input.itemType, input.search, input.filter, Prisma.sql`${ITEM_STOCK_GROUP_JOINS} LEFT JOIN live_rows r ON r.item_id = i.id`)}
        ORDER BY ${ITEM_STOCK_LIST_SORT[input.sortBy](input.sortOrder)}, r.location_name ASC, r.location_slug ASC`;

    // The rows of one item are next to each other: the sort ends on the item id.
    const items: ItemStockPageRow[] = [];
    const balances: ItemStockPageBalanceRow[] = [];
    for (const row of rows) {
        if (items[items.length - 1]?.item_id !== row.item_id) items.push({ item_id: row.item_id, sku: row.sku, name: row.name });
        if (row.location_slug === null) continue;
        balances.push({
            item_id: row.item_id,
            location_slug: row.location_slug,
            location_name: row.location_name ?? row.location_slug,
            good_txt: row.good_txt ?? "0",
            hold_txt: row.hold_txt ?? "0",
            reject_txt: row.reject_txt ?? "0",
            return_txt: row.return_txt ?? "0",
            reserved_txt: row.reserved_txt ?? "0",
            reject_reserved_txt: row.reject_reserved_txt ?? "0",
            return_reserved_txt: row.return_reserved_txt ?? "0",
            standard: row.standard ?? false,
        });
    }
    return { items, balances };
}

// Ringkasan: the page of live items of one type (no balance filter; the summary shows every live item).
export async function readItemStockSummaryPage(
    client: ItemStockReadClient,
    input: { itemType: ItemType; search: string | undefined; sortBy: QueryItemStockSummaryDTO["sortBy"]; sortOrder: "asc" | "desc"; skip: number; take: number },
): Promise<ItemStockPageRow[]> {
    return client.$queryRaw<ItemStockPageRow[]>`
        SELECT i.id AS item_id, i.sku, i.name
        FROM items i
        ${ITEM_STOCK_GROUP_JOINS}
        WHERE ${itemWhere(input.itemType, input.search)}
        ORDER BY ${ITEM_STOCK_SUMMARY_SORT[input.sortBy](input.sortOrder)}
        LIMIT ${input.take} OFFSET ${input.skip}`;
}

export async function countItemStockSummary(
    client: ItemStockReadClient,
    itemType: ItemType,
    search: string | undefined,
): Promise<number> {
    const rows = await client.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM items i
        WHERE ${itemWhere(itemType, search)}`;
    return rows[0]?.total ?? 0;
}

// A read with more than one statement runs in one read-only RepeatableRead transaction (L389, flow.md → Reads).
// The service passes the module client; a test passes a client that counts or hooks the statements of the read.
export type ItemStockSnapshotClient = Pick<PrismaClient, "$transaction">;

// The options of that transaction (C05): RepeatableRead, and the wait and run bounds of the report transaction (S22).
export const ITEM_STOCK_READ_TX = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: REPORT_TX_MAX_WAIT_MS,
    timeout: REPORT_TX_TIMEOUT_MS,
};

// S22, D09 (security review F3): every read transaction marks itself read-only and sets a statement_timeout, so Postgres
// stops a slow statement and releases its pooled connection. The Prisma transaction timeout (REPORT_TX_TIMEOUT_MS,
// 45 s) cancels the client side only. The page reads (Ringkasan, Kartu Stok, the Warehouse tab) use 30 s. A report reads
// every row of the view in a fixed number of statements, so it uses 40 s, which is below the 45 s of the report
// transaction. SET takes no bind parameter, so each value is a fixed literal of its own tagged template.
export type ItemStockReadLimit = "page" | "report";

export async function beginItemStockRead(tx: Pick<Prisma.TransactionClient, "$executeRaw">, limit: ItemStockReadLimit): Promise<void> {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    if (limit === "report") await tx.$executeRaw`SET LOCAL statement_timeout = '40s'`;
    else await tx.$executeRaw`SET LOCAL statement_timeout = '30s'`;
}

// The quantities of one item for the Ringkasan: `qty_txt` is the on-hand balance over every condition of the live
// Warehouses. Text keeps the Decimal exact (D07). Only the live read has `available_txt`: the GOOD Tersedia now, the sum
// over the STANDARD Warehouses of max(on hand − Dipesan, 0) (BR9, BR51). A past balance has no Tersedia (ADR 0025).
export type ItemStockQtyRow = { item_id: string; qty_txt: string };
export type ItemStockLiveRow = ItemStockQtyRow & { available_txt: string };
export type ItemStockRangeRow = { item_id: string; in_txt: string; out_txt: string };

// The items of a quantity read: the ids of a page, or the whole live view of one type with its search, which a report
// reads. The view goes into SQL as a subquery, so a report never sends an id list (50,000 ids pass the parameter limit
// of the driver, D09, S22). Both forms read the same items when the statements share one snapshot.
export type ItemStockItems = string[] | { itemType: ItemType; search: string | undefined };

const hasNoItems = (items: ItemStockItems): boolean => Array.isArray(items) && items.length === 0;

const itemsIn = (column: Prisma.Sql, items: ItemStockItems): Prisma.Sql =>
    Array.isArray(items)
        ? Prisma.sql`${column} IN (${Prisma.join(items)})`
        : Prisma.sql`${column} IN (SELECT i.id FROM items i WHERE ${itemWhere(items.itemType, items.search)})`;

// The first instant of a business month (Asia/Jakarta), as the UTC wall time that `created_at` stores (data.md → Columns).
const monthStart = (month: string): Prisma.Sql =>
    Prisma.sql`((${`${month}-01 00:00:00`}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE}::text) AT TIME ZONE 'UTC')`;

const signedQty = Prisma.sql`(CASE WHEN m.movement_type = 'IN' THEN m.qty ELSE -m.qty END)`;

/**
 * The balance of the items at the start of a business month (BR6): the sum of the signed movements before that instant,
 * over the live Warehouses. An item with no movement has no row. The index
 * (item_id, warehouse_id, stock_condition, created_at, id) serves the scan.
 */
export async function readItemStockAsOf(client: ItemStockReadClient, items: ItemStockItems, month: string): Promise<ItemStockQtyRow[]> {
    if (hasNoItems(items)) return [];
    return client.$queryRaw<ItemStockQtyRow[]>(itemStockAsOfSql(items, month));
}

// The as-of statement. It is a function of its own so a test can EXPLAIN the exact SQL that the read runs (N5).
// The keys of the items come from `item_stock_balances` (one row per key, never deleted: data.md → Data rules). Each key
// sums its own movements before the instant through an equality probe on the whole index prefix
// (item_id, warehouse_id, stock_condition) and a range on created_at, so the scan never reads the movements of other keys.
export const itemStockAsOfSql = (items: ItemStockItems, month: string): Prisma.Sql => Prisma.sql`
    SELECT k.item_id,
           COALESCE(SUM(a.qty), 0)::text AS qty_txt
    FROM item_stock_balances k
    JOIN warehouses w ON w.id = k.warehouse_id
    CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(${signedQty}), 0) AS qty
        FROM item_stock_movements m
        WHERE m.item_id = k.item_id AND m.warehouse_id = k.warehouse_id AND m.stock_condition = k.stock_condition
          AND m.created_at < ${monthStart(month)}
    ) a
    WHERE w.deleted_at IS NULL AND ${itemsIn(Prisma.sql`k.item_id`, items)}
    GROUP BY k.item_id`;

/**
 * The live balance of the items now, over the live Warehouses (the closing of the current month), and Tersedia now. A key
 * adds its own max(on hand − Dipesan, 0): the keys are GOOD at STANDARD Warehouses, one per item and Warehouse (BR51).
 */
export async function readItemStockLive(client: ItemStockReadClient, items: ItemStockItems): Promise<ItemStockLiveRow[]> {
    if (hasNoItems(items)) return [];
    return client.$queryRaw<ItemStockLiveRow[]>`
        SELECT b.item_id,
               COALESCE(SUM(b.qty), 0)::text AS qty_txt,
               COALESCE(SUM(GREATEST(b.qty - b.reserved_qty, 0)) FILTER (WHERE b.stock_condition = 'GOOD' AND w.stock_role = 'STANDARD'), 0)::text AS available_txt
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE w.deleted_at IS NULL AND ${itemsIn(Prisma.sql`b.item_id`, items)}
        GROUP BY b.item_id`;
}

/**
 * Masuk and Keluar of the items for the months from `fromMonth` up to, not including, `untilMonth` (BR15). The movements
 * net per posting group and item first: a positive net adds to Masuk, a negative net to Keluar. A condition change
 * (GOOD out, REJECT in, one group) nets to 0 and adds nothing.
 */
export async function readItemStockRange(
    client: ItemStockReadClient,
    items: ItemStockItems,
    fromMonth: string,
    untilMonth: string,
): Promise<ItemStockRangeRow[]> {
    if (hasNoItems(items)) return [];
    return client.$queryRaw<ItemStockRangeRow[]>`
        WITH net AS (
            SELECT m.item_id, SUM(${signedQty}) AS net_qty
            FROM item_stock_movements m
            JOIN warehouses w ON w.id = m.warehouse_id
            WHERE w.deleted_at IS NULL AND ${itemsIn(Prisma.sql`m.item_id`, items)}
              AND m.created_at >= ${monthStart(fromMonth)} AND m.created_at < ${monthStart(untilMonth)}
            GROUP BY m.posting_group_id, m.item_id
        )
        SELECT item_id,
               COALESCE(SUM(net_qty) FILTER (WHERE net_qty > 0), 0)::text AS in_txt,
               COALESCE(-SUM(net_qty) FILTER (WHERE net_qty < 0), 0)::text AS out_txt
        FROM net
        GROUP BY item_id`;
}

// ─── Kartu Stok (item-stock-live BR16–BR18; flow.md → Reads) ───────────────────────────────────────────────────────
// One key is one item at one Warehouse and one condition. Every statement reads the movements of that key through the
// index (item_id, warehouse_id, stock_condition, created_at, id). The service runs them in one snapshot (L389).

// S7f (ADR 0028): the location of a card key is a Warehouse or an outlet, never both. The movement index serves both kinds:
// (item_id, warehouse_id, stock_condition, created_at, id) and (item_id, outlet_id, stock_condition, created_at, id).
export type ItemStockCardKey = { itemId: string; condition: StockCondition } & (
    | { warehouseId: string; outletId?: undefined }
    | { outletId: string; warehouseId?: undefined }
);

const cardKeyWhere = (key: ItemStockCardKey): Prisma.Sql => {
    const place = key.outletId !== undefined ? Prisma.sql`m.outlet_id = ${key.outletId}` : Prisma.sql`m.warehouse_id = ${key.warehouseId}`;
    return Prisma.sql`m.item_id = ${key.itemId} AND ${place} AND m.stock_condition = ${key.condition}::"StockCondition"`;
};

export type ItemStockCardItemRow = { id: string; sku: string; name: string };

/** The live item of the route type, or null for a missing, trashed, or other-type item (the route answers 404). */
export async function readItemStockCardItem(client: ItemStockReadClient, itemType: ItemType, itemId: string): Promise<ItemStockCardItemRow | null> {
    const rows = await client.$queryRaw<ItemStockCardItemRow[]>`
        SELECT i.id, i.sku, i.name
        FROM items i
        WHERE i.id = ${itemId} AND i.type = ${itemType}::"ItemType" AND i.deleted_at IS NULL`;
    return rows[0] ?? null;
}

export type ItemStockCardLocationRow = { warehouse_id: string; slug: string; name: string; qty_txt: string };

/** The live Warehouses that hold a balance row of the item, in name order, with the item quantity over every condition. */
export async function readItemStockCardLocations(client: ItemStockReadClient, itemId: string): Promise<ItemStockCardLocationRow[]> {
    return client.$queryRaw<ItemStockCardLocationRow[]>`
        SELECT w.id AS warehouse_id, w.slug, w.name, COALESCE(SUM(b.qty), 0)::text AS qty_txt
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE b.item_id = ${itemId} AND w.deleted_at IS NULL
        GROUP BY w.id, w.slug, w.name
        ORDER BY w.name ASC, w.slug ASC`;
}

export type ItemStockCardSummaryRow = { opening_txt: string; in_txt: string; out_txt: string; total: number };

/**
 * Saldo awal (the signed sum before the range start, BR6), Masuk and Keluar of the range, and the row count of the
 * range, in one statement over the movements of the key before the range end.
 */
export async function readItemStockCardSummary(client: ItemStockReadClient, key: ItemStockCardKey, fromMonth: string, untilMonth: string): Promise<ItemStockCardSummaryRow> {
    const rows = await client.$queryRaw<ItemStockCardSummaryRow[]>`
        SELECT COALESCE(SUM(${signedQty}) FILTER (WHERE m.created_at < ${monthStart(fromMonth)}), 0)::text AS opening_txt,
               COALESCE(SUM(m.qty) FILTER (WHERE m.movement_type = 'IN' AND m.created_at >= ${monthStart(fromMonth)}), 0)::text AS in_txt,
               COALESCE(SUM(m.qty) FILTER (WHERE m.movement_type = 'OUT' AND m.created_at >= ${monthStart(fromMonth)}), 0)::text AS out_txt,
               (COUNT(*) FILTER (WHERE m.created_at >= ${monthStart(fromMonth)}))::int AS total
        FROM item_stock_movements m
        WHERE ${cardKeyWhere(key)} AND m.created_at < ${monthStart(untilMonth)}`;
    return rows[0] ?? { opening_txt: "0", in_txt: "0", out_txt: "0", total: 0 };
}

export type ItemStockCardMovementRow = {
    id: number;
    created_at: Date;
    movement_type: "IN" | "OUT";
    reason: string;
    actor: string;
    in_txt: string;
    out_txt: string;
    balance_txt: string;
    // S7g (BR96): the sales import of the movement, or null. One LEFT JOIN on the primary key, so a page makes no query per row (D09).
    sales_import_slug: string | null;
    sales_import_number: string | null;
    sales_import_date: string | null;
};

/**
 * One page of the movements of the key in the range, oldest first. The running balance is Saldo awal plus the signed
 * sum in (created_at, id) order. The window runs over the whole range of the key before LIMIT and OFFSET, so every
 * page shows the right balance. It does not use qty_after: that column follows the posting order, not the time.
 */
export async function readItemStockCardPage(
    client: ItemStockReadClient,
    key: ItemStockCardKey,
    range: { fromMonth: string; untilMonth: string; openingTxt: string; skip: number; take: number },
): Promise<ItemStockCardMovementRow[]> {
    return client.$queryRaw<ItemStockCardMovementRow[]>`
        SELECT m.id, m.created_at, m.movement_type::text AS movement_type, m.reason, m.actor,
               (CASE WHEN m.movement_type = 'IN' THEN m.qty ELSE 0 END)::text AS in_txt,
               (CASE WHEN m.movement_type = 'OUT' THEN m.qty ELSE 0 END)::text AS out_txt,
               (${range.openingTxt}::numeric + SUM(${signedQty}) OVER (ORDER BY m.created_at ASC, m.id ASC))::text AS balance_txt,
               si.slug AS sales_import_slug, si.document_number AS sales_import_number, to_char(si.sales_date, 'YYYY-MM-DD') AS sales_import_date
        FROM item_stock_movements m
        LEFT JOIN item_stock_sales_imports si ON si.id = m.sales_import_id
        WHERE ${cardKeyWhere(key)} AND m.created_at >= ${monthStart(range.fromMonth)} AND m.created_at < ${monthStart(range.untilMonth)}
        ORDER BY m.created_at ASC, m.id ASC
        LIMIT ${range.take} OFFSET ${range.skip}`;
}
