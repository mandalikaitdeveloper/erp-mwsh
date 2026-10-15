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
