import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

type ItemFields = Pick<ResponsePurchaseRmCandidateBucketDTO, "item" | "item_unit" | "unit" | "item_unit_ratio" | "item_unit_qty">;

/** A guid the response schema accepts, stable per key, so a test names an item by a short key such as "rm-a". */
export const itemIdOf = (key: string): string => {
    const hex = Array.from(key).map((ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(12, "0").slice(0, 12);
    return `00000000-0000-4000-8000-${hex}`;
};

/**
 * The item fields of a candidate row (BR18, required since T34): SKU, name, type chip, and the item unit as the unit of
 * every quantity. A candidate row is in the item unit, so the ratio is 1/1; `qty` is the row quantity in that unit.
 */
export const itemFields = (key: string, name: string, sku: string, unit = "KG", type: "RM" | "FG" = "RM", qty = 0): ItemFields => ({
    item: { id: itemIdOf(key), sku, name, type },
    item_unit: { id: 1, name: unit },
    unit: { id: 1, name: unit },
    item_unit_ratio: { n: "1", d: "1" },
    item_unit_qty: qty,
});
