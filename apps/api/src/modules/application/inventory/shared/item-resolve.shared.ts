import { Prisma } from "@prisma/client";

/** The menu that reads a slug; a legacy slug resolves only in the menu of its source (IM21). */
export type ItemMenuSource = "FG" | "RM";

type SlugReader = Pick<Prisma.TransactionClient, "$queryRaw">;

/**
 * Maps each slug to its item id in one query (D09). The canonical slug (`items.slug`) wins; otherwise
 * the legacy slug of the menu's source (`item_legacy_refs`, IM18, IM21). A slug that matches nothing is
 * absent from the map. No lock: the caller locks the ids with lib/item-lock.ts and checks the state after.
 */
export const resolveItemIds = async (
    db: SlugReader,
    slugs: readonly string[],
    source: ItemMenuSource,
): Promise<Map<string, string>> => {
    const unique = [...new Set(slugs)];
    if (unique.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ slug: string; id: string; canonical: boolean }>>(Prisma.sql`
        SELECT i.slug, i.id, TRUE AS canonical FROM items i WHERE i.slug = ANY(${unique}::text[])
        UNION ALL
        SELECT r.source_slug AS slug, r.item_id AS id, FALSE AS canonical
        FROM item_legacy_refs r
        WHERE r.source = CAST(${source} AS "ItemLegacySource") AND r.source_slug = ANY(${unique}::text[])
    `);
    const resolved = new Map<string, string>();
    for (const row of rows) if (row.canonical) resolved.set(row.slug, row.id);
    for (const row of rows) if (!row.canonical && !resolved.has(row.slug)) resolved.set(row.slug, row.id);
    return resolved;
};

export const resolveItemId = async (db: SlugReader, slug: string, source: ItemMenuSource): Promise<string | null> =>
    (await resolveItemIds(db, [slug], source)).get(slug) ?? null;
