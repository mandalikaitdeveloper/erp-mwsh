import { Prisma } from "@prisma/client";
import type { ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { EXCLUDED_FORECAST_RM_BARCODES } from "../rm/internal/rm-planning.scope.shared.js";
import { VALID_SNAPSHOT_WHERE } from "../rm/internal/rm-work-order.shared.js";
import { computeAnchorNeeds, effectiveQuantityByRm, NEED_DECIMALS, priceInIdr, type DiscontinueRecipeLine } from "./discontinue.calc.utils.js";

/** Reads of the Discontinue views; the anchor and the material features share them. */
export type DiscontinueDb = Prisma.TransactionClient;

/**
 * N3: every anchor write and every Work Order save of one month takes this lock first, so a Work Order
 * save never reads anchors that an open anchor write of the same month will change.
 */
export const lockDiscontinuePeriod = async (tx: Prisma.TransactionClient, month: number, year: number): Promise<void> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`forecast-discontinue:${year}-${month}`}::text, 0))`;
};

/**
 * BR3, IM2: a counted recipe RM is an item that is not in Trash, has an active RM role, is not Others, and
 * whose SKU is not an excluded forecast SKU.
 */
export const COUNTED_RM_WHERE = {
    deleted_at: null,
    is_others: false,
    sku: { notIn: [...EXCLUDED_FORECAST_RM_BARCODES] },
    rm_detail: { is: { removed_at: null } },
} satisfies Prisma.ItemWhereInput;

const COUNTED_RM_SQL = Prisma.sql`rm.deleted_at IS NULL AND rm.is_others = false AND rmd.removed_at IS NULL
    AND rm.sku NOT IN (${Prisma.join(EXCLUDED_FORECAST_RM_BARCODES)})`;

/**
 * BR1, IM3: a Discontinue FG is an item with `items.status = DISCONTINUE`, not in Trash, with an active FG
 * role, and one counted recipe line or more.
 */
export const DISCONTINUE_FG_WHERE = {
    status: "DISCONTINUE",
    deleted_at: null,
    fg_detail: { is: { removed_at: null, recipe: { items: { some: { rm: { item: COUNTED_RM_WHERE } } } } } },
} satisfies Prisma.ItemWhereInput;

export type DiscontinueRecipeRm = {
    rm_id: string;
    rm_slug: string;
    rm_code: string | null;
    rm_name: string;
    uom: string | null;
    /** BR2 effective recipe quantity. */
    effective: Prisma.Decimal;
};

type RecipeLineRow = DiscontinueRecipeLine & { fg_id: string; rm_slug: string; rm_code: string | null; rm_name: string; uom: string | null };

/** Counted recipe RMs per FG (BR2, BR3), in one query for every FG of the call (N5). Sorted by RM code. */
export const loadDiscontinueRecipes = async (db: DiscontinueDb, fgIds: string[]): Promise<Map<string, DiscontinueRecipeRm[]>> => {
    if (fgIds.length === 0) return new Map();
    const rows = await db.$queryRaw<RecipeLineRow[]>(Prisma.sql`
        SELECT i.fg_id, i.rm_id, rm.slug AS rm_slug, rm.sku AS rm_code, rm.name AS rm_name, u.name AS uom,
               i.quantity, i.use_size_calc, sz.size AS fg_size, g.stock_per_anchor_unit
        FROM fg_recipe_items i
        JOIN finish_good_details fgd ON fgd.item_id = i.fg_id
        LEFT JOIN finish_good_sizes sz ON sz.id = fgd.size_id
        JOIN items rm ON rm.id = i.rm_id
        JOIN raw_material_details rmd ON rmd.item_id = rm.id
        LEFT JOIN units u ON u.id = rm.unit_id
        LEFT JOIN rm_anchor_group_items gi ON gi.rm_id = rm.id AND gi.role = 'ANCHOR'
        LEFT JOIN rm_anchor_groups g ON g.id = gi.group_id
        WHERE i.fg_id IN (${Prisma.join(fgIds)}) AND ${COUNTED_RM_SQL}
        ORDER BY i.fg_id, rm.sku, rm.slug, i.id
    `);
    const linesByFg = new Map<string, RecipeLineRow[]>();
    for (const row of rows) (linesByFg.get(row.fg_id) ?? linesByFg.set(row.fg_id, []).get(row.fg_id)!).push(row);
    return new Map([...linesByFg].map(([fgId, lines]) => {
        const effective = effectiveQuantityByRm(lines);
        const seen = new Set<string>();
        const rms = lines.flatMap((line) => {
            if (seen.has(line.rm_id)) return [];
            seen.add(line.rm_id);
            return [{ rm_id: line.rm_id, rm_slug: line.rm_slug, rm_code: line.rm_code, rm_name: line.rm_name, uom: line.uom, effective: effective.get(line.rm_id)! }];
        });
        return [fgId, rms];
    }));
};

export const effectiveMapOf = (recipe: DiscontinueRecipeRm[]): Map<string, Prisma.Decimal> =>
    new Map(recipe.map((rm) => [rm.rm_id, rm.effective]));

export type StoredAnchor = { fg_id: string; anchor_rm_id: string; quantity: Prisma.Decimal; anchor_rm: { slug: string; name: string } };

export const ANCHOR_SELECT = {
    fg_id: true,
    anchor_rm_id: true,
    quantity: true,
    anchor_rm: { select: { item: { select: { slug: true, name: true } } } },
} satisfies Prisma.DiscontinueAnchorSelect;

type AnchorRow = Prisma.DiscontinueAnchorGetPayload<{ select: typeof ANCHOR_SELECT }>;

/** The anchor RM is a role row; its slug and name live on the item. */
export const toStoredAnchor = (row: AnchorRow): StoredAnchor => ({
    fg_id: row.fg_id,
    anchor_rm_id: row.anchor_rm_id,
    quantity: row.quantity,
    anchor_rm: row.anchor_rm.item,
});

/** The anchors of the given FG for one month, in one query. */
export const loadAnchors = async (db: DiscontinueDb, fgIds: string[], period: { month: number; year: number }): Promise<Map<string, StoredAnchor>> => {
    if (fgIds.length === 0) return new Map();
    const anchors = await db.discontinueAnchor.findMany({ where: { fg_id: { in: fgIds }, month: period.month, year: period.year }, select: ANCHOR_SELECT });
    return new Map(anchors.map((anchor) => [anchor.fg_id, toStoredAnchor(anchor)]));
};

/** One FG row of the FG list and of the anchor save response (BR5: an invalid anchor keeps its quantity). */
export const toFgRow = (
    fg: { slug: string; code: string; name: string },
    recipe: DiscontinueRecipeRm[],
    anchor: StoredAnchor | null,
): ResponseDiscontinueFgDTO => {
    const needs = computeAnchorNeeds(anchor ? { rm_id: anchor.anchor_rm_id, quantity: anchor.quantity } : null, effectiveMapOf(recipe));
    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        anchor: anchor
            ? {
                rm_slug: anchor.anchor_rm.slug,
                rm_name: anchor.anchor_rm.name,
                quantity: anchor.quantity.toNumber(),
                equivalent_fg: needs.equivalentFg.toDecimalPlaces(NEED_DECIMALS, Prisma.Decimal.ROUND_HALF_UP).toNumber(),
                valid: needs.valid,
            }
            : null,
        recipe_rms: recipe.map((rm) => ({ rm_slug: rm.rm_slug, rm_code: rm.rm_code, rm_name: rm.rm_name, uom: rm.uom, effective_quantity: rm.effective.toNumber() })),
    };
};

/**
 * BR7: unit price in IDR of the active preferred supplier per RM; null without one, or for a foreign
 * currency without a valid exchange-rate snapshot (N4). One supplier query and at most one rate query.
 */
export const loadUnitPricesIdr = async (db: DiscontinueDb, rmIds: string[]): Promise<Map<string, Prisma.Decimal | null>> => {
    if (rmIds.length === 0) return new Map();
    const preferred = await db.supplierMaterial.findMany({
        where: { raw_material_id: { in: rmIds }, is_preferred: true, supplier: { deleted_at: null } },
        select: { raw_material_id: true, unit_price: true, supplier: { select: { currency: true } } },
    });
    const rates = preferred.some((row) => row.supplier.currency !== "IDR")
        ? await db.exchangeRateHistory.findFirst({
            where: VALID_SNAPSHOT_WHERE,
            orderBy: { fetched_at: "desc" },
            select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true },
        })
        : null;
    return new Map(preferred.map((row) => [row.raw_material_id, priceInIdr(row.unit_price, row.supplier.currency, rates)]));
};
