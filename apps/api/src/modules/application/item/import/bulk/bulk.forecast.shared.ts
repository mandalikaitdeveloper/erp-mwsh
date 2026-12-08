import type { Prisma } from "@prisma/client";
import { FORECAST_LEAD_TIME_DEFAULT, FORECAST_SAFETY_PERCENTAGE_DEFAULT, FORECAST_Z_VALUE_DEFAULT } from "@erp/shared/item/item.schema";
import { readGroupSnapshot, writeGroupHistory } from "../../shared/item-forecast.shared.js";
import type { ItemImportRecord } from "../import.schema.js";

// S8 BR6, BR7, BR12: the forecast part of one import batch. A fixed number of statements for any batch size (D09).
// Lock order (flow.md): the groups of the batch first, in id order, as the group save of Settings does; then the items.

/** Lock the groups the batch names, in id order. Returns the ids that still exist (a group can go after the preview). */
export const lockBatchGroups = async (tx: Prisma.TransactionClient, groupIds: string[]): Promise<Set<string>> => {
    if (groupIds.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM forecast_groups WHERE id = ANY(${groupIds}::text[]) ORDER BY id FOR UPDATE`;
    return new Set(rows.map((row) => row.id));
};

/** The group each stored item is in now, read after the item locks. An item without a parameter row has none. */
export const readStoredGroups = async (tx: Prisma.TransactionClient, itemIds: string[]): Promise<Map<string, string | null>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await tx.finishGoodForecastParam.findMany({
        where: { item_id: { in: itemIds } },
        select: { item_id: true, forecast_group_id: true },
    });
    return new Map(rows.map((row) => [row.item_id!, row.forecast_group_id]));
};

export type WrittenForecastRow = { id: string; record: ItemImportRecord };

/**
 * Write the parameter rows and the group attaches of the written FG rows. Every written FG item gets a parameter row: the
 * defaults for a new row, the stored values for an update (a blank cell keeps them). A group attach bumps the group
 * version once and writes one history row per group. The conditional update refuses an item that another writer moved
 * after the checks: the batch rolls back (a row error of the run).
 */
export const writeBatchForecast = async (
    tx: Prisma.TransactionClient,
    written: WrittenForecastRow[],
    storedGroups: Map<string, string | null>,
    actorEmail: string,
): Promise<void> => {
    if (written.length === 0) return;
    const ids = written.map((row) => row.id);
    const zs = written.map((row) => row.record.forecast?.z_value ?? null);
    const leads = written.map((row) => row.record.forecast?.lead_time ?? null);
    const safeties = written.map((row) => row.record.forecast?.safety_percentage ?? null);
    await tx.$executeRaw`
        INSERT INTO finish_good_forecast_params (item_id, item_type, z_value, lead_time, safety_percentage, created_at, updated_at)
        SELECT t.id, 'FG'::"ItemType", COALESCE(t.z, ${FORECAST_Z_VALUE_DEFAULT}::numeric), COALESCE(t.lead, ${FORECAST_LEAD_TIME_DEFAULT}::int),
            COALESCE(t.safety, ${FORECAST_SAFETY_PERCENTAGE_DEFAULT}::numeric), NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(${ids}::text[], ${zs}::numeric[], ${leads}::int[], ${safeties}::numeric[]) AS t(id, z, lead, safety)
        ON CONFLICT (item_id) DO NOTHING`;
    const withValues = written.filter((row) => {
        const forecast = row.record.forecast;
        return forecast && (forecast.z_value !== null || forecast.lead_time !== null || forecast.safety_percentage !== null);
    });
    if (withValues.length > 0) {
        await tx.$executeRaw`
            UPDATE finish_good_forecast_params AS p SET
                z_value = COALESCE(t.z, p.z_value), lead_time = COALESCE(t.lead, p.lead_time),
                safety_percentage = COALESCE(t.safety, p.safety_percentage), updated_at = NOW() AT TIME ZONE 'UTC'
            FROM unnest(${withValues.map((row) => row.id)}::text[], ${withValues.map((row) => row.record.forecast?.z_value ?? null)}::numeric[],
                ${withValues.map((row) => row.record.forecast?.lead_time ?? null)}::int[], ${withValues.map((row) => row.record.forecast?.safety_percentage ?? null)}::numeric[])
                AS t(id, z, lead, safety)
            WHERE p.item_id = t.id`;
    }

    // Only a row whose stored group differs joins: a row already in its group changes nothing, so the group keeps its version.
    const joins = written.flatMap((row) => {
        const groupId = row.record.forecast?.group_id ?? null;
        return groupId !== null && (storedGroups.get(row.id) ?? null) !== groupId ? [{ id: row.id, groupId }] : [];
    });
    if (joins.length === 0) return;
    const groupIds = [...new Set(joins.map((join) => join.groupId))].sort();
    const before = new Map<string, Awaited<ReturnType<typeof readGroupSnapshot>>>();
    for (const groupId of groupIds) before.set(groupId, await readGroupSnapshot(tx, groupId));
    await tx.$executeRaw`
        UPDATE forecast_groups SET version = version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE id = ANY(${groupIds}::text[])`;
    const attached = await tx.$queryRaw<Array<{ item_id: string }>>`
        UPDATE finish_good_forecast_params AS p SET
            forecast_group_id = t.group_id,
            reference_distribution_percentage = COALESCE(p.reference_distribution_percentage, p.distribution_percentage),
            updated_at = NOW() AT TIME ZONE 'UTC'
        FROM unnest(${joins.map((join) => join.id)}::text[], ${joins.map((join) => join.groupId)}::text[]) AS t(id, group_id)
        WHERE p.item_id = t.id AND (p.forecast_group_id IS NULL OR p.forecast_group_id = t.group_id)
        RETURNING p.item_id`;
    if (attached.length !== joins.length) throw new Error("An item changed its Forecast Group during the import batch");
    for (const groupId of groupIds) {
        await writeGroupHistory(tx, groupId, actorEmail, before.get(groupId)!, await readGroupSnapshot(tx, groupId), "Grup diubah melalui import item FG");
    }
};
