import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import type { WorkOrderSelection } from "./work-order-picker";

export const defaultLine = (): PurchaseOrderFormValues["items"][number] => ({
    rm_slug: "",
    ordered_qty: 0.01,
    manual_qty: 0,
    unit_price: 0.01,
    override_reason: null,
    allocations: [],
    supplier_overridden: false,
    price_overridden: false,
});

/** One PO line per selected Work Order, allocation pre-filled to its remaining
 * quantity (editable by the buyer afterwards) — see spec §7.1 step 4-9. */
export const lineFromWorkOrder = (row: WorkOrderSelection): PurchaseOrderFormValues["items"][number] => ({
    rm_slug: row.rm_slug,
    ordered_qty: row.remaining_qty > 0 ? row.remaining_qty : 0.01,
    manual_qty: 0,
    unit_price: row.preferred_supplier?.unit_price ?? 0.01,
    override_reason: null,
    allocations: [{ work_order_id: row.work_order_id, allocated_qty: row.remaining_qty > 0 ? row.remaining_qty : 0.01 }],
    supplier_overridden: false,
    price_overridden: false,
});

export const buildDefaultValues = (initial?: ResponsePurchaseOrderDTO): PurchaseOrderFormValues => {
    if (initial) {
        return {
            supplier_slug: initial.supplier.slug,
            po_date: new Date(initial.po_date).toISOString(),
            expected_delivery_date: initial.expected_delivery_date
                ? new Date(initial.expected_delivery_date).toISOString()
                : undefined,
            expected_version: initial.version,
            notes: initial.notes,
            currency: initial.currency,
            exchange_rate: initial.currency === "IDR" ? undefined : initial.exchange_rate,
            exchange_rate_date: initial.exchange_rate_date
                ? new Date(initial.exchange_rate_date).toISOString()
                : null,
            items: (initial.items ?? []).map((item) => ({
                item_slug: item.slug,
                rm_slug: item.rm.slug,
                ordered_qty: item.ordered_qty,
                manual_qty: item.manual_qty,
                unit_price: item.unit_price,
                expected_delivery_date: item.expected_delivery_date
                    ? new Date(item.expected_delivery_date).toISOString()
                    : null,
                notes: item.notes,
                override_reason: item.override_reason,
                allocations: item.allocations.map((a) => ({
                    work_order_id: a.work_order_id,
                    allocated_qty: a.allocated_qty,
                })),
                supplier_overridden: false,
                price_overridden: false,
            })),
        };
    }
    return {
        supplier_slug: "",
        po_date: new Date().toISOString(),
        notes: null,
        items: [defaultLine()],
    };
};
