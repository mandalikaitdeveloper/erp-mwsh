import type { PurchaseOrderFormValues } from "./po.form.schema";

/** Sum of quantity times price over the form lines; `NaN` when a line or the running total overflows (shown as zero). */
export const formSubtotal = (items: PurchaseOrderFormValues["items"]): number => items.reduce((total, item) => {
    const numericQuantity = Number(item.ordered_qty);
    const numericPrice = Number(item.unit_price);
    const lineTotal = Number.isFinite(numericQuantity) && Number.isFinite(numericPrice) ? numericQuantity * numericPrice : 0;
    const nextTotal = total + lineTotal;
    return Number.isFinite(lineTotal) && Number.isFinite(nextTotal) ? nextTotal : Number.NaN;
}, 0);
