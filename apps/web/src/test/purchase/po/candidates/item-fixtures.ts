import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

type ItemFields = Pick<ResponsePurchaseRmCandidateBucketDTO, "item" | "item_unit" | "unit">;

/** A guid the response schema accepts, stable per key, so a test names an item by a short key such as "rm-a". */
export const itemIdOf = (key: string): string => {
    const hex = Array.from(key).map((ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(12, "0").slice(0, 12);
    return `00000000-0000-4000-8000-${hex}`;
};

/** The item fields of a candidate row (BR18): SKU, name, type chip, and the item unit as the unit of every quantity. */
export const itemFields = (key: string, name: string, sku: string, unit = "KG", type: "RM" | "FG" = "RM"): ItemFields => ({
    item: { id: itemIdOf(key), sku, name, type },
    item_unit: { id: 1, name: unit },
    unit: { id: 1, name: unit },
});
