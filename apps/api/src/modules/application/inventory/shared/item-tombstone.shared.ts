import { Prisma } from "@prisma/client";

/**
 * IM22 (data.md "Delete strategy"): before clean Trash or retention deletes an item that ever had the FG
 * role, store its integration catalog snapshot. The JSON keys are the integration FG catalog shape
 * (packages/shared/src/integration/catalog/fg/fg.schema.ts), the same expression as the KA-0.4MM
 * tombstone of the backfill (migration 20261115030100_item_master_backfill). The wire `code` is the SKU.
 * `deleted_at` = the later of the Trash time and the FG role removal (api.md "Integration API").
 * A tombstone is immutable: an existing row is kept.
 */
export const writeCatalogTombstones = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<number> => {
    if (itemIds.length === 0) return 0;
    return tx.$executeRaw(Prisma.sql`
        INSERT INTO "item_catalog_tombstones" ("fg_id", "sku", "slug", "name", "deleted_at", "snapshot")
        SELECT i."id", i."sku", i."slug", i."name", gone."at",
               jsonb_build_object(
                 'slug', i."slug", 'code', i."sku", 'name', i."name", 'gender', d."gender"::TEXT,
                 'status', i."status"::TEXT, 'size', sz."size", 'category', c."name", 'unit', u."name",
                 'description', d."description", 'is_others', i."is_others",
                 'created_at', to_char(i."created_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                 'updated_at', to_char(i."updated_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                 'deleted_at', to_char(gone."at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
        FROM "items" i
        JOIN "finish_good_details" d ON d."item_id" = i."id"
        CROSS JOIN LATERAL (
            SELECT COALESCE(GREATEST(i."deleted_at", d."removed_at"), (NOW() AT TIME ZONE 'UTC')::timestamp(3)) AS "at"
        ) gone
        LEFT JOIN "finish_good_sizes" sz ON sz."id" = d."size_id"
        LEFT JOIN "item_categories" c ON c."id" = i."category_id"
        LEFT JOIN "units" u ON u."id" = i."unit_id"
        WHERE i."id" = ANY(${[...itemIds]}::text[])
        ON CONFLICT ("fg_id") DO NOTHING
    `);
};
