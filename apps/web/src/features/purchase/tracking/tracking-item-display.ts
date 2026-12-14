import type { PurchaseItemRefDTO, PurchaseUnitRefDTO } from "@erp/shared/purchase/po/item-options.schema";

/**
 * The item fields of a tracking line row (BR18). `unit` is the line unit name; `unit_id` is its id. The quantities of the
 * row are in the line unit; `item_unit_qty` is the row quantity in the item unit (BR26).
 */
export type TrackingLineItemFields = {
    item?: PurchaseItemRefDTO | undefined;
    unit_id?: number | undefined;
    item_unit?: PurchaseUnitRefDTO | undefined;
    item_unit_qty?: number | undefined;
};

/** SKU of a tracking row: the first column of the item tables (DS-G02). */
export const trackingItemSku = (row: TrackingLineItemFields): string => row.item?.sku ?? "—";

/** Item name of a tracking row. */
export const trackingItemName = (row: TrackingLineItemFields): string => row.item?.name ?? "—";

/** Name with the SKU for an accessible name, a notice, or the journal: "Bahan A (RM-A)". */
export const trackingItemLabel = (row: TrackingLineItemFields): string =>
    row.item === undefined ? "—" : `${row.item.name} (${row.item.sku})`;

/**
 * "= 1.500 PCS": the quantity of the row in the item unit. Null while the line unit is the item unit, and null when the
 * API sends no item-unit quantity (UX only; the API stays the authority, BR8).
 */
export function trackingItemEquivalent(row: TrackingLineItemFields, quantity: number | undefined = row.item_unit_qty): string | null {
    if (row.item_unit === undefined || quantity === undefined) return null;
    if (row.unit_id === undefined || row.unit_id === row.item_unit.id) return null;
    return `= ${quantity.toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${row.item_unit.name}`;
}

/** An item line of type FG may pick its own destination Warehouse (BR13); an RM item uses the shipment destination. */
export const isFinishedGoodsLine = (row: TrackingLineItemFields): boolean => row.item?.type === "FG";
