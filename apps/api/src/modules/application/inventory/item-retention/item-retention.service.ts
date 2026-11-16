import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { isPrismaForeignKeyError, isPrismaLockConflictError } from "../../../../lib/prisma-errors.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { writeCatalogTombstones } from "../shared/item-tombstone.shared.js";

/*
 * Item retention (data.md "Delete strategy", D11 rules 5-7, flow.md "Jobs and cross-module calls").
 * Archive: a trashed item older than 90 days with no Restrict reference moves to `items_archive`, one
 * transaction per item: lock (IM4) -> re-check -> copy the item and its role rows and legacy refs ->
 * catalog tombstone when the item ever had the FG role (IM22) -> delete the role rows (configuration
 * children cascade) -> delete the item (legacy refs cascade). `item_sku_registry` and
 * `item_catalog_tombstones` are never touched (IM1, IM22).
 * Purge: an archive row older than 365 days is hard deleted.
 * Both functions take `now`, so a test needs no clock fake, and move at most one batch per call.
 */

export const ARCHIVE_AFTER_DAYS = 90;
export const PURGE_AFTER_DAYS = 365;
export const ITEM_RETENTION_BATCH = 100;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Every Restrict (or No Action) foreign key that points at `items`, `finish_good_details`, or
 * `raw_material_details`, except the two role -> items keys that this job deletes itself (data.md "FK graph").
 * A role row shares the item id, so each column is compared with `items.id`. A test reads `pg_constraint` and
 * compares this list, so a new foreign key fails the test until the job checks it (soft-delete.md §5).
 * Cascade children (configuration, `item_issuances`, `item_legacy_refs`) go with the item, as in clean Trash.
 */
export const RETENTION_RESTRICT_REFERENCES = [
    { table: "item_stocks", column: "item_id" },
    { table: "stock_movements", column: "item_id" },
    { table: "stock_condition_documents", column: "item_id" },
    { table: "purchase_order_items", column: "rm_id" },
    { table: "supplier_materials", column: "raw_material_id" },
    { table: "fg_recipes", column: "fg_id" },
    { table: "forecasts", column: "fg_id" },
    { table: "prodev_projection_members", column: "fg_id" },
    { table: "prodev_projection_members", column: "reference_fg_id" },
    { table: "discontinue_anchors", column: "fg_id" },
    { table: "discontinue_anchors", column: "anchor_rm_id" },
    { table: "qc_handover_items", column: "fg_id" },
    { table: "fg_recipe_items", column: "rm_id" },
    { table: "rm_forecasts", column: "rm_id" },
    { table: "rm_work_orders", column: "rm_id" },
    { table: "rm_work_order_changes", column: "rm_id" },
    { table: "rm_recommendation_corrections", column: "rm_id" },
    { table: "rm_planning_notes", column: "rm_id" },
    { table: "rm_planning_note_revisions", column: "rm_id" },
    { table: "rm_anchor_group_items", column: "rm_id" },
    { table: "prodev_recommendation_corrections", column: "rm_id" },
    { table: "purchase_approval_corrections", column: "anchor_rm_id" },
] as const;

const IDENTIFIER = /^[a-z_]+$/;

/** The identifiers come from the constant above; the pattern guards a later edit (S-raw SQL rule). */
const noRestrictReference = (): Prisma.Sql =>
    Prisma.join(
        RETENTION_RESTRICT_REFERENCES.map(({ table, column }) => {
            if (!IDENTIFIER.test(table) || !IDENTIFIER.test(column)) throw new Error(`Invalid retention reference: ${table}.${column}`);
            return Prisma.sql`NOT EXISTS (SELECT 1 FROM ${Prisma.raw(`"${table}"`)} AS "r" WHERE ${Prisma.raw(`"r"."${column}"`)} = "i"."id")`;
        }),
        " AND ",
    );

const cutoffOf = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

export type ItemArchiveRun = { picked: number; archived: number; skipped: number };

/** Archives one trashed item. Returns false when it is not eligible any more or a reference appeared. */
const archiveOne = async (id: string, cutoff: Date): Promise<boolean> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // IM4: lock first. A restore or a stock writer that holds the lock commits before the re-check below.
            const locked = (await lockItems(tx, [id])).get(id);
            if (!locked || locked.deleted_at === null || locked.deleted_at >= cutoff) return false;
            const stillFree = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT "i"."id" FROM "items" AS "i" WHERE "i"."id" = ${id} AND ${noRestrictReference()}
            `;
            if (stillFree.length === 0) return false;
            const item = await tx.item.findUniqueOrThrow({
                where: { id },
                include: { fg_detail: true, rm_detail: true, legacy_refs: true },
            });
            const { fg_detail, rm_detail, legacy_refs, ...columns } = item;
            const snapshot: Prisma.InputJsonValue = JSON.parse(JSON.stringify({ fg_detail, rm_detail, legacy_refs })) as Prisma.InputJsonObject;
            await tx.itemArchive.create({
                data: {
                    id: columns.id, sku: columns.sku, slug: columns.slug, name: columns.name, status: columns.status,
                    category_id: columns.category_id, unit_id: columns.unit_id, is_others: columns.is_others,
                    updated_by: columns.updated_by, created_at: columns.created_at, updated_at: columns.updated_at,
                    deleted_at: item.deleted_at ?? cutoff, snapshot,
                },
            });
            if (fg_detail) await writeCatalogTombstones(tx, [id]);
            await tx.finishGoodDetail.deleteMany({ where: { item_id: id } });
            await tx.rawMaterialDetail.deleteMany({ where: { item_id: id } });
            await tx.item.delete({ where: { id } });
            return true;
        }, { maxWait: 10_000, timeout: 30_000 });
    } catch (err) {
        // A Restrict key is the backstop of the re-check; a lock conflict retries on the next run.
        if (isPrismaForeignKeyError(err) || isPrismaLockConflictError(err)) return false;
        throw err;
    }
};

/**
 * Moves one batch of trashed items older than 90 days to `items_archive`, oldest Trash first.
 * `skipped` counts items that were picked but kept (restored, referenced, or locked meanwhile).
 */
export const archiveTrashedItems = async (now: Date, batch: number = ITEM_RETENTION_BATCH): Promise<ItemArchiveRun> => {
    const cutoff = cutoffOf(now, ARCHIVE_AFTER_DAYS);
    const picked = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "i"."id" FROM "items" AS "i"
        WHERE "i"."deleted_at" < ${cutoff} AND ${noRestrictReference()}
        ORDER BY "i"."deleted_at", "i"."id"
        LIMIT ${batch}
    `;
    let archived = 0;
    for (const { id } of picked) {
        if (await archiveOne(id, cutoff)) archived += 1;
    }
    return { picked: picked.length, archived, skipped: picked.length - archived };
};

/** Hard deletes one batch of archive rows older than 365 days, oldest first. Returns the deleted count. */
export const purgeItemArchive = async (now: Date, batch: number = ITEM_RETENTION_BATCH): Promise<number> => {
    const cutoff = cutoffOf(now, PURGE_AFTER_DAYS);
    return prisma.$executeRaw`
        DELETE FROM "items_archive" WHERE "id" IN (
            SELECT "id" FROM "items_archive" WHERE "archived_at" < ${cutoff}
            ORDER BY "archived_at", "id" LIMIT ${batch}
        )
    `;
};
