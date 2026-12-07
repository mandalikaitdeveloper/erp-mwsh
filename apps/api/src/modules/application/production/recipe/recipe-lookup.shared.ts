import { Prisma, type ItemType } from "@prisma/client";
import type { ResponseProductionRecipeLookupItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { containsPattern } from "./recipe-read.shared.js";
import { conversionIdsOf, optionsOfComponent, readConversionTrees, unitOptionsByComponent } from "../../../../lib/recipe-write.js";

// The component combobox of the recipe sheet (docs/modules/production/recipe/README.md BR6, BR18; api.md → Queries).
// A component is a live item with Others off: an RM item, or an FG item with "Rencanakan Pembelian" on (BR6).
// The rule is the save rule (componentReason in src/lib/recipe-write.ts). The FG item of the recipe is excluded.

export type RecipeLookupQuery = {
    page: number;
    take: number;
    search?: string;
    recipe_item_id?: string;
};

type ReadDb = Pick<Prisma.TransactionClient, "$queryRaw" | "unitConversion">;

export type RecipeLookupResult = {
    items: ResponseProductionRecipeLookupItemDTO[];
    total: number;
};

/**
 * One statement for the page and its exact total (D09). The total counts every eligible row, so a page
 * past the last row answers no items with the same total. Rows are ordered by SKU, then id (D10).
 */
export async function findRecipeComponents(db: ReadDb, query: RecipeLookupQuery): Promise<RecipeLookupResult> {
    const conditions: Prisma.Sql[] = [
        Prisma.sql`i.deleted_at IS NULL`,
        Prisma.sql`i.is_others = FALSE`,
        Prisma.sql`(i.type = 'RM' OR (i.type = 'FG' AND i.plan_purchase = TRUE))`,
    ];
    if (query.recipe_item_id !== undefined) conditions.push(Prisma.sql`i.id <> ${query.recipe_item_id}`);
    if (query.search) {
        const pattern = containsPattern(query.search);
        conditions.push(Prisma.sql`(i.sku ILIKE ${pattern} ESCAPE '\\' OR i.name ILIKE ${pattern} ESCAPE '\\')`);
    }
    const where = Prisma.join(conditions, " AND ");
    const rows = await db.$queryRaw<Array<{
        item_id: string | null;
        sku: string | null;
        name: string | null;
        unit: string | null;
        type: ItemType | null;
        unit_id: number | null;
        unit_conversion_id: number | null;
        total: number;
    }>>`
        WITH eligible AS (
            SELECT i.id, i.sku, i.name, i.type, i.unit_id, i.unit_conversion_id, u.name AS unit
            FROM items i
            JOIN units u ON u.id = i.unit_id
            WHERE ${where}
        ),
        total AS (SELECT COUNT(*)::int AS total FROM eligible)
        SELECT p.id AS item_id, p.sku, p.name, p.unit, p.type, p.unit_id, p.unit_conversion_id, t.total
        FROM total t
        LEFT JOIN LATERAL (
            SELECT e.id, e.sku, e.name, e.unit, e.type, e.unit_id, e.unit_conversion_id
            FROM eligible e
            ORDER BY e.sku ASC, e.id ASC
            LIMIT ${query.take} OFFSET ${(query.page - 1) * query.take}
        ) p ON TRUE`;
    const total = rows[0]?.total ?? 0;
    const page = rows.flatMap((row) => (
        row.item_id === null || row.sku === null || row.name === null || row.unit === null || row.type === null || row.unit_id === null
            ? []
            : [{ item_id: row.item_id, sku: row.sku, name: row.name, unit: row.unit, type: row.type, unit_id: row.unit_id, unit_conversion_id: row.unit_conversion_id }]
    ));
    // BR43: the unit options of the page, from one read of the levels in the same snapshot.
    const trees = await readConversionTrees(db, conversionIdsOf(page));
    const optionsByItem = unitOptionsByComponent(
        page.map((row) => ({ id: row.item_id, unit_id: row.unit_id, unit_conversion_id: row.unit_conversion_id, unit: { name: row.unit } })),
        trees,
    );
    const items = page.map((row): ResponseProductionRecipeLookupItemDTO => ({
        item_id: row.item_id,
        sku: row.sku,
        name: row.name,
        unit: row.unit,
        type: row.type,
        unit_options: optionsOfComponent(optionsByItem, row.item_id),
    }));
    return { items, total };
}
