import { Prisma } from "@prisma/client";
import type {
    ResponseRecommendationPurchaseEstimateRateDTO,
    ResponseRecommendationPurchaseEstimateRowDTO,
    ResponseRecommendationPurchaseEstimateTotalsDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { AppError, ValidationError } from "../../../../lib/errors.js";
import { RATE_STALE_MS } from "../../../../lib/exchange-rate.js";
import { round2 } from "../../../../lib/money.js";

/**
 * The reads and the money rules behind `GET unit/purchase-estimate` (purchase-estimate README BR3–BR5, api.md → Row set, Money rules).
 * The caller passes a read-only transaction and the ids of the WOs that the unit holds now (the snapshot state of the unit read).
 * `forecast/` may not import `purchase/` (A02), so the price, rate, and rounding rules are written here or live in `src/lib/`.
 * The statements do not grow with the number of rows (D09): the WO rows with item, unit, allocation sum, and preferred supplier are
 * ONE statement; the snapshot rows are one read by id; the live rate is one read. The ids travel as ONE array parameter.
 */

type Db = Prisma.TransactionClient;

/** The hard bound of the estimate read (S22, D10): the most WOs of one unit that the read loads (api.md → Limits). */
export const PURCHASE_ESTIMATE_MAX_ROWS = 2_000;

/** One WO row as the statement returns it. */
export type EstimateSourceRow = {
    work_order_id: number;
    item_id: string;
    sku: string;
    name: string;
    unit_name: string;
    quantity: Prisma.Decimal;
    /** Sum of (allocated − cancelled) over every allocation of the WO, any PO status. */
    allocated_qty: Prisma.Decimal;
    exchange_rate_history_id: string | null;
    /** The preferred supplier of the item; the four fields are null together when the item has none (or its supplier is deleted). */
    supplier_name: string | null;
    unit_price: Prisma.Decimal | null;
    currency: string | null;
    min_buy: Prisma.Decimal | null;
};

/** One row of the master rate table (`exchange_rate_history`): the snapshot of a WO or the latest live row. */
export type RateSource = {
    usd_sell: Prisma.Decimal;
    cny_sell: Prisma.Decimal;
    eur_sell: Prisma.Decimal;
    jpy_sell: Prisma.Decimal | null;
    fetched_at: Date;
};

const RATE_COLUMN = { USD: "usd_sell", CNY: "cny_sell", EUR: "eur_sell", JPY: "jpy_sell" } as const;

/**
 * Decimal with room for the product of two stored numbers: the global setting keeps 20 significant digits, and a quantity of
 * 16 whole digits times a price of 4 decimals needs more (the clone of `recipe-bom.utils.ts`, D07). The global setting stays.
 */
const Money = Prisma.Decimal.clone({ precision: 40 });

/** L373, D07: compare the Decimal with the safe-integer bound BEFORE `toNumber()`, which rounds a value just above the bound down to it. */
const wire = (value: Prisma.Decimal): number => {
    if (!value.isFinite() || value.abs().gt(Number.MAX_SAFE_INTEGER)) {
        throw new AppError("Nilai estimasi melebihi batas angka yang didukung", 500, "ESTIMATE_AMOUNT_OUT_OF_RANGE");
    }
    return value.toNumber();
};

/** The usable rate of a currency in one master row: a positive value, else null (IDR has no rate; a zero or missing column is not usable). */
const usableRate = (currency: string, record: RateSource | undefined | null): Prisma.Decimal | null => {
    if (!record || !(currency in RATE_COLUMN)) return null;
    const value = record[RATE_COLUMN[currency as keyof typeof RATE_COLUMN]];
    return value !== null && value.gt(0) ? value : null;
};

const rateOf = (
    currency: string,
    snapshot: RateSource | undefined,
    live: RateSource | null,
    nowMs: number,
): { rate: ResponseRecommendationPurchaseEstimateRateDTO; value: Prisma.Decimal } | null => {
    // BR5: the snapshot of the WO approval first. A snapshot is frozen on purpose, so it is never stale.
    const snapshotValue = usableRate(currency, snapshot);
    if (snapshot && snapshotValue) {
        return { value: snapshotValue, rate: { value: wire(snapshotValue), source: "SNAPSHOT", fetched_at: snapshot.fetched_at, stale: false } };
    }
    const liveValue = usableRate(currency, live);
    if (live && liveValue) {
        return { value: liveValue, rate: { value: wire(liveValue), source: "LIVE", fetched_at: live.fetched_at, stale: nowMs - live.fetched_at.getTime() > RATE_STALE_MS } };
    }
    return null;
};

/** IDR first, then the other currency codes in order (api.md → Money rules, Totals). */
const currencyOrder = (left: string, right: string): number =>
    left === right ? 0 : left === "IDR" ? -1 : right === "IDR" ? 1 : left < right ? -1 : 1;

/**
 * Builds the rows and the totals from the WO rows and the two rate sources (D5, D6, D7). Pure: the same inputs give the same output.
 * The rows keep the order of `rows`. Each row estimate and each IDR value is rounded half up to 2 decimals; each total is the sum of
 * the rounded rows. `nowMs` is the clock of the stale flag.
 */
export const buildPurchaseEstimate = (
    rows: readonly EstimateSourceRow[],
    snapshots: ReadonlyMap<string, RateSource>,
    live: RateSource | null,
    nowMs: number = Date.now(),
): { rows: ResponseRecommendationPurchaseEstimateRowDTO[]; totals: ResponseRecommendationPurchaseEstimateTotalsDTO } => {
    const amountByCurrency = new Map<string, Prisma.Decimal>();
    let idrTotal = new Money(0);
    const missing = new Set<string>();
    // One rate source per currency: the newest `fetched_at` among the rows of the currency (a row of an older snapshot never hides it).
    const sourceByCurrency = new Map<string, ResponseRecommendationPurchaseEstimateRateDTO>();
    let pricedCount = 0;

    const built = rows.map((row): ResponseRecommendationPurchaseEstimateRowDTO => {
        const remaining = Money.max(new Money(row.quantity).minus(row.allocated_qty), 0);
        const base = {
            work_order_id: row.work_order_id, item_id: row.item_id, sku: row.sku, name: row.name,
            quantity: wire(row.quantity), unit_name: row.unit_name, allocated_qty: wire(row.allocated_qty), remaining_qty: wire(remaining),
        };
        if (row.unit_price === null || row.currency === null) {
            return { ...base, supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, rate: null, idr_value: null };
        }
        pricedCount += 1;
        const estimate = round2(new Money(row.quantity).times(row.unit_price));
        amountByCurrency.set(row.currency, (amountByCurrency.get(row.currency) ?? new Money(0)).plus(estimate));
        const priced = {
            ...base, supplier_name: row.supplier_name, unit_price: wire(row.unit_price), currency: row.currency,
            min_buy: row.min_buy === null ? null : wire(row.min_buy), estimate: wire(estimate),
        };
        if (row.currency === "IDR") {
            idrTotal = idrTotal.plus(estimate);
            return { ...priced, rate: null, idr_value: priced.estimate };
        }
        const found = rateOf(row.currency, row.exchange_rate_history_id === null ? undefined : snapshots.get(row.exchange_rate_history_id), live, nowMs);
        if (!found) {
            missing.add(row.currency);
            return { ...priced, rate: null, idr_value: null };
        }
        const idrValue = round2(estimate.times(found.value));
        idrTotal = idrTotal.plus(idrValue);
        const known = sourceByCurrency.get(row.currency);
        if (!known || found.rate.fetched_at.getTime() > known.fetched_at.getTime()) sourceByCurrency.set(row.currency, found.rate);
        return { ...priced, rate: found.rate, idr_value: wire(idrValue) };
    });

    const currencies = [...amountByCurrency.keys()].sort(currencyOrder);
    return {
        rows: built,
        totals: {
            by_currency: currencies.map((currency) => ({ currency, amount: wire(amountByCurrency.get(currency) as Prisma.Decimal) })),
            idr_total: missing.size > 0 ? null : wire(idrTotal),
            missing_rate_currencies: [...missing].sort(),
            rate_sources: [...sourceByCurrency].sort(([left], [right]) => (left < right ? -1 : 1)).map(([currency, rate]) => ({ currency, ...rate })),
            row_count: rows.length,
            priced_count: pricedCount,
            unpriced_count: rows.length - pricedCount,
        },
    };
};

/**
 * The APPROVED WOs with quantity above 0 among `workOrderIds` (BR3), ordered by SKU, then WO id. One statement: the item, its unit, the
 * sum of (allocated − cancelled) over every allocation of any PO status (A24, in the item unit), and the preferred supplier of the item
 * whose supplier is not deleted (BR4; at most one row per item, `item_suppliers_one_preferred_per_item`).
 */
const loadSourceRows = async (db: Db, workOrderIds: readonly number[]): Promise<EstimateSourceRow[]> => {
    if (workOrderIds.length === 0) return [];
    return db.$queryRaw<EstimateSourceRow[]>(Prisma.sql`
        SELECT wo.id AS work_order_id, item.id AS item_id, item.sku, item.name, u.name AS unit_name, wo.quantity,
               COALESCE(alloc.placed, 0) AS allocated_qty, wo.exchange_rate_history_id,
               pref.supplier_name, pref.unit_price, pref.currency, pref.min_buy
        FROM "rm_work_orders" wo
        JOIN "items" item ON item.id = wo.item_id
        JOIN "units" u ON u.id = item.unit_id
        LEFT JOIN LATERAL (
            SELECT SUM(a.allocated_qty - a.cancelled_qty) AS placed
            FROM "po_work_order_allocations" a
            WHERE a.work_order_id = wo.id
        ) alloc ON TRUE
        LEFT JOIN LATERAL (
            SELECT s.name AS supplier_name, isu.unit_price, isu.currency::text AS currency, isu.min_buy
            FROM "item_suppliers" isu
            JOIN "suppliers" s ON s.id = isu.supplier_id AND s.deleted_at IS NULL
            WHERE isu.item_id = wo.item_id AND isu.is_preferred
            LIMIT 1
        ) pref ON TRUE
        WHERE wo.id = ANY(${[...workOrderIds]}::int[]) AND wo.status = 'APPROVED' AND wo.quantity > 0
        ORDER BY item.sku ASC, wo.id ASC`);
};

/** The latest master row by the `getLatest` rule (`jpy_sell` not null, newest `fetched_at`); no row is no error here (api.md → Money rules). */
const loadLiveRate = (db: Db): Promise<RateSource | null> =>
    db.exchangeRateHistory.findFirst({ where: { jpy_sell: { not: null } }, orderBy: { fetched_at: "desc" } });

/**
 * The rows and the totals of the WOs of an APPROVED unit. The rate reads run only when a priced foreign row needs them: the snapshot
 * rows by id, then the live row when some foreign row has no usable snapshot rate. The count of statements stays fixed (D09).
 */
export const loadUnitPurchaseEstimate = async (
    db: Db,
    workOrderIds: readonly number[],
    maxRows: number = PURCHASE_ESTIMATE_MAX_ROWS,
): Promise<{ rows: ResponseRecommendationPurchaseEstimateRowDTO[]; totals: ResponseRecommendationPurchaseEstimateTotalsDTO }> => {
    // S22, D10: the count is known before any read; above the bound nothing loads.
    if (workOrderIds.length > maxRows) {
        throw new ValidationError("Unit ini punya lebih dari 2.000 WO yang disetujui; estimasi tidak dapat dimuat.", undefined, 422, "PURCHASE_ESTIMATE_TOO_LARGE");
    }
    const source = await loadSourceRows(db, workOrderIds);
    const foreign = source.filter((row) => row.unit_price !== null && row.currency !== null && row.currency !== "IDR");
    const snapshotIds = [...new Set(foreign.flatMap((row) => (row.exchange_rate_history_id === null ? [] : [row.exchange_rate_history_id])))];
    const snapshotRows = snapshotIds.length === 0 ? [] : await db.exchangeRateHistory.findMany({ where: { id: { in: snapshotIds } } });
    const snapshots = new Map<string, RateSource>(snapshotRows.map((row) => [row.id, row]));
    const needsLive = foreign.some((row) => usableRate(row.currency as string, row.exchange_rate_history_id === null ? undefined : snapshots.get(row.exchange_rate_history_id)) === null);
    return buildPurchaseEstimate(source, snapshots, needsLive ? await loadLiveRate(db) : null);
};
