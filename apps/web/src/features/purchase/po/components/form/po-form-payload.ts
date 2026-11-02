import {
    RequestPurchaseOrderSchema,
    type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import { toChangedFlags, type PoChargeFlags } from "@/features/purchase/po/po-flags";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const numberValue = (value: string): number => Number(value);
const completeNumericText = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * `storedFlags` is the PO as loaded: with it, only a flag the user changed is sent, and an omitted flag keeps its stored
 * value on the server (BR14). Without it (draft create) a flag is sent only when it is on.
 */
export function toPurchaseOrderRequest(
    values: PurchaseOrderFormValues,
    expectedVersion?: number,
    storedFlags?: PoChargeFlags,
): RequestPurchaseOrderDTO {
    const numericFields = values.items.flatMap((item, itemIndex) => [
        [item.ordered_qty, `items.${itemIndex}.ordered_qty`],
        [item.manual_qty, `items.${itemIndex}.manual_qty`],
        [item.unit_price, `items.${itemIndex}.unit_price`],
        ...item.allocations.map((allocation, allocationIndex) => [allocation.allocated_qty, `items.${itemIndex}.allocations.${allocationIndex}.allocated_qty`]),
    ] as const);
    const extraNumericFields = [
        ...(values.exchange_rate ? [[values.exchange_rate, "exchange_rate"]] as const : []),
        ...(values.payment_terms ?? []).map((term, index) => [term.percent_of_total, `payment_terms.${index}.percent_of_total`] as const),
    ];
    for (const [value, path] of [...numericFields, ...extraNumericFields]) {
        if (!completeNumericText.test(value)) throw new Error(`${path}: Masukkan angka valid`);
    }
    for (const [chargeIndex, charge] of (values.charges ?? []).entries()) {
        const active = charge.charge_type === "PERCENT" ? charge.percent_value : charge.fixed_amount;
        const inactive = charge.charge_type === "PERCENT" ? charge.fixed_amount : charge.percent_value;
        if (!active || !completeNumericText.test(active)) throw new Error(`charges.${chargeIndex}: Masukkan angka valid`);
        if (inactive) throw new Error(`charges.${chargeIndex}: Field biaya tidak aktif harus kosong`);
    }
    const body = {
        supplier_slug: values.supplier_slug,
        destination_warehouse_slug: values.destination_warehouse_slug || undefined,
        po_date: values.po_date ? new Date(values.po_date) : undefined,
        expected_delivery_date: values.expected_delivery_date ? new Date(values.expected_delivery_date) : null,
        currency: values.currency,
        exchange_rate: values.exchange_rate ? numberValue(values.exchange_rate) : undefined,
        exchange_rate_date: values.exchange_rate_date ? new Date(values.exchange_rate_date) : null,
        notes: values.notes ?? null,
        expected_version: expectedVersion,
        items: values.items.map((item) => {
            const allocations = item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                allocated_qty: numberValue(allocation.allocated_qty),
            }));
            const orderedQty = numberValue(item.ordered_qty);
            const allocatedQty = allocations.reduce((sum, allocation) => sum + allocation.allocated_qty, 0);
            return {
                item_slug: item.item_slug,
                rm_slug: item.rm_slug,
                ordered_qty: orderedQty,
                manual_qty: orderedQty - allocatedQty,
                manual_reason: item.manual_reason?.trim() || null,
                unit_price: numberValue(item.unit_price),
                expected_delivery_date: item.expected_delivery_date ? new Date(item.expected_delivery_date) : null,
                notes: item.notes ?? null,
                override_reason: item.override_reason?.trim() || null,
                sync_master_price: item.sync_master_price,
                allocations,
            };
        }),
        charges: values.charges?.map((charge) => charge.charge_type === "PERCENT"
            ? { label: charge.label, charge_type: "PERCENT" as const, percent_value: numberValue(charge.percent_value ?? ""), category_slug: charge.category_slug }
            : { label: charge.label, charge_type: "FIXED" as const, fixed_amount: numberValue(charge.fixed_amount ?? ""), category_slug: charge.category_slug }),
        payment_terms: values.payment_terms?.map(({ slug: _slug, ...term }) => ({
            percent_of_total: numberValue(term.percent_of_total),
            due_date: new Date(term.due_date),
        })),
        ...toChangedFlags(storedFlags ?? { noAdditionalCharges: false, vatExempt: false }, {
            noAdditionalCharges: values.no_additional_charges === true,
            vatExempt: values.vat_exempt === true,
        }),
    };
    return RequestPurchaseOrderSchema.parse(body);
}
