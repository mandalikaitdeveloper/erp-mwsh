import {
    RequestPurchaseOrderSchema,
    type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import { toChangedFlags, type PoChargeFlags } from "@/features/purchase/po/po-flags";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const numberValue = (value: string): number => Number(value);
const completeNumericText = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const toCents = (value: number): number => Math.round(value * 100);

type WorkOrderAllocation = { work_order_id: number; allocated_qty: number };

/**
 * A line may order less than its Work Order allocation. The allocation is cut down to the ordered quantity, newest
 * Work Order first (highest `work_order_id`); an allocation that reaches 0 is dropped. The Work Order rows never
 * change. Quantities have at most 2 decimals, so the math runs in cents. Order and values stay as they are when
 * `orderedQty` covers the allocation.
 */
export function cutAllocationsToOrdered(allocations: readonly WorkOrderAllocation[], orderedQty: number): WorkOrderAllocation[] {
    const orderedCents = toCents(orderedQty);
    const allocatedCents = allocations.reduce((sum, allocation) => sum + toCents(allocation.allocated_qty), 0);
    if (orderedCents >= allocatedCents) return [...allocations];
    let excess = allocatedCents - orderedCents;
    const cutCents = new Map<number, number>();
    for (const allocation of [...allocations].sort((a, b) => b.work_order_id - a.work_order_id)) {
        const cut = Math.min(excess, toCents(allocation.allocated_qty));
        cutCents.set(allocation.work_order_id, toCents(allocation.allocated_qty) - cut);
        excess -= cut;
    }
    return allocations
        .map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: (cutCents.get(allocation.work_order_id) ?? 0) / 100 }))
        .filter((allocation) => allocation.allocated_qty > 0);
}

/** Charge rows of the form as the wire sends them. Throws a path-prefixed message for a text that is not a number. */
export function toChargeRequests(charges: PurchaseOrderFormValues["charges"]): RequestPurchaseOrderDTO["charges"] {
    for (const [chargeIndex, charge] of (charges ?? []).entries()) {
        const active = charge.charge_type === "PERCENT" ? charge.percent_value : charge.fixed_amount;
        const inactive = charge.charge_type === "PERCENT" ? charge.fixed_amount : charge.percent_value;
        if (!active || !completeNumericText.test(active)) throw new Error(`charges.${chargeIndex}: Masukkan angka valid`);
        if (inactive) throw new Error(`charges.${chargeIndex}: Field biaya tidak aktif harus kosong`);
    }
    return charges?.map((charge) => charge.charge_type === "PERCENT"
        ? { label: charge.label, charge_type: "PERCENT" as const, percent_value: numberValue(charge.percent_value ?? ""), category_slug: charge.category_slug }
        : { label: charge.label, charge_type: "FIXED" as const, fixed_amount: numberValue(charge.fixed_amount ?? ""), category_slug: charge.category_slug });
}

/** Payment term rows of the form as the wire sends them. Throws a path-prefixed message for a percent that is not a number. */
export function toPaymentTermRequests(terms: PurchaseOrderFormValues["payment_terms"]): RequestPurchaseOrderDTO["payment_terms"] {
    for (const [index, term] of (terms ?? []).entries()) {
        if (!completeNumericText.test(term.percent_of_total)) throw new Error(`payment_terms.${index}.percent_of_total: Masukkan angka valid`);
    }
    return terms?.map(({ slug: _slug, ...term }) => ({
        percent_of_total: numberValue(term.percent_of_total),
        due_date: new Date(term.due_date),
    }));
}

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
    const extraNumericFields = values.exchange_rate ? [[values.exchange_rate, "exchange_rate"]] as const : [];
    for (const [value, path] of [...numericFields, ...extraNumericFields]) {
        if (!completeNumericText.test(value)) throw new Error(`${path}: Masukkan angka valid`);
    }
    const payment_terms = toPaymentTermRequests(values.payment_terms);
    const charges = toChargeRequests(values.charges);
    const body = {
        supplier_slug: values.supplier_slug,
        po_date: values.po_date ? new Date(values.po_date) : undefined,
        expected_delivery_date: values.expected_delivery_date ? new Date(values.expected_delivery_date) : null,
        currency: values.currency,
        exchange_rate: values.exchange_rate ? numberValue(values.exchange_rate) : undefined,
        exchange_rate_date: values.exchange_rate_date ? new Date(values.exchange_rate_date) : null,
        notes: values.notes ?? null,
        expected_version: expectedVersion,
        items: values.items.map((item) => {
            const orderedQty = numberValue(item.ordered_qty);
            const allocations = cutAllocationsToOrdered(item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                allocated_qty: numberValue(allocation.allocated_qty),
            })), orderedQty);
            const allocatedQty = allocations.reduce((sum, allocation) => sum + allocation.allocated_qty, 0);
            return {
                item_slug: item.item_slug,
                item_id: item.item_id,
                unit_id: item.unit_id,
                ordered_qty: orderedQty,
                manual_qty: Math.max(0, orderedQty - allocatedQty),
                manual_reason: item.manual_reason?.trim() || null,
                unit_price: numberValue(item.unit_price),
                expected_delivery_date: item.expected_delivery_date ? new Date(item.expected_delivery_date) : null,
                notes: item.notes ?? null,
                override_reason: item.override_reason?.trim() || null,
                sync_master_price: item.sync_master_price,
                allocations,
            };
        }),
        charges,
        payment_terms,
        ...toChangedFlags(storedFlags ?? { noAdditionalCharges: false, vatExempt: false }, {
            noAdditionalCharges: values.no_additional_charges === true,
            vatExempt: values.vat_exempt === true,
        }),
    };
    return RequestPurchaseOrderSchema.parse(body);
}
