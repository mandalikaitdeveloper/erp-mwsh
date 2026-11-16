import type { ItemStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";

// Plan T12: recipe fixtures on the item master. One item per good; the FG side is the FG role row, a
// component is an item with the RM role row. A dual-role item is both (IM2).

export type RecipeItemInput = {
    name?: string;
    status?: ItemStatus;
    deleted_at?: Date | null;
    unit_id?: number | null;
    is_others?: boolean;
    forecastParam?: boolean;
};

const build = (sku: string, roles: Array<"FG" | "RM">, input: RecipeItemInput) =>
    seedItem({ sku, slug: sku.toLowerCase(), name: input.name ?? sku, roles, ...input });

/** An item with the FG role only. */
export const fgItem = (sku: string, input: RecipeItemInput = {}) => build(sku, ["FG"], input);

/** An item with the RM role only. */
export const rmItem = (sku: string, input: RecipeItemInput = {}) => build(sku, ["RM"], input);

/** An item with both roles (Kertas Tester, atomizer, gift card). */
export const dualItem = (sku: string, input: RecipeItemInput = {}) => build(sku, ["FG", "RM"], input);

/** Ensures a unit row for the fixtures of one prefix and returns its id. */
export const fixtureUnit = async (slug: string, name: string): Promise<number> =>
    (await prisma.unit.upsert({ where: { slug }, create: { name, slug }, update: {} })).id;

/** Deletes the recipes that touch the items of a SKU prefix, then the items, their leftovers, and the channels of a prefix. */
export const cleanupRecipeFixtures = async (skuPrefix: string, channelPrefix?: string): Promise<void> => {
    const ids = (await prisma.item.findMany({ where: { sku: { startsWith: skuPrefix } }, select: { id: true } })).map((row) => row.id);
    if (ids.length > 0) {
        await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ fg_id: { in: ids } }, { rm_id: { in: ids } }] } });
        await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
        await prisma.fGSafetyStock.deleteMany({ where: { fg_id: { in: ids } } });
    }
    await deleteItems({ sku: { startsWith: skuPrefix } });
    await deleteItemLeftovers(skuPrefix);
    if (channelPrefix) await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: channelPrefix } } });
};
