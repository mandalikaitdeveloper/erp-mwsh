import { Prisma } from "@prisma/client";
import { addPeriodMonths, latestClosedPeriod, periodMonthDiff, periodMonthRange } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import {
    SALES_ANALYTICS_MAX_MONTHS,
    type QuerySalesAnalyticsDTO,
    type QuerySalesAnalyticsSummaryDTO,
    type ResponseSalesAnalyticsChannelListDTO,
    type ResponseSalesAnalyticsDTO,
    type ResponseSalesAnalyticsListDTO,
    type ResponseSalesAnalyticsMonthDTO,
    type ResponseSalesAnalyticsPeriodDTO,
    type ResponseSalesAnalyticsSummaryDTO,
    type ResponseSalesAnalyticsSummaryItemDTO,
} from "./sales-analytics.schema.js";

// Sales Analytics reads the FG item issuance (item_issuances with item_type FG) and the items; it owns no data (docs/modules/forecast/sales-analytics/data.md).
// One grouped SQL per request (plan N3). MoM is computed in TypeScript from the grouped rows (BR7, D09).

type Period = ResponseSalesAnalyticsPeriodDTO;
type Trend = ResponseSalesAnalyticsMonthDTO["trend"];
type Tab = QuerySalesAnalyticsDTO["tab"];
type SortBy = QuerySalesAnalyticsDTO["sort_by"];
type SortOrder = QuerySalesAnalyticsDTO["sort_order"];

/** A prisma client or an open transaction: both run raw SQL and read channels. */
export type SalesAnalyticsDb = Pick<Prisma.TransactionClient, "$queryRaw" | "issuanceChannel">;

export type SalesAnalyticsWindow = {
    /** The months to show, ascending. */
    periods: Period[];
    /** The month before the first period: it feeds the first MoM (BR7). */
    previous: Period;
};

type PeriodFields = Pick<QuerySalesAnalyticsDTO, "start_year" | "start_month" | "end_year" | "end_month">;

export type SalesAnalyticsScope = {
    tab: Tab;
    search?: string | undefined;
    /** SELECTED reports: only these FG item ids. */
    itemIds?: readonly string[] | undefined;
};

export type FgRow = {
    item_id: string;
    sku: string;
    name: string;
    category_name: string | null;
    size: number | null;
    unit_name: string | null;
    months: ResponseSalesAnalyticsMonthDTO[];
    total_quantity: number;
};

/** BR4: the default window is 7 months. */
const SALES_ANALYTICS_DEFAULT_MONTHS = 7;

const pad = (month: number): string => String(month).padStart(2, "0");
const periodKey = (period: Period): string => `${period.year}-${pad(period.month)}`;
const toPeriod = (key: string): Period => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5)) });

const invalidPeriod = (message: string): ValidationError =>
    new ValidationError("Validasi gagal", [{ code: "custom", path: ["end_year"], message }], 422);

/** BR4 and BR5: the default window, or the given range checked against the latest closed period. */
export const resolveWindow = (query: PeriodFields, now: Date = new Date()): SalesAnalyticsWindow => {
    const latest = periodKey(latestClosedPeriod(now));
    let startKey: string;
    let endKey: string;
    if (query.start_year !== undefined && query.start_month !== undefined && query.end_year !== undefined && query.end_month !== undefined) {
        startKey = `${query.start_year}-${pad(query.start_month)}`;
        endKey = `${query.end_year}-${pad(query.end_month)}`;
        if (periodMonthDiff(endKey, latest) < 0) {
            throw invalidPeriod(`Periode akhir maksimal ${latest}, bulan terakhir yang sudah ditutup`);
        }
    } else {
        endKey = latest;
        startKey = addPeriodMonths(latest, -(SALES_ANALYTICS_DEFAULT_MONTHS - 1));
    }
    const keys = periodMonthRange(startKey, endKey);
    if (keys.length === 0) throw invalidPeriod("Periode akhir tidak boleh sebelum periode awal");
    if (keys.length > SALES_ANALYTICS_MAX_MONTHS) throw invalidPeriod(`Rentang periode maksimal ${SALES_ANALYTICS_MAX_MONTHS} bulan`);
    return { periods: keys.map(toPeriod), previous: toPeriod(addPeriodMonths(startKey, -1)) };
};

/** BR6: codes to channel ids. null means every channel. An unknown code is a 422. */
export const resolveChannelIds = async (db: SalesAnalyticsDb, codes: readonly string[] | undefined): Promise<number[] | null> => {
    if (codes === undefined || codes.length === 0) return null;
    const channels = await db.issuanceChannel.findMany({ where: { code: { in: [...codes] } }, select: { id: true, code: true } });
    const known = new Set(channels.map((channel) => channel.code));
    const missing = codes.filter((code) => !known.has(code));
    if (missing.length > 0) {
        throw new ValidationError("Validasi gagal", [{ code: "custom", path: ["channel_codes"], message: `Channel tidak ditemukan: ${missing.join(", ")}` }], 422);
    }
    return channels.map((channel) => channel.id);
};

const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

// BR2, BR3, BR17. Deleted FG items never show (an item has no PENDING status); the Hampers tab reads the item category slug. All SQL below uses tagged templates (D04).
const scopeSql = (scope: SalesAnalyticsScope): Prisma.Sql => {
    const tabSql = scope.tab === "hampers" ? Prisma.sql`c.slug LIKE 'hampers-%'` : Prisma.sql`it.is_others = FALSE`;
    const searchSql = scope.search === undefined
        ? Prisma.empty
        : Prisma.sql`AND (it.name ILIKE ${likePattern(scope.search)} OR it.sku ILIKE ${likePattern(scope.search)})`;
    const idSql = scope.itemIds === undefined ? Prisma.empty : Prisma.sql`AND it.id = ANY(${[...scope.itemIds]}::text[])`;
    return Prisma.sql`
        SELECT it.id, it.sku, it.name, c.name AS category_name, sz.size AS size, u.name AS unit_name
        FROM items it
        LEFT JOIN item_categories c ON c.id = it.category_id
        LEFT JOIN finish_good_sizes sz ON sz.id = it.size_id
        LEFT JOIN units u ON u.id = it.unit_id
        WHERE it.type = 'FG' AND it.deleted_at IS NULL AND ${tabSql}
        ${searchSql}
        ${idSql}`;
};

/** Issuance rows inside the window plus the month before it, on the chosen channels (row comparison keeps the [year, month] index). */
const issuanceRangeSql = (window: SalesAnalyticsWindow, channelIds: readonly number[] | null): Prisma.Sql => {
    const first = window.previous;
    const last = window.periods[window.periods.length - 1] as Period;
    // An empty id list matches nothing; Prisma.join([]) would throw.
    const channelSql = channelIds === null
        ? Prisma.empty
        : channelIds.length === 0 ? Prisma.sql`AND FALSE` : Prisma.sql`AND i.channel_id IN (${Prisma.join([...channelIds])})`;
    return Prisma.sql`(i.year, i.month) >= (${first.year}::int, ${first.month}::int) AND (i.year, i.month) <= (${last.year}::int, ${last.month}::int) ${channelSql}`;
};

const orderSql = (sortBy: SortBy, sortOrder: SortOrder): Prisma.Sql => {
    const direction = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    // D05: sort columns come from this whitelist. BR10 tie-breaks: name, then sku.
    if (sortBy === "name") return Prisma.sql`sc.name ${direction}, sc.sku ASC`;
    if (sortBy === "sku") return Prisma.sql`sc.sku ${direction}`;
    return Prisma.sql`COALESCE(t.total, 0) ${direction}, sc.name ASC, sc.sku ASC`;
};

const sign = (difference: number): Trend => (difference > 0 ? "UP" : difference < 0 ? "DOWN" : "STABLE");

/** BR7: one decimal; null when the previous month is 0. */
const percentage = (difference: number, previous: number): number | null => {
    if (previous === 0) return null;
    const rounded = Math.round((difference / previous) * 1000) / 10;
    return rounded === 0 ? 0 : rounded;
};

const buildMonths = (window: SalesAnalyticsWindow, quantities: ReadonlyMap<string, number>): ResponseSalesAnalyticsMonthDTO[] => {
    let previous = quantities.get(periodKey(window.previous)) ?? 0;
    return window.periods.map((period) => {
        const quantity = quantities.get(periodKey(period)) ?? 0;
        const difference = quantity - previous;
        const month = { year: period.year, month: period.month, quantity, percentage: percentage(difference, previous), trend: sign(difference) };
        previous = quantity;
        return month;
    });
};

type ReadRowsInput = {
    scope: SalesAnalyticsScope;
    window: SalesAnalyticsWindow;
    channelIds: readonly number[] | null;
    sortBy: SortBy;
    sortOrder: SortOrder;
    /** Rows to skip and take. Omit for every row (reports, after the count check). */
    page?: { skip: number; take: number };
};

type RawRow = {
    n: number;
    id: string | null;
    sku: string | null;
    name: string | null;
    category_name: string | null;
    size: number | null;
    unit_name: string | null;
    s_year: number | null;
    s_month: number | null;
    s_qty: bigint | null;
};

/** The SQL returns one line per FG and month, FG in page order: fold the lines into one FgRow per FG. */
const groupFgRows = (raw: readonly RawRow[], window: SalesAnalyticsWindow): FgRow[] => {
    const rows: FgRow[] = [];
    let quantities = new Map<string, number>();
    let current: FgRow | null = null;
    const close = () => {
        if (current === null) return;
        current.months = buildMonths(window, quantities);
        current.total_quantity = current.months.reduce((sum, month) => sum + month.quantity, 0);
        rows.push(current);
    };
    for (const row of raw) {
        if (row.id === null || row.sku === null || row.name === null) continue;
        if (current === null || current.item_id !== row.id) {
            close();
            quantities = new Map();
            current = { item_id: row.id, sku: row.sku, name: row.name, category_name: row.category_name, size: row.size, unit_name: row.unit_name, months: [], total_quantity: 0 };
        }
        if (row.s_year !== null && row.s_month !== null && row.s_qty !== null) {
            quantities.set(periodKey({ year: row.s_year, month: row.s_month }), Number(row.s_qty));
        }
    }
    close();
    return rows;
};

/** One SQL: scope, grouped monthly sums, total, order, page, count. FG rows in order plus the scope count. */
export const readFgRows = async (db: SalesAnalyticsDb, input: ReadRowsInput): Promise<{ rows: FgRow[]; total: number }> => {
    const first = input.window.periods[0] as Period;
    const pageSql = input.page === undefined ? Prisma.empty : Prisma.sql`WHERE rn > ${input.page.skip}::bigint AND rn <= ${input.page.skip + input.page.take}::bigint`;
    const raw = await db.$queryRaw<RawRow[]>(Prisma.sql`
        WITH scope AS (${scopeSql(input.scope)}),
        sums AS (
            SELECT i.item_id, i.year, i.month, SUM(i.qty)::bigint AS qty
            FROM item_issuances i
            JOIN scope sc ON sc.id = i.item_id
            WHERE i.item_type = 'FG' AND ${issuanceRangeSql(input.window, input.channelIds)}
            GROUP BY i.item_id, i.year, i.month
        ),
        totals AS (
            SELECT s.item_id, SUM(s.qty) FILTER (WHERE (s.year, s.month) >= (${first.year}::int, ${first.month}::int)) AS total
            FROM sums s
            GROUP BY s.item_id
        ),
        ordered AS (
            SELECT sc.*, ROW_NUMBER() OVER (ORDER BY ${orderSql(input.sortBy, input.sortOrder)}) AS rn
            FROM scope sc
            LEFT JOIN totals t ON t.item_id = sc.id
        ),
        page AS (SELECT * FROM ordered ${pageSql}),
        cnt AS (SELECT COUNT(*)::int AS n FROM scope)
        SELECT cnt.n, p.id, p.sku, p.name, p.category_name, p.size, p.unit_name,
               s.year AS s_year, s.month AS s_month, s.qty AS s_qty
        FROM cnt
        LEFT JOIN page p ON TRUE
        LEFT JOIN sums s ON s.item_id = p.id
        ORDER BY p.rn, s.year, s.month`);

    return { rows: groupFgRows(raw, input.window), total: raw[0]?.n ?? 0 };
};

/** Scope size only: the report cap check runs before any row read (S18). */
export const countScope = async (db: SalesAnalyticsDb, scope: SalesAnalyticsScope): Promise<number> => {
    const [row] = await db.$queryRaw<Array<{ n: number }>>(Prisma.sql`SELECT COUNT(*)::int AS n FROM (${scopeSql(scope)}) AS scope`);
    return row?.n ?? 0;
};

/** BR8: monthly totals of the tab scope, without search, sort, or page. */
export const readSummary = async (
    db: SalesAnalyticsDb,
    tab: Tab,
    window: SalesAnalyticsWindow,
    channelIds: readonly number[] | null,
): Promise<ResponseSalesAnalyticsSummaryItemDTO[]> => {
    const raw = await db.$queryRaw<Array<{ year: number; month: number; qty: bigint }>>(Prisma.sql`
        WITH scope AS (${scopeSql({ tab })})
        SELECT i.year AS year, i.month AS month, SUM(i.qty)::bigint AS qty
        FROM item_issuances i
        JOIN scope sc ON sc.id = i.item_id
        WHERE i.item_type = 'FG' AND ${issuanceRangeSql(window, channelIds)}
        GROUP BY i.year, i.month`);
    const quantities = new Map(raw.map((row) => [periodKey({ year: row.year, month: row.month }), Number(row.qty)]));
    let previous = quantities.get(periodKey(window.previous)) ?? 0;
    return window.periods.map((period) => {
        const quantity = quantities.get(periodKey(period)) ?? 0;
        const difference = quantity - previous;
        const item = { year: period.year, month: period.month, quantity, previous_quantity: previous, difference, percentage: percentage(difference, previous), trend: sign(difference) };
        previous = quantity;
        return item;
    });
};

const toItem = (row: FgRow): ResponseSalesAnalyticsDTO => ({
    item_id: row.item_id,
    sku: row.sku,
    name: row.name,
    category_name: row.category_name,
    size: row.size,
    unit_name: row.unit_name,
    months: row.months,
    total_quantity: row.total_quantity,
});

/**
 * One page of FG rows with monthly quantities, MoM, and the window total.
 * @throws ValidationError (422) when the period is out of range or a channel code is unknown.
 */
export const list = async (query: QuerySalesAnalyticsDTO, now: Date = new Date()): Promise<ResponseSalesAnalyticsListDTO> => {
    const window = resolveWindow(query, now);
    const channelIds = await resolveChannelIds(prisma, query.channel_codes);
    const scope = { tab: query.tab, search: query.search };
    const { skip, take } = GetPagination(query.page, query.take);
    // A page past the last row answers from the count alone: no page bound reaches SQL.
    const count = await countScope(prisma, scope);
    const { rows, total } = skip >= count
        ? { rows: [], total: count }
        : await readFgRows(prisma, { scope, window, channelIds, sortBy: query.sort_by, sortOrder: query.sort_order, page: { skip, take } });
    return {
        items: rows.map(toItem),
        total,
        page: query.page,
        take: query.take,
        query: {
            tab: query.tab,
            ...(query.start_year !== undefined && { start_year: query.start_year }),
            ...(query.start_month !== undefined && { start_month: query.start_month }),
            ...(query.end_year !== undefined && { end_year: query.end_year }),
            ...(query.end_month !== undefined && { end_month: query.end_month }),
            ...(query.channel_codes !== undefined && { channel_codes: query.channel_codes }),
            ...(query.search !== undefined && { search: query.search }),
            sort_by: query.sort_by,
            sort_order: query.sort_order,
        },
        periods: window.periods,
    };
};

/**
 * Monthly totals of the tab scope (BR8).
 * @throws ValidationError (422) when the period is out of range or a channel code is unknown.
 */
export const summary = async (query: QuerySalesAnalyticsSummaryDTO, now: Date = new Date()): Promise<ResponseSalesAnalyticsSummaryDTO> => {
    const window = resolveWindow(query, now);
    const channelIds = await resolveChannelIds(prisma, query.channel_codes);
    return { periods: window.periods, summary: await readSummary(prisma, query.tab, window, channelIds) };
};

/** BR6, D1: every channel, also inactive ones, for the filter. */
export const channels = async (): Promise<ResponseSalesAnalyticsChannelListDTO> =>
    prisma.issuanceChannel.findMany({ select: { code: true, name: true, is_active: true }, orderBy: [{ name: "asc" }, { code: "asc" }] });
