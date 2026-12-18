import { Prisma, type ItemType } from "@prisma/client";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { NotFoundError } from "../../../../../lib/errors.js";
import { FORECAST_ELIGIBLE_ITEM_STATUS } from "../../internal/forecast.types.shared.js";

/** An item that a RM Recommendation write may touch (S3b-1, BR1, BR3, AB2). */
export type WritableItem = { id: string; sku: string; name: string; type: ItemType; is_others: boolean };

const ITEM_NOT_WRITABLE = "Item tidak ditemukan / tidak eligible forecast";

/**
 * D14: BR11 of issuance-mode on items. In FG mode an Others item is planned only when it has a need source: a flagged FG
 * item always has one, an RM item needs a component line in the recipe of an ACTIVE FG item. The mode is read `FOR SHARE`
 * (the mode lock of every item writer), so a settings save waits for the running write. Inactive mode excludes nothing.
 */
export const findExcludedOthersItemIds = async (
    tx: Prisma.TransactionClient,
    items: ReadonlyArray<Pick<WritableItem, "id" | "type" | "is_others">>,
): Promise<Set<string>> => {
    const others = items.filter((item) => item.is_others && item.type === "RM");
    if (others.length === 0) return new Set();
    const settings = await tx.$queryRaw<Array<{ fg_forecast_active: boolean }>>`
        SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE
    `;
    if (!(settings[0]?.fg_forecast_active ?? true)) return new Set();
    const lines = await tx.productionRecipeLine.findMany({
        where: {
            component_item_id: { in: others.map((item) => item.id) },
            recipe: { item: { type: "FG", deleted_at: null, status: FORECAST_ELIGIBLE_ITEM_STATUS } },
        },
        select: { component_item_id: true },
        distinct: ["component_item_id"],
    });
    const eligible = new Set(lines.map((line) => line.component_item_id));
    return new Set(others.filter((item) => !eligible.has(item.id)).map((item) => item.id));
};

/**
 * Locks the planned items of a write `FOR UPDATE` in id order (the lock order of every item writer) and checks them. An
 * unknown id, an item in Trash, an FG item without "Rencanakan Pembelian", an excluded SKU, and an excluded Others item
 * fail the whole request with 404: no partial write (BR1, AB2). Returns the items in id order.
 */
export const lockWritableItems = async (
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
): Promise<WritableItem[]> => {
    const unique = [...new Set(itemIds)];
    if (unique.length === 0) return [];
    const rows = await tx.$queryRaw<WritableItem[]>(Prisma.sql`
        SELECT id, sku, name, type, is_others FROM items
        WHERE id IN (${Prisma.join(unique)}) AND deleted_at IS NULL
          AND sku NOT IN (${Prisma.join([...EXCLUDED_FORECAST_SKUS])})
          AND (type = 'RM' OR (type = 'FG' AND plan_purchase = true))
        ORDER BY id
        FOR UPDATE
    `);
    if (rows.length !== unique.length) throw new NotFoundError(ITEM_NOT_WRITABLE);
    if ((await findExcludedOthersItemIds(tx, rows)).size > 0) throw new NotFoundError(ITEM_NOT_WRITABLE);
    return rows;
};

/** The writable item of a writer that locks one item. */
export const lockWritableItem = async (tx: Prisma.TransactionClient, itemId: string): Promise<WritableItem> => {
    const [item] = await lockWritableItems(tx, [itemId]);
    if (!item) throw new NotFoundError(ITEM_NOT_WRITABLE);
    return item;
};
