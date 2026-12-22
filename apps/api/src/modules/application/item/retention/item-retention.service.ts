import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";

// Retention of items in Trash (BR9, D11). An item in Trash for 90 days moves to `items_archive`;
// an archive row older than 365 days is deleted. Each call handles one batch in one transaction (D14).

export const ITEM_RETENTION_BATCH = 500;
export const ITEM_TRASH_RETENTION_DAYS = 90;
export const ITEM_ARCHIVE_RETENTION_DAYS = 365;

const DAY_MS = 86_400_000;
const cutoffOf = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

type Tx = Prisma.TransactionClient;

// BR13, BR19, BR26, D11: an item with issuance, item stock history (balance, movement, transfer line, or opname line), a
// recipe, forecast history (S8), or a use as component is never a retention candidate. The checks are in one fragment, so the candidate read and
// the re-check read the same rule. BR19 / item-stock data.md → Delete strategy (S7c1, S7c2): `stock_transfer_items.item_id`
// and `stock_opname_items.item_id` are Restrict keys, so an item with such a line must be skipped, or the batch fails on that key.
const UNREFERENCED = Prisma.sql`
          AND NOT EXISTS (SELECT 1 FROM item_issuances WHERE item_issuances.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM item_stock_balances WHERE item_stock_balances.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM item_stock_movements WHERE item_stock_movements.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM stock_transfer_items WHERE stock_transfer_items.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM stock_opname_items WHERE stock_opname_items.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM production_recipes WHERE production_recipes.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM production_recipe_lines WHERE production_recipe_lines.component_item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM forecasts WHERE forecasts.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM fg_safety_stocks WHERE fg_safety_stocks.item_id = items.id)`;

/**
 * Moves one batch of Trash items to `items_archive`, in three statements (D14, F2, flow.md → Lock order):
 * 1. Candidates come from a plain read, so `LIMIT` counts only items that may move.
 * 2. The candidates lock in id order. A restore that runs in parallel either waits (then finds no row) or commits first.
 * 3. A new read after the lock keeps the rows that are still in Trash, past the cutoff, and unreferenced. A recipe
 *    save that committed during the wait is seen here, so the item is skipped and no batch fails on the FK.
 * The copy and the delete take the rows of step 3. The Restrict FK stays the last guard.
 */
export async function archiveItemBatch(tx: Tx, now: Date, limit: number): Promise<number> {
    const cutoff = cutoffOf(now, ITEM_TRASH_RETENTION_DAYS);
    const candidates = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items
        WHERE deleted_at < ${cutoff} ${UNREFERENCED}
        ORDER BY id
        LIMIT ${limit}`;
    if (candidates.length === 0) return 0;
    const candidateIds = candidates.map((row) => row.id);
    await tx.$queryRaw`
        SELECT id FROM items
        WHERE id = ANY(${candidateIds}::text[])
        ORDER BY id
        FOR UPDATE`;
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items
        WHERE id = ANY(${candidateIds}::text[]) AND deleted_at < ${cutoff} ${UNREFERENCED}
        ORDER BY id`;
    if (locked.length === 0) return 0;
    const ids = locked.map((row) => row.id);

    await tx.$executeRaw`
        INSERT INTO items_archive (
            id, sku, type, name, category_id, unit_id, status, description, size_id, gender,
            min_stock, is_others, plan_purchase, special_test_required, version, updated_by, created_at, updated_at, deleted_at, archived_at
        )
        SELECT
            id, sku, type, name, category_id, unit_id, status, description, size_id, gender,
            min_stock, is_others, plan_purchase, special_test_required, version, updated_by, created_at, updated_at, deleted_at, ${now}
        FROM items
        WHERE id = ANY(${ids}::text[]) AND deleted_at < ${cutoff}
        ON CONFLICT (id) DO NOTHING`;
    // S8 BR6: the parameter row of an FG item is configuration, not history. Its Restrict key goes with the item; a forecast
    // or safety stock row (history) keeps the item out of the batch above.
    await tx.$executeRaw`DELETE FROM finish_good_forecast_params WHERE item_id = ANY(${ids}::text[])`;
    return tx.$executeRaw`DELETE FROM items WHERE id = ANY(${ids}::text[]) AND deleted_at < ${cutoff}`;
}

export const archiveTrashedItems = (now: Date, limit: number = ITEM_RETENTION_BATCH): Promise<number> =>
    prisma.$transaction((tx) => archiveItemBatch(tx, now, limit), { maxWait: 10_000, timeout: 60_000 });

// Deletes one batch of archive rows older than 365 days. The SKU of such a row is free since the archive step (BR2).
export const purgeItemArchive = (now: Date, limit: number = ITEM_RETENTION_BATCH): Promise<number> => {
    const cutoff = cutoffOf(now, ITEM_ARCHIVE_RETENTION_DAYS);
    return prisma.$executeRaw`
        DELETE FROM items_archive
        WHERE id IN (
            SELECT id FROM items_archive
            WHERE archived_at < ${cutoff}
            ORDER BY id
            LIMIT ${limit}
        )`;
};
