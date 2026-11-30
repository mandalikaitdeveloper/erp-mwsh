import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";

// Retention of items in Trash (BR9, D11). An item in Trash for 90 days moves to `items_archive`;
// an archive row older than 365 days is deleted. Each call handles one batch in one transaction (D14).

export const ITEM_RETENTION_BATCH = 500;
export const ITEM_TRASH_RETENTION_DAYS = 90;
export const ITEM_ARCHIVE_RETENTION_DAYS = 365;

const DAY_MS = 86_400_000;
const cutoffOf = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

type Tx = Prisma.TransactionClient;

/**
 * Locks the candidate rows in id order, copies them to `items_archive`, and deletes them with the same
 * age condition. A restore that runs in parallel either waits for this batch (then finds no row) or
 * commits first (PostgreSQL re-checks the locked row, `deleted_at` is null, and the row is skipped).
 * An item with issuance, a recipe, or a use as component is never a candidate (BR13, BR26, D11); the Restrict FK is the last guard.
 */
export async function archiveItemBatch(tx: Tx, now: Date, limit: number): Promise<number> {
    const cutoff = cutoffOf(now, ITEM_TRASH_RETENTION_DAYS);
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM items
        WHERE deleted_at < ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM item_issuances WHERE item_issuances.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM production_recipes WHERE production_recipes.item_id = items.id)
          AND NOT EXISTS (SELECT 1 FROM production_recipe_lines WHERE production_recipe_lines.component_item_id = items.id)
        ORDER BY id
        LIMIT ${limit}
        FOR UPDATE`;
    if (locked.length === 0) return 0;
    const ids = locked.map((row) => row.id);

    await tx.$executeRaw`
        INSERT INTO items_archive (
            id, sku, type, name, category_id, unit_id, status, description, size_id, gender,
            min_stock, is_others, plan_purchase, version, updated_by, created_at, updated_at, deleted_at, archived_at
        )
        SELECT
            id, sku, type, name, category_id, unit_id, status, description, size_id, gender,
            min_stock, is_others, plan_purchase, version, updated_by, created_at, updated_at, deleted_at, ${now}
        FROM items
        WHERE id = ANY(${ids}::text[]) AND deleted_at < ${cutoff}
        ON CONFLICT (id) DO NOTHING`;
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
