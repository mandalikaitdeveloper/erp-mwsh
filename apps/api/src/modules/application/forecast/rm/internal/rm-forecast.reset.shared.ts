import { Prisma } from "@prisma/client";
import { logActivityForTransaction, type AuditActor } from "../../../../../lib/activity-logger.js";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { hasKey } from "../../../../../lib/utils/has-key.js";
import type {
    QueryForecastRmDTO,
    ResponseForecastRmResetDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmResetDb } from "./rm-forecast.db.shared.js";
import { generalWorkOrderSql } from "./rm-work-order-source.shared.js";
import { findExcludedOthersItemIds, lockWritableItem } from "./rm-write-eligibility.shared.js";

// The Work Order guard reads item Work Orders only (`item_id`, BR3). An old RM Work Order never blocks a reset.
const assertNoPurchaseAllocations = async (
    tx: Prisma.TransactionClient,
    month: number,
    year: number,
    ownerIds?: string[],
    exactPeriod = false,
    skippedOwnerIds: string[] = [],
): Promise<void> => {
    if (ownerIds?.length === 0) return;
    const owner = Prisma.raw("item_id");
    // Share the Work Order lock with PO allocation writers before checking references.
    const orders = await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
        SELECT id FROM rm_work_orders
        WHERE ${generalWorkOrderSql()} AND ${owner} IS NOT NULL AND ${exactPeriod
            ? Prisma.sql`year = ${year} AND month = ${month}`
            : Prisma.sql`(year > ${year} OR (year = ${year} AND month >= ${month}))`}
        ${ownerIds ? Prisma.sql`AND ${owner} IN (${Prisma.join(ownerIds)})` : Prisma.empty}
        ${skippedOwnerIds.length > 0 ? Prisma.sql`AND ${owner} NOT IN (${Prisma.join(skippedOwnerIds)})` : Prisma.empty}
        ORDER BY id FOR UPDATE
    `);
    if (orders.length === 0) return;
    const allocation = await tx.pOWorkOrderAllocation.findFirst({
        where: { work_order_id: { in: orders.map((row) => row.id) } },
        select: { po_item: { select: { po: { select: { slug: true, po_number: true, status: true } } } } },
    });
    if (allocation) {
        const po = allocation.po_item.po;
        throw new ConflictError(
            `Forecast tidak dapat direset karena Work Order digunakan PO ${po.po_number ?? po.slug} (${po.status})`,
            "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
        );
    }
};

export const periodForwardRm = (
    month: number,
    year: number,
): Prisma.RMForecastWhereInput => ({
    OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const resettableRmPeriod = (
    month: number,
    year: number,
): Prisma.RMForecastWhereInput => ({
    status: { not: "FINALIZED" },
    ...periodForwardRm(month, year),
});

type ForecastItemPeriodKey = { item_id: string; month: number; year: number };

export const buildForecastItemKeyWhere =(keys: ForecastItemPeriodKey[]): Prisma.RMForecastWhereInput => ({
    OR: keys.map(({ item_id, month, year }) => ({ item_id, month, year })),
});

const buildSafetyStockItemResetWhere = (keys: ForecastItemPeriodKey[]): Prisma.RMSafetyStockWhereInput => ({
    OR: keys.map(({ item_id, month, year }) => ({ item_id, month, year })),
});

/** Locks the unfinalized item rows of `where` in item id order and returns their keys. */
const lockResetItemForecasts = async (
    tx: Prisma.TransactionClient,
    where: Prisma.RMForecastWhereInput,
): Promise<ForecastItemPeriodKey[]> => {
    const rows = (await tx.rMForecast.findMany({
        where,
        select: { item_id: true, month: true, year: true },
        orderBy: [{ item_id: "asc" }, { year: "asc" }, { month: "asc" }],
    })).filter(hasKey("item_id"));
    if (rows.length === 0) return [];
    return tx.$queryRaw<ForecastItemPeriodKey[]>`
        SELECT item_id, month, year
        FROM "rm_forecasts"
        WHERE (${Prisma.join(
            rows.map((row) => Prisma.sql`(item_id = ${row.item_id} AND month = ${row.month} AND year = ${row.year})`),
            " OR ",
        )})
          AND status <> 'FINALIZED'
        ORDER BY item_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
};

// BE-SEC-04: the excluded Others items among the items that have a forecast row for `where`. A bulk write skips them.
const excludedItemIdsOfForecastRows = async (
    tx: Prisma.TransactionClient,
    where: Prisma.RMForecastWhereInput,
): Promise<string[]> => {
    const rows = (await tx.rMForecast.findMany({ where, select: { item_id: true }, distinct: ["item_id"] })).filter(hasKey("item_id"));
    if (rows.length === 0) return [];
    const others = await tx.item.findMany({
        where: { id: { in: rows.map((row) => row.item_id) }, is_others: true },
        select: { id: true, type: true, is_others: true },
    });
    return [...(await findExcludedOthersItemIds(tx, others))];
};

/** Deletes the unfinalized item forecast and safety rows of one period. Old RM rows never change (BR3, BR20). */
export const deleteForecastRmByPeriod = async (
    db: ForecastRmResetDb,
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    return db.$transaction(async (tx) => {
        const periodWhere: Prisma.RMForecastWhereInput = { month, year, item_id: { not: null } };
        // An excluded Others item stays out of the delete and counts in skipped_count, as `total` still includes it.
        const excludedItemIds = await excludedItemIdsOfForecastRows(tx, periodWhere);
        await assertNoPurchaseAllocations(tx, month, year, undefined, true, excludedItemIds);
        const where: Prisma.RMForecastWhereInput = {
            ...periodWhere,
            ...(excludedItemIds.length > 0 ? { item_id: { notIn: excludedItemIds, not: null } } : {}),
            status: { not: "FINALIZED" },
        };
        const total = await tx.rMForecast.count({ where: periodWhere });
        const resettableRows = await lockResetItemForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({ where: buildForecastItemKeyWhere(resettableRows) })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockItemResetWhere(resettableRows) })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: total - resettableRows.length,
        };
        await logActivityForTransaction(
            tx,
            actor,
            "DELETE",
            `Forecast RM Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${month}/${year}`,
        );
        return result;
    });
};

export const resetForecastRmByRm = async (
    db: ForecastRmResetDb,
    itemId: string,
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> => {
    return db.$transaction(async (tx) => {
        // D14: the item and mode check runs in this transaction, before the first Work Order lock or delete. 404 for an
        // unknown, Trash, unplanned, or excluded item (BR1, BE-SEC-04).
        const item = await lockWritableItem(tx, itemId);
        await assertNoPurchaseAllocations(tx, month, year, [item.id]);
        const scopedWhere: Prisma.RMForecastWhereInput = {
            item_id: item.id,
            ...periodForwardRm(month, year),
        };
        const where: Prisma.RMForecastWhereInput = {
            item_id: item.id,
            ...resettableRmPeriod(month, year),
        };
        const scopedCount = await tx.rMForecast.count({ where: scopedWhere });
        const resettableRows = await lockResetItemForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({ where: buildForecastItemKeyWhere(resettableRows) })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockItemResetWhere(resettableRows) })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count:
                scopedCount > 0 && resettableRows.length === 0 ? 1 : 0,
        };
        await logActivityForTransaction(
            tx,
            actor,
            "DELETE",
            `Forecast RM Reset RM: SKU ${item.sku} -${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};

export const bulkResetForecastRm = async (
    db: ForecastRmResetDb,
    itemIds: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> => {
    const requestedItemIds = [...new Set(itemIds)];
    return db.$transaction(async (tx) => {
        const items = await tx.item.findMany({
            where: { id: { in: requestedItemIds }, deleted_at: null },
            select: { id: true, type: true, is_others: true },
        });
        // BE-SEC-04, D14: an excluded Others item is skipped, not a failure. The excluded set is computed in this
        // transaction. It never reaches touchedItemIds, so skipped_count counts it. An unknown id counts the same way.
        const excludedItemIds = await findExcludedOthersItemIds(tx, items);
        const eligibleItemIds = items.filter((item) => !excludedItemIds.has(item.id)).map((item) => item.id);
        await assertNoPurchaseAllocations(tx, month, year, eligibleItemIds);
        const where: Prisma.RMForecastWhereInput = {
            item_id: { in: eligibleItemIds },
            ...resettableRmPeriod(month, year),
        };
        const resettableRows = await lockResetItemForecasts(tx, where);
        const touchedItemIds = new Set(resettableRows.map((row) => row.item_id));
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({ where: buildForecastItemKeyWhere(resettableRows) })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockItemResetWhere(resettableRows) })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedItemIds.length - touchedItemIds.size,
        };
        await logActivityForTransaction(
            tx,
            actor,
            "DELETE",
            `Forecast RM Bulk Reset: ${requestedItemIds.length} item diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak ditemukan atau tidak resettable)`,
        );
        return result;
    });
};
