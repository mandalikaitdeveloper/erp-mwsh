import type { PurchaseItemRefDTO, PurchaseUnitRefDTO } from "@erp/shared/purchase/po/item-options.schema";

/** The item fields every S4-1 purchase line row carries (BR18). Optional in the transition contract (plan T33). */
export type PurchaseLineItemFields = {
    item?: PurchaseItemRefDTO | undefined;
    unit?: PurchaseUnitRefDTO | undefined;
    item_unit?: PurchaseUnitRefDTO | undefined;
    item_unit_qty?: number | undefined;
};

/** SKU of a line: the first column of every line table (DS-G02). */
export const lineSku = (row: PurchaseLineItemFields): string => row.item?.sku ?? "—";

/** Name of a line: the item name, shown with the type chip. */
export const lineItemName = (row: PurchaseLineItemFields): string => row.item?.name ?? "—";

/** Line unit name: the unit of every quantity and price of the row (BR6). */
export const lineUnitName = (row: PurchaseLineItemFields): string => row.unit?.name ?? "—";

/**
 * "= 1.500 PCS": the quantity of the row in the item unit. Null while the line unit is the item unit,
 * and null when the API sends no item-unit quantity (UX only; the API stays the authority, BR8).
 */
export function itemUnitEquivalent(row: PurchaseLineItemFields, quantity: number | undefined = row.item_unit_qty): string | null {
    if (!row.unit || !row.item_unit || row.unit.id === row.item_unit.id || quantity === undefined) return null;
    return `= ${quantity.toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${row.item_unit.name}`;
}
