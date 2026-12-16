import { Prisma, type ItemType } from "@prisma/client";
import type { ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { conversionRatios, lineRatio, readLevels } from "../recipe/recipe-bom.item.shared.js";
import { VALID_SNAPSHOT_WHERE } from "../rm/internal/rm-work-order.shared.js";
import { computeAnchorNeeds, effectiveQuantityByItem, NEED_DECIMALS, priceInIdr, type DiscontinueRecipeLine } from "./discontinue.calc.utils.js";

/** Reads of the Discontinue views; the anchor and the material features share them. */
export type DiscontinueDb = Prisma.TransactionClient;

/**
 * N3: every anchor write and every Work Order save of one month takes this lock first, so a Work Order
 * save never reads anchors that an open anchor write of the same month will change.
 */
export const lockDiscontinuePeriod = async (tx: Prisma.TransactionClient, month: number, year: number): Promise<void> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`forecast-discontinue:${year}-${month}`}::text, 0))`;
};

/** BR2: a counted recipe component is live, not Others, and not an excluded forecast SKU (ID5). */
export const COUNTED_ITEM_WHERE = {
    deleted_at: null,
    is_others: false,
    sku: { notIn: [...EXCLUDED_FORECAST_SKUS] },
} satisfies Prisma.ItemWhereInput;

/** BR2 as SQL over an alias `c` (the component item); the material candidate count (S18) shares it with the recipe read. */
export const COUNTED_ITEM_SQL =Prisma.sql`c.deleted_at IS NULL AND c.is_others = false AND NOT (c.sku = ANY(${[...EXCLUDED_FORECAST_SKUS]}::text[]))`;

/** BR1: a Discontinue FG item is an FG item with status DISCONTINUE, not in Trash, with one counted recipe line or more. */
export const DISCONTINUE_FG_WHERE = {
    type: "FG",
    status: "DISCONTINUE",
    deleted_at: null,
    recipes: { some: { lines: { some: { component: COUNTED_ITEM_WHERE } } } },
} satisfies Prisma.ItemWhereInput;

/** One counted component of a Discontinue FG item, in its stock unit. */
export type DiscontinueRecipeItem = {
    item_id: string;
    item_type: ItemType;
    sku: string;
    name: string;
    uom: string | null;
    /** BR3 effective recipe quantity in the stock unit. */
    effective: Prisma.Decimal;
};

type RecipeLineRow = {
    recipe_item_id: string;
    component_item_id: string;
    component_type: ItemType;
    sku: string;
    name: string;
    uom: string | null;
    quantity: Prisma.Decimal;
    use_size_calc: boolean;
    unit_id: number | null;
    component_unit_id: number;
    component_conversion_id: number | null;
    fg_size: number | null;
};

/**
 * Counted recipe components per FG item (BR2, BR3), in two statements for every FG item of the call (D09): the lines with
 * their component and FG size, then the conversion levels of the components. Sorted by SKU. The recipe write keeps every
 * line unit inside its component's conversion (recipe BR46), so `lineRatio` never misses.
 */
export const loadDiscontinueRecipes = async (db: DiscontinueDb, fgItemIds: string[]): Promise<Map<string, DiscontinueRecipeItem[]>> => {
    if (fgItemIds.length === 0) return new Map();
    const lines = await db.$queryRaw<RecipeLineRow[]>(Prisma.sql`
        SELECT l.recipe_item_id, l.component_item_id, c.type AS component_type, c.sku, c.name, u.name AS uom,
               l.quantity, l.use_size_calc, l.unit_id,
               c.unit_id AS component_unit_id, c.unit_conversion_id AS component_conversion_id, sz.size AS fg_size
        FROM production_recipe_lines l
        JOIN items c ON c.id = l.component_item_id
        JOIN items fg ON fg.id = l.recipe_item_id
        LEFT JOIN finish_good_sizes sz ON sz.id = fg.size_id
        LEFT JOIN units u ON u.id = c.unit_id
        WHERE l.recipe_item_id = ANY(${fgItemIds}::text[]) AND ${COUNTED_ITEM_SQL}
        ORDER BY l.recipe_item_id, c.sku, l.id
    `);
    const conversionIds = [...new Set(lines.flatMap((line) => (line.component_conversion_id === null ? [] : [line.component_conversion_id])))];
    const ratios = conversionRatios(lines, conversionIds.length > 0 ? await readLevels(db, conversionIds) : []);

    const linesByFg = new Map<string, RecipeLineRow[]>();
    for (const line of lines) linesByFg.set(line.recipe_item_id, [...(linesByFg.get(line.recipe_item_id) ?? []), line]);
    return new Map([...linesByFg].map(([fgItemId, fgLines]) => {
        const effective = effectiveQuantityByItem(fgLines.map((line): DiscontinueRecipeLine => ({
            item_id: line.component_item_id,
            quantity: line.quantity.toFixed(),
            use_size_calc: line.use_size_calc,
            fg_size: line.fg_size,
            ratio: lineRatio(line, ratios),
        })));
        const seen = new Set<string>();
        const components = fgLines.flatMap((line) => {
            if (seen.has(line.component_item_id)) return [];
            seen.add(line.component_item_id);
            return [{
                item_id: line.component_item_id, item_type: line.component_type, sku: line.sku, name: line.name, uom: line.uom,
                effective: effective.get(line.component_item_id)!,
            }];
        });
        return [fgItemId, components];
    }));
};

export const effectiveMapOf = (recipe: DiscontinueRecipeItem[]): Map<string, Prisma.Decimal> =>
    new Map(recipe.map((component) => [component.item_id, component.effective]));

export type StoredAnchor = {
    item_id: string | null;
    anchor_item_id: string | null;
    quantity: Prisma.Decimal;
    anchor_item: { sku: string; name: string; unit: { name: string } } | null;
};

export const ANCHOR_SELECT = {
    item_id: true,
    anchor_item_id: true,
    quantity: true,
    anchor_item: { select: { sku: true, name: true, unit: { select: { name: true } } } },
} satisfies Prisma.DiscontinueAnchorSelect;

/** The item anchors of the given FG items for one month, in one query. An old anchor (`fg_id`, no `item_id`) never matches (ADR 0029). */
export const loadAnchors = async (db: DiscontinueDb, fgItemIds: string[], period: { month: number; year: number }): Promise<Map<string, StoredAnchor>> => {
    if (fgItemIds.length === 0) return new Map();
    const anchors = await db.discontinueAnchor.findMany({ where: { item_id: { in: fgItemIds }, month: period.month, year: period.year }, select: ANCHOR_SELECT });
    return new Map(anchors.flatMap((anchor) => (anchor.item_id === null ? [] : [[anchor.item_id, anchor] as const])));
};

/** One FG item row of the FG list and of the anchor save response (BR5: an invalid anchor keeps its quantity and its item). */
export const toFgRow = (
    fg: { id: string; sku: string; name: string },
    recipe: DiscontinueRecipeItem[],
    anchor: StoredAnchor | null,
): ResponseDiscontinueFgDTO => {
    const stored = anchor && anchor.anchor_item_id !== null && anchor.anchor_item !== null ? { ...anchor, anchor_item_id: anchor.anchor_item_id, anchor_item: anchor.anchor_item } : null;
    const needs = computeAnchorNeeds(stored ? { item_id: stored.anchor_item_id, quantity: stored.quantity } : null, effectiveMapOf(recipe));
    return {
        item_id: fg.id,
        sku: fg.sku,
        name: fg.name,
        anchor: stored
            ? {
                item_id: stored.anchor_item_id,
                sku: stored.anchor_item.sku,
                name: stored.anchor_item.name,
                uom: stored.anchor_item.unit.name,
                quantity: stored.quantity.toNumber(),
                equivalent_fg: needs.equivalentFg.toDecimalPlaces(NEED_DECIMALS, Prisma.Decimal.ROUND_HALF_UP).toNumber(),
                valid: needs.valid,
            }
            : null,
        recipe_materials: recipe.map((component) => ({
            item_id: component.item_id, sku: component.sku, name: component.name, item_type: component.item_type, uom: component.uom,
            effective_quantity: component.effective.toNumber(),
        })),
    };
};

/**
 * BR7: unit price in IDR of the preferred item supplier per item, read in the currency of the supplier row; null without
 * one, or for a foreign currency without a valid exchange-rate snapshot (N4). One supplier query and at most one rate query.
 */
export const loadUnitPricesIdr = async (db: DiscontinueDb, itemIds: string[]): Promise<Map<string, Prisma.Decimal | null>> => {
    if (itemIds.length === 0) return new Map();
    const preferred = await db.itemSupplier.findMany({
        where: { item_id: { in: itemIds }, is_preferred: true, supplier: { deleted_at: null } },
        select: { item_id: true, unit_price: true, currency: true },
    });
    const rates = preferred.some((row) => row.currency !== "IDR")
        ? await db.exchangeRateHistory.findFirst({
            where: VALID_SNAPSHOT_WHERE,
            orderBy: { fetched_at: "desc" },
            select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true },
        })
        : null;
    return new Map(preferred.map((row) => [row.item_id, priceInIdr(row.unit_price, row.currency, rates)]));
};
