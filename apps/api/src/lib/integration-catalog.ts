import {
    encodeIntegrationCatalogCursor, encodeIntegrationCatalogFgCursor,
    type IntegrationCatalogPage, type QueryIntegrationCatalogDTO, type QueryIntegrationFGCatalogDTO,
} from "@erp/shared/integration/catalog/catalog.schema";

// The keyset column. The outlet catalog keys by `slug`; the FG catalog keys by the item `sku` (S11 BR3).
// The key also picks the column of the `codes` filter: `code` for an outlet, `sku` for an item.
export type CatalogKey = "slug" | "sku";
type KeyOf<K extends CatalogKey, V> = { [P in K]: V };
type CodeColumn<K extends CatalogKey> = K extends "sku" ? "sku" : "code";

type KeysetRow<K extends CatalogKey> = { updated_at: Date } & KeyOf<K, string>;
type InsensitiveContains = { contains: string; mode: "insensitive" };
export type CatalogCursor<K extends CatalogKey> =
    | ({ mode: "full" } & KeyOf<K, string>)
    | ({ mode: "incremental"; updated_at: Date } & KeyOf<K, string>);
type CatalogQuery<K extends CatalogKey> = Omit<QueryIntegrationCatalogDTO | QueryIntegrationFGCatalogDTO, "cursor"> & { cursor?: CatalogCursor<K> };

export type CatalogFilterWhere<K extends CatalogKey> =
    { [P in CodeColumn<K>]?: { in: string[] } } & {
        OR?: Array<{ [P in CodeColumn<K>]: InsensitiveContains } | { name: InsensitiveContains }>;
    };
export type FullWhere<K extends CatalogKey> = { deleted_at: null } & { [P in K]?: { gt: string } };
export type IncrementalWhere<K extends CatalogKey> = {
    updated_at: { gt: Date };
    OR?: Array<{ updated_at: { gt: Date } } | ({ updated_at: Date } & KeyOf<K, { gt: string }>)>;
};
export type CatalogListArgs<K extends CatalogKey> = {
    mode: "full" | "incremental";
    where: { AND: [FullWhere<K> | IncrementalWhere<K>, CatalogFilterWhere<K>] };
    orderBy: Array<KeyOf<K, "asc"> | { updated_at: "asc" }>;
    take: number;
};

const codeColumnOf = <K extends CatalogKey>(key: K): CodeColumn<K> => (key === "sku" ? "sku" : "code") as CodeColumn<K>;

// Filter Ecommerce (beberapa SKU sekaligus + pencarian); digabung AND agar tidak bentrok dengan OR keyset.
export const catalogFilterWhere = <K extends CatalogKey>(
    key: K, query: { codes?: string[]; search?: string },
): CatalogFilterWhere<K> => {
    const column = codeColumnOf(key);
    return {
        ...(query.codes ? { [column]: { in: query.codes } } : {}),
        ...(query.search
            ? { OR: [{ [column]: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] }
            : {}),
    } as CatalogFilterWhere<K>;
};

// Full sync keyset by key: delete/update di tengah run tidak menggeser record lain (R2-F2).
export const fullWhere = <K extends CatalogKey>(key: K, cursor?: CatalogCursor<K> & { mode: "full" }): FullWhere<K> =>
    (cursor ? { deleted_at: null, [key]: { gt: cursor[key] } } : { deleted_at: null }) as FullWhere<K>;

// Incremental keyset (updated_at, key): row yang di-update pindah ke akhir tanpa menggeser row lain.
export const incrementalWhere = <K extends CatalogKey>(
    key: K, since: Date, cursor?: CatalogCursor<K> & { mode: "incremental" },
): IncrementalWhere<K> =>
    cursor
        ? {
            updated_at: { gt: since },
            OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, [key]: { gt: cursor[key] } } as { updated_at: Date } & KeyOf<K, { gt: string }>],
        }
        : { updated_at: { gt: since } };

export const catalogListArgs = <K extends CatalogKey>(key: K, query: CatalogQuery<K>): CatalogListArgs<K> => {
    const filter = catalogFilterWhere(key, query);
    if (query.updated_since) {
        const cursor = query.cursor?.mode === "incremental" ? query.cursor : undefined;
        return {
            mode: "incremental",
            where: { AND: [incrementalWhere(key, query.updated_since, cursor), filter] },
            orderBy: [{ updated_at: "asc" }, { [key]: "asc" } as KeyOf<K, "asc">],
            take: query.take + 1,
        };
    }
    const cursor = query.cursor?.mode === "full" ? query.cursor : undefined;
    return { mode: "full", where: { AND: [fullWhere(key, cursor), filter] }, orderBy: [{ [key]: "asc" } as KeyOf<K, "asc">], take: query.take + 1 };
};

const encodeCursor = <K extends CatalogKey>(key: K, mode: "full" | "incremental", last: KeysetRow<K>): string => {
    if (key === "sku") {
        const sku = (last as KeysetRow<"sku">).sku;
        return encodeIntegrationCatalogFgCursor(mode === "full" ? { mode, sku } : { mode, updated_at: last.updated_at, sku });
    }
    const slug = (last as KeysetRow<"slug">).slug;
    return encodeIntegrationCatalogCursor(mode === "full" ? { mode, slug } : { mode, updated_at: last.updated_at, slug });
};

// rows diambil take + 1 agar next_cursor diketahui tanpa count.
export const nextPage = <K extends CatalogKey, R extends KeysetRow<K>, T>(
    key: K, rows: R[], take: number, toDTO: (row: R) => T, mode: "full" | "incremental", serverTime: Date,
): IntegrationCatalogPage<T> => {
    const page = rows.slice(0, take);
    const last = page.at(-1);
    const next_cursor = rows.length > take && last ? encodeCursor(key, mode, last) : null;
    return { items: page.map(toDTO), next_cursor, server_time: serverTime };
};
