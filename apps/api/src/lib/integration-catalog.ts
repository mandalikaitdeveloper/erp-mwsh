import { Prisma } from "@prisma/client";
import {
    encodeIntegrationCatalogCursor,
    type IntegrationCatalogFullCursor, type IntegrationCatalogIncrementalCursor, type IntegrationCatalogPage,
    type QueryIntegrationCatalogDTO,
} from "@erp/shared/integration/catalog/catalog.schema";

type KeysetRow = { updated_at: Date; slug: string };
type InsensitiveContains = { contains: string; mode: "insensitive" };

export type CatalogFilterWhere = {
    code?: { in: string[] };
    OR?: Array<{ code: InsensitiveContains } | { name: InsensitiveContains }>;
};
export type FullWhere = { deleted_at: null; slug?: { gt: string } };
export type IncrementalWhere = {
    updated_at: { gt: Date };
    OR?: Array<{ updated_at: { gt: Date } } | { updated_at: Date; slug: { gt: string } }>;
};
export type CatalogListArgs = {
    mode: "full" | "incremental";
    where: { AND: [FullWhere | IncrementalWhere, CatalogFilterWhere] };
    orderBy: Array<{ slug: "asc" } | { updated_at: "asc" }>;
    take: number;
};

// Filter Ecommerce (beberapa SKU sekaligus + pencarian); digabung AND agar tidak bentrok dengan OR keyset.
export const catalogFilterWhere = (query: { codes?: string[]; search?: string }): CatalogFilterWhere => ({
    ...(query.codes ? { code: { in: query.codes } } : {}),
    ...(query.search
        ? { OR: [{ code: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] }
        : {}),
});

// Full sync keyset by slug: delete/update di tengah run tidak menggeser record lain (R2-F2).
export const fullWhere = (cursor?: IntegrationCatalogFullCursor): FullWhere =>
    cursor ? { deleted_at: null, slug: { gt: cursor.slug } } : { deleted_at: null };

// Incremental keyset (updated_at, slug): row yang di-update pindah ke akhir tanpa menggeser row lain.
export const incrementalWhere = (since: Date, cursor?: IntegrationCatalogIncrementalCursor): IncrementalWhere =>
    cursor
        ? {
            updated_at: { gt: since },
            OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, slug: { gt: cursor.slug } }],
        }
        : { updated_at: { gt: since } };

export const catalogListArgs = (query: QueryIntegrationCatalogDTO): CatalogListArgs => {
    const filter = catalogFilterWhere(query);
    if (query.updated_since) {
        const cursor = query.cursor?.mode === "incremental" ? query.cursor : undefined;
        return {
            mode: "incremental",
            where: { AND: [incrementalWhere(query.updated_since, cursor), filter] },
            orderBy: [{ updated_at: "asc" }, { slug: "asc" }],
            take: query.take + 1,
        };
    }
    const cursor = query.cursor?.mode === "full" ? query.cursor : undefined;
    return { mode: "full", where: { AND: [fullWhere(cursor), filter] }, orderBy: [{ slug: "asc" }], take: query.take + 1 };
};

// Makes the LIKE wildcards of a search term literal (PostgreSQL's default escape character is the backslash).
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export type CatalogFgQuery = { mode: "full" | "incremental"; sql: Prisma.Sql };

// The FG catalog reads items with an FG role row (api.md "Integration API", IM22). `deleted_at` of a live
// row is NULL; a row whose FG role was removed, or whose item is in Trash, is a tombstone with the later of
// the two times. The incremental timestamp is the latest of the item, its role row, and the removal.
// A stored tombstone (item_catalog_tombstones, IM22) fills in for an FG that left the items table; it is
// skipped while its item still exists, so a row never appears twice.
const FG_LIVE_COLUMNS = Prisma.sql`
    i.slug AS slug, i.sku AS code, i.name AS name, d.gender::text AS gender, i.status::text AS status,
    sz.size::float8 AS size, c.name AS category, u.name AS unit, d.description AS description,
    i.is_others AS is_others, i.created_at AS created_at,
    GREATEST(i.updated_at, d.updated_at, d.removed_at, i.deleted_at) AS updated_at,
    GREATEST(i.deleted_at, d.removed_at) AS deleted_at`;
const FG_LIVE_FROM = Prisma.sql`
    FROM items i
    JOIN finish_good_details d ON d.item_id = i.id
    LEFT JOIN finish_good_sizes sz ON sz.id = d.size_id
    LEFT JOIN item_categories c ON c.id = i.category_id
    LEFT JOIN units u ON u.id = i.unit_id`;
const snapshotTime = (key: string) => Prisma.raw(`(t.snapshot->>'${key}')::timestamptz AT TIME ZONE 'UTC'`);

export const catalogFgQuery = (query: QueryIntegrationCatalogDTO): CatalogFgQuery => {
    const liveFilter = [
        ...(query.codes ? [Prisma.sql`i.sku = ANY(${query.codes}::text[])`] : []),
        ...(query.search ? [Prisma.sql`(i.sku ILIKE ${`%${escapeLike(query.search)}%`} OR i.name ILIKE ${`%${escapeLike(query.search)}%`})`] : []),
    ];
    const tombstoneFilter = [
        ...(query.codes ? [Prisma.sql`t.sku = ANY(${query.codes}::text[])`] : []),
        ...(query.search ? [Prisma.sql`(t.sku ILIKE ${`%${escapeLike(query.search)}%`} OR t.name ILIKE ${`%${escapeLike(query.search)}%`})`] : []),
    ];
    const and = (parts: Prisma.Sql[]) => (parts.length > 0 ? Prisma.sql`AND ${Prisma.join(parts, " AND ")}` : Prisma.empty);
    const limit = query.take + 1;

    if (!query.updated_since) {
        const cursor = query.cursor?.mode === "full" ? query.cursor : undefined;
        return {
            mode: "full",
            sql: Prisma.sql`
                SELECT ${FG_LIVE_COLUMNS} ${FG_LIVE_FROM}
                WHERE i.deleted_at IS NULL AND d.removed_at IS NULL
                ${cursor ? Prisma.sql`AND i.slug > ${cursor.slug}` : Prisma.empty}
                ${and(liveFilter)}
                ORDER BY i.slug ASC
                LIMIT ${limit}`,
        };
    }
    const cursor = query.cursor?.mode === "incremental" ? query.cursor : undefined;
    const keyset = cursor
        ? Prisma.sql`AND (m.updated_at > ${cursor.updated_at} OR (m.updated_at = ${cursor.updated_at} AND m.slug > ${cursor.slug}))`
        : Prisma.empty;
    return {
        mode: "incremental",
        sql: Prisma.sql`
            SELECT m.* FROM (
                SELECT ${FG_LIVE_COLUMNS} ${FG_LIVE_FROM}
                WHERE TRUE ${and(liveFilter)}
                UNION ALL
                SELECT t.slug, t.sku, t.name, t.snapshot->>'gender', t.snapshot->>'status',
                       (t.snapshot->>'size')::float8, t.snapshot->>'category', t.snapshot->>'unit', t.snapshot->>'description',
                       COALESCE((t.snapshot->>'is_others')::boolean, FALSE), ${snapshotTime("created_at")},
                       GREATEST(${snapshotTime("updated_at")}, t.deleted_at), t.deleted_at
                FROM item_catalog_tombstones t
                WHERE NOT EXISTS (SELECT 1 FROM items x WHERE x.id = t.fg_id) ${and(tombstoneFilter)}
            ) m
            WHERE m.updated_at > ${query.updated_since} ${keyset}
            ORDER BY m.updated_at ASC, m.slug ASC
            LIMIT ${limit}`,
    };
};

// rows diambil take + 1 agar next_cursor diketahui tanpa count.
export const nextPage = <R extends KeysetRow, T>(
    rows: R[], take: number, toDTO: (row: R) => T, mode: "full" | "incremental", serverTime: Date,
): IntegrationCatalogPage<T> => {
    const page = rows.slice(0, take);
    const last = page.at(-1);
    const next_cursor = rows.length > take && last
        ? encodeIntegrationCatalogCursor(
            mode === "full" ? { mode, slug: last.slug } : { mode, updated_at: last.updated_at, slug: last.slug },
        )
        : null;
    return { items: page.map(toDTO), next_cursor, server_time: serverTime };
};
