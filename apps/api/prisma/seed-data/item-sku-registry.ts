import type { Prisma } from "@prisma/client";

/**
 * IM1: the SKU registry is permanent. Returns the id of the item that holds `sku` in `item_sku_registry`
 * while no item with that SKU exists any more (Trash cleaned), or null when the SKU is free. The dev seed
 * must not create a new item for such a SKU: the registry would keep pointing to the old id.
 */
export const registryOwnerOfMissingItem = async (
    tx: Pick<Prisma.TransactionClient, "itemSkuRegistry">,
    sku: string,
): Promise<string | null> => {
    const row = await tx.itemSkuRegistry.findUnique({ where: { sku }, select: { item_id: true } });
    return row?.item_id ?? null;
};
