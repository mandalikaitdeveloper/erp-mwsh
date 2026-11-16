import type { ItemStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg/fg-item.fixture.js";

// Plan T8: issuance fixtures on the item master. One item per good; the FG menu reads the FG role row,
// the RM menu reads the RM role row (and `is_others`).

/** An item with the FG role. The slug is the lower-cased SKU, as the old FG fixtures built it. */
export const createFgItem = (sku: string, input: { name?: string; status?: ItemStatus; deleted_at?: Date | null } = {}) =>
    seedItem({ sku, slug: sku.toLowerCase(), name: input.name ?? sku, roles: ["FG"], status: input.status, deleted_at: input.deleted_at });

/** An item with the RM role. `is_others` defaults to true: only those RMs take an issuance. */
export const createRmItem = (sku: string, input: { name?: string; is_others?: boolean; unit_id?: number | null; deleted_at?: Date | null } = {}) =>
    seedItem({ sku, slug: sku.toLowerCase(), name: input.name ?? sku, roles: ["RM"], is_others: input.is_others ?? true, unit_id: input.unit_id, deleted_at: input.deleted_at });

/** Removes the items of a SKU prefix with their issuances and leftovers, then the channels of a code prefix. */
export const cleanupIssuanceFixtures = async (skuPrefix: string, channelPrefix?: string): Promise<void> => {
    await deleteItems({ sku: { startsWith: skuPrefix } });
    await deleteItemLeftovers(skuPrefix);
    if (channelPrefix) await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: channelPrefix } } });
};
