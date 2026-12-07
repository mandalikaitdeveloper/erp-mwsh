import { Prisma } from "@prisma/client";
import type {
    ResponseProductionRecipeDTO,
    ResponseProductionRecipeLineDTO,
    ResponseProductionRecipeListDTO,
    ResponseProductionRecipeListItemDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { NotFoundError } from "../../../../lib/errors.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import {
    UNAVAILABLE,
    loadIssuanceSums,
    resolvePeriod,
    salesHistory,
    type IssuanceSums,
    type RecipePeriod,
} from "./recipe-history.shared.js";
import type { UnitOption } from "@erp/shared/lib/unit-ratio";
import {
    componentRefusals,
    conversionIdsOf,
    optionsOfComponent,
    readConversionTrees,
    unitOptionsByComponent,
    type ConversionTrees,
    type LockedItem,
    type RecipeLineReason,
} from "../../../../lib/recipe-write.js";
import { lineUnitFields, readSavedRecipe, requireFgRecipeTarget } from "./recipe-write.shared.js";

// Reads of the recipe list and of one recipe (docs/modules/production/recipe/README.md BR5, BR11, BR13;
// flow.md → Reads). The list reads in one REPEATABLE READ transaction, with a fixed number of statements (D09).

export type RecipeListQuery = ResponseProductionRecipeListDTO["query"];

type ItemWithUnit = Prisma.ItemGetPayload<{ include: { unit: true } }>;
const RECIPE_LINES_INCLUDE = {
    lines: { orderBy: { id: "asc" as const }, include: { component: { include: { unit: true } } } },
} satisfies Prisma.ProductionRecipeInclude;
type RecipeWithLines = Prisma.ProductionRecipeGetPayload<{ include: typeof RECIPE_LINES_INCLUDE }>;
type LineWithComponent = RecipeWithLines["lines"][number];

const invalidReasonOf = (reason: RecipeLineReason): ResponseProductionRecipeLineDTO["invalid_reason"] =>
    reason === "TRASHED" || reason === "OTHERS" || reason === "NOT_BOUGHT" ? reason : null;

/** The fields of an item that the recipe rules read (the same shape the save reads under its locks). */
export function toLockedItem(row: ItemWithUnit): LockedItem {
    return {
        id: row.id,
        sku: row.sku,
        name: row.name,
        type: row.type,
        status: row.status,
        deleted_at: row.deleted_at,
        version: row.version,
        is_others: row.is_others,
        plan_purchase: row.plan_purchase,
        unit: row.unit.name,
        unit_id: row.unit_id,
        unit_conversion_id: row.unit_conversion_id,
    };
}

/** The component rows of the given ids, read without locks. */
export async function readLockedItems(db: Prisma.TransactionClient, ids: string[]): Promise<Map<string, LockedItem>> {
    if (ids.length === 0) return new Map();
    const rows = await db.item.findMany({ where: { id: { in: ids } }, include: { unit: true } });
    return new Map(rows.map((row) => [row.id, toLockedItem(row)]));
}

/** BR11: a line whose component left the rules stays visible with `valid = false` and its reason. The rule is the save rule. */
export function withLineValidity<Line extends ResponseProductionRecipeLineDTO>(
    fgId: string,
    lines: Line[],
    components: Map<string, LockedItem>,
): Line[] {
    const refusals = componentRefusals(
        fgId,
        lines.map((line) => ({ component_item_id: line.component_item_id, quantity: line.quantity, use_size_calc: line.use_size_calc })),
        components,
    );
    return lines.map((line, index) => {
        const refusal = refusals.find((entry) => entry.index === index);
        return refusal ? { ...line, valid: false, invalid_reason: invalidReasonOf(refusal.reason) } : line;
    });
}

function toLine(row: LineWithComponent, optionsByItem: Map<string, UnitOption[]>): ResponseProductionRecipeLineDTO {
    return {
        id: row.id,
        component_item_id: row.component_item_id,
        component_sku: row.component.sku,
        component_name: row.component.name,
        component_unit: row.component.unit.name,
        component_type: row.component.type,
        quantity: Number(row.quantity),
        ...lineUnitFields(row, optionsOfComponent(optionsByItem, row.component_item_id)),
        use_size_calc: row.use_size_calc,
        valid: true,
        invalid_reason: null,
    };
}

/** A `contains` pattern for ILIKE: the LIKE wildcards of the text match themselves (bound, D04). */
export const containsPattern = (text: string): string => `%${escapeLike(text)}%`;

// The filter fields of the list. The table report takes the same fields (recipe.report, BR15).
export type RecipeListFilter = Partial<Pick<RecipeListQuery, "recipe_state" | "search" | "category_id" | "size" | "status">>;

// The filter of the list, as SQL. Every value is bound; the sort key comes from a closed set (D04, D05).
export function listConditions(query: RecipeListFilter): Prisma.Sql[] {
    const conditions: Prisma.Sql[] = [
        Prisma.sql`i.type = 'FG'`,
        Prisma.sql`i.deleted_at IS NULL`,
        // BR5: NEW_LAUNCHING is hidden from the list.
        Prisma.sql`i.status::text IN ('ACTIVE', 'DISCONTINUE')`,
    ];
    if (query.status) conditions.push(Prisma.sql`i.status::text = ${query.status}`);
    if (query.recipe_state === "with_recipe") conditions.push(Prisma.sql`r.item_id IS NOT NULL`);
    if (query.recipe_state === "without_recipe") conditions.push(Prisma.sql`r.item_id IS NULL`);
    if (query.category_id !== undefined) conditions.push(Prisma.sql`i.category_id = ${query.category_id}`);
    if (query.size !== undefined) {
        conditions.push(Prisma.sql`i.size_id IN (SELECT fs.id FROM finish_good_sizes fs WHERE fs.size = ${query.size})`);
    }
    if (query.search) {
        // BR13: the FG SKU or name, or a component SKU or name. LIKE wildcards in the search text match themselves.
        const pattern = containsPattern(query.search);
        conditions.push(Prisma.sql`(
            i.sku ILIKE ${pattern} ESCAPE '\\' OR i.name ILIKE ${pattern} ESCAPE '\\'
            OR EXISTS (
                SELECT 1 FROM production_recipe_lines l
                JOIN items c ON c.id = l.component_item_id
                WHERE l.recipe_item_id = i.id AND (c.sku ILIKE ${pattern} ESCAPE '\\' OR c.name ILIKE ${pattern} ESCAPE '\\')
            )
        )`);
    }
    return conditions;
}

const whereOf = (query: RecipeListQuery): Prisma.Sql => Prisma.join(listConditions(query), " AND ");

// BR13: "last update" is the recipe's update, or the item's update when it has no recipe.
function sortExpression(sortBy: RecipeListQuery["sortBy"]): Prisma.Sql {
    if (sortBy === "sku") return Prisma.sql`i.sku`;
    if (sortBy === "name") return Prisma.sql`i.name`;
    return Prisma.sql`COALESCE(r.updated_at, i.updated_at)`;
}

async function countListItems(db: Prisma.TransactionClient, query: RecipeListQuery): Promise<number> {
    const [row] = await db.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM items i
        LEFT JOIN production_recipes r ON r.item_id = i.id
        WHERE ${whereOf(query)}`;
    return row?.total ?? 0;
}

// The tie-break is the item id ascending, so an offset page never repeats or skips a row (D10).
async function listPageIds(db: Prisma.TransactionClient, query: RecipeListQuery): Promise<string[]> {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT i.id
        FROM items i
        LEFT JOIN production_recipes r ON r.item_id = i.id
        WHERE ${whereOf(query)}
        ORDER BY ${sortExpression(query.sortBy)} ${direction}, i.id ASC
        LIMIT ${query.take} OFFSET ${(query.page - 1) * query.take}`;
    return rows.map((row) => row.id);
}

function toListItem(
    item: ItemWithUnit,
    recipe: RecipeWithLines | undefined,
    sums: Map<string, number> | undefined,
    period: RecipePeriod,
    calculated: boolean,
    trees: ConversionTrees,
): ResponseProductionRecipeListItemDTO {
    const lines = recipe?.lines ?? [];
    // BR43: the list lines carry the unit fields; the unit list stays out of the list.
    const optionsByItem = unitOptionsByComponent(lines.map((line) => line.component), trees);
    const components = new Map(lines.map((line): [string, LockedItem] => [line.component_item_id, toLockedItem(line.component)]));
    const eligible = item.status === "ACTIVE";
    return {
        item_id: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit.name,
        status: item.status,
        description: recipe?.description ?? null,
        line_count: lines.length,
        lines: withLineValidity(item.id, lines.map((line) => toLine(line, optionsByItem)), components),
        updated_by: recipe?.updated_by ?? null,
        updated_at: recipe?.updated_at ?? item.updated_at,
        version: item.version,
        calculation: {
            period,
            // BR28: only an ACTIVE FG item shows its months; another status shows "FG tidak memenuhi syarat".
            eligible,
            history: salesHistory(period, sums, calculated && eligible),
            forecast: UNAVAILABLE,
            safety_stock: UNAVAILABLE,
        },
    };
}

/** One page of the list with its recipes and the "Sales" history (api.md → List). */
export async function listRecipeItems(db: Prisma.TransactionClient, query: RecipeListQuery): Promise<ResponseProductionRecipeListDTO> {
    const period = resolvePeriod(query);
    const total = await countListItems(db, query);
    const ids = await listPageIds(db, query);
    const itemRows = ids.length === 0 ? [] : await db.item.findMany({ where: { id: { in: ids } }, include: { unit: true } });
    const itemById = new Map(itemRows.map((row) => [row.id, row]));
    const recipeRows = ids.length === 0
        ? []
        : await db.productionRecipe.findMany({ where: { item_id: { in: ids } }, include: RECIPE_LINES_INCLUDE });
    const recipeById = new Map(recipeRows.map((recipe) => [recipe.item_id, recipe]));
    // F1: the levels of every component conversion of the page, in the same snapshot (flow.md → Reads).
    const trees = await readConversionTrees(db, conversionIdsOf(recipeRows.flatMap((recipe) => recipe.lines.map((line) => line.component))));
    // The "Sales" block is not calculated for the tab "Belum Ada Resep" (api.md → Queries).
    const calculated = query.recipe_state !== "without_recipe";
    const activeIds = ids.filter((id) => itemById.get(id)?.status === "ACTIVE");
    const sums: IssuanceSums = calculated ? await loadIssuanceSums(db, activeIds, period) : new Map();
    const items = ids.flatMap((id) => {
        const item = itemById.get(id);
        return item ? [toListItem(item, recipeById.get(id), sums.get(id), period, calculated, trees)] : [];
    });
    return { items, total, page: query.page, take: query.take, query };
}

/** One recipe for the edit sheet (api.md → Detail). An FG item without a recipe answers an empty recipe. */
export async function readRecipeDetail(db: Prisma.TransactionClient, itemId: string): Promise<ResponseProductionRecipeDTO> {
    const row = await db.item.findUnique({ where: { id: itemId }, include: { unit: true } });
    if (!row) throw new NotFoundError("Item tidak ditemukan", "ITEM_NOT_FOUND");
    const fg = requireFgRecipeTarget(toLockedItem(row));
    const header = await db.productionRecipe.findUnique({ where: { item_id: fg.id } });
    const detail = await readSavedRecipe(db, fg, header ?? { description: null, updated_by: null, updated_at: row.updated_at }, fg.version);
    const components = await readLockedItems(db, detail.lines.map((line) => line.component_item_id));
    return { ...detail, lines: withLineValidity(fg.id, detail.lines, components) };
}
