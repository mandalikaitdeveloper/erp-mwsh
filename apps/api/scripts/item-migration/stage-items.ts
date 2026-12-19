import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "../../src/lib/utils/normalize-slug.js";
import { ITEM_CATEGORY_NAME_MAX } from "./blockers.js";
import type { ControlTotal } from "./control-totals.js";
import type { PlannedItem } from "./identity-map.js";
import { itemDescription, rmWithoutBarcodeLabel } from "./item-label.js";
import { pairedFgSql } from "./pair-sql.js";
import { asTotal, chunksOf, MigrationRefusal, SCRIPT_ACTOR, type Stage, type StageContext } from "./stage.js";

/** Stage 1 (data.md §1, BR1, BR2, BR5, BR6): item categories, then one item per FG and per unpaired RM. */
export const itemsStage: Stage = {
    name: "items",

    async run(context) {
        const { tx, identity, overlay, snapshot } = context;
        const source = await loadItemSource(tx);
        assertRequiredFields(identity.items, source);

        const categoryIdByName = await writeCategories(tx, source);
        // The snapshot holds the pairs of the PAIR rows too (Q42); the legacy table is not changed.
        const hasLivePairedRm = new Set(snapshot.rms.filter((rm) => rm.paired_fg_id !== null && rm.deleted_at === null).map((rm) => rm.paired_fg_id!));

        const rows: Prisma.ItemCreateManyInput[] = identity.items.map((item) => {
            const id = crypto.randomUUID();
            context.itemIdByRef.set(item.ref, id);
            const base = { id, sku: item.sku!, name: item.name, status: item.status!, deleted_at: item.deleted_at, updated_by: SCRIPT_ACTOR };
            // S12e BR25: the item keeps the source timestamps; a paired RM has no item of its own, so its FG gives them.
            if (item.type === "FG") {
                const fg = source.fgById.get(item.source_id)!;
                return {
                    ...base, created_at: fg.created_at, updated_at: fg.updated_at, type: "FG", category_id: categoryIdByName.get(nameKey(source.fgCategoryName.get(fg.category_id!)!))!, unit_id: overlay.units.get(`FG:${fg.id}`) ?? fg.unit_id!,
                    description: fg.description, size_id: fg.size_id!, gender: fg.gender, is_others: fg.is_others && !overlay.not_others.has(fg.id),
                    plan_purchase: hasLivePairedRm.has(fg.id),
                };
            }
            const rm = source.rmById.get(item.source_id)!;
            return {
                ...base, created_at: rm.created_at, updated_at: rm.updated_at ?? rm.created_at, type: "RM", category_id: categoryIdByName.get(nameKey(source.rmCategoryName.get(rm.raw_mat_categories_id!)!))!, unit_id: rm.unit_id!,
                min_stock: rm.min_stock, is_others: rm.is_others, plan_purchase: false,
            };
        });
        for (const chunk of chunksOf(rows)) await tx.item.createMany({ data: chunk });
    },

    async totals({ tx }) {
        const [source] = await tx.$queryRaw<Array<Record<string, number>>>`
            SELECT
                ((SELECT count(*) FROM finish_goods) + (SELECT count(*) FROM raw_materials rm WHERE ${pairedFgSql()} IS NULL))::int AS items,
                (SELECT count(*) FROM finish_goods)::int AS items_fg,
                (SELECT count(*) FROM raw_materials rm WHERE ${pairedFgSql()} IS NULL)::int AS items_rm,
                (SELECT count(DISTINCT lower(btrim(name))) FROM (
                    SELECT name FROM finish_good_categories UNION ALL SELECT name FROM raw_mat_categories) category)::int AS categories`;
        const [target] = await tx.$queryRaw<Array<Record<string, number>>>`
            SELECT
                (SELECT count(*) FROM items)::int AS items,
                (SELECT count(*) FROM items WHERE type = 'FG')::int AS items_fg,
                (SELECT count(*) FROM items WHERE type = 'RM')::int AS items_rm,
                (SELECT count(DISTINCT lower(btrim(name))) FROM item_categories WHERE lower(btrim(name)) IN (
                    SELECT lower(btrim(name)) FROM finish_good_categories UNION SELECT lower(btrim(name)) FROM raw_mat_categories))::int AS categories`;
        const names = ["items", "items_fg", "items_rm", "categories"] as const;
        return names.map((name): ControlTotal => ({ name, source: asTotal(source![name]!), target: asTotal(target![name]!) }));
    },
};

type ItemSource = Awaited<ReturnType<typeof loadItemSource>>;

const nameKey = (name: string): string => name.trim().toLowerCase();

/** The legacy columns that the item rows need. FG and RM masters are a few hundred rows: one read each (D09). */
async function loadItemSource(tx: StageContext["tx"]) {
    const fgs = await tx.finishGood.findMany({
        select: { id: true, category_id: true, unit_id: true, size_id: true, gender: true, description: true, is_others: true, created_at: true, updated_at: true },
    });
    const rms = await tx.rawMaterial.findMany({
        select: { id: true, raw_mat_categories_id: true, unit_id: true, min_stock: true, is_others: true, paired_fg_id: true, deleted_at: true, created_at: true, updated_at: true },
    });
    const fgCategories = await tx.finishGoodCategory.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } });
    const rmCategories = await tx.rawMatCategories.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } });
    return {
        fgs, rms, fgCategories, rmCategories,
        fgById: new Map(fgs.map((fg) => [fg.id, fg] as const)),
        rmById: new Map(rms.map((rm) => [rm.id, rm] as const)),
        fgCategoryName: new Map(fgCategories.map((category) => [category.id, category.name] as const)),
        rmCategoryName: new Map(rmCategories.map((category) => [category.id, category.name] as const)),
    };
}

/**
 * `items` needs a category and a unit for every item, and a size for an FG (NOT NULL columns and CHECK
 * `items_type_fields_check`). The legacy columns are nullable, and the dry run does not list such rows, so the
 * write transaction checks them before its first insert and stops with the SKU list.
 */
function assertRequiredFields(items: readonly PlannedItem[], source: ItemSource): void {
    const problems: string[] = [];
    for (const item of items) {
        const missing: string[] = [];
        if (item.type === "FG") {
            const fg = source.fgById.get(item.source_id)!;
            if (fg.category_id === null) missing.push("kategori");
            if (fg.unit_id === null) missing.push("unit");
            if (fg.size_id === null) missing.push("size");
        } else {
            const rm = source.rmById.get(item.source_id)!;
            if (rm.raw_mat_categories_id === null) missing.push("kategori");
            if (rm.unit_id === null) missing.push("unit");
        }
        if (missing.length > 0) problems.push(`  - ${itemDescription(item.type, item.sku ?? rmWithoutBarcodeLabel(item.name, item.source_id))}: tanpa ${missing.join(", ")}`);
    }
    if (problems.length > 0) {
        throw new MigrationRefusal([`DITOLAK: ${problems.length} FG/RM belum lengkap untuk menjadi item, tidak ada yang ditulis.`, ...problems]);
    }
}

/**
 * One item category per distinct `lower(trim(name))` (BR5); the first spelling wins: FG categories by id, then RM
 * categories by id. Categories that no item uses are copied too. A category that already exists with the same
 * name is reused; a new slug never collides with an existing slug.
 */
async function writeCategories(tx: StageContext["tx"], source: ItemSource): Promise<Map<string, number>> {
    const existing = await tx.itemCategory.findMany({ select: { id: true, slug: true, name: true } });
    const idByName = new Map<string, number>(existing.map((row) => [nameKey(row.name), row.id] as const));
    const usedSlugs = new Set(existing.map((row) => row.slug));

    const fresh: Array<{ slug: string; name: string }> = [];
    const seen = new Set(idByName.keys());
    for (const category of [...source.fgCategories, ...source.rmCategories]) {
        const name = category.name.trim();
        if (seen.has(nameKey(name))) continue;
        seen.add(nameKey(name));
        const base = normalizeSlug(name) || "kategori";
        let slug = base;
        // `item_categories.slug` holds 100 characters: the base shrinks to leave room for the suffix (CODE review r1, s3-F2).
        for (let suffix = 2; usedSlugs.has(slug); suffix += 1) slug = `${base.slice(0, ITEM_CATEGORY_NAME_MAX - String(suffix).length - 1)}-${suffix}`;
        usedSlugs.add(slug);
        fresh.push({ slug, name });
    }
    for (const chunk of chunksOf(fresh)) await tx.itemCategory.createMany({ data: chunk });

    const created = await tx.itemCategory.findMany({ where: { slug: { in: fresh.map((row) => row.slug) } }, select: { id: true, name: true } });
    for (const row of created) idByName.set(nameKey(row.name), row.id);
    return idByName;
}
