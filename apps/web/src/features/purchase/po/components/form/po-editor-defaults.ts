import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatRatio, quantityInItemUnit, type RatioText } from "@erp/shared/lib/unit-ratio";
import { formatQuantity } from "@/lib/utils";
import { businessDayOf } from "@erp/shared/purchase/po/po-date-rule";
import type { PurchaseOrderFormValues } from "./po.form.schema";

// The PO date the page shows (po-date-lock BR1, BR2): the stored date, or the Asia/Jakarta today of a new draft.
// The form holds no PO date; the server sets it.
export const draftPoDate = (po: ResponsePurchaseOrderDTO | undefined): string => {
    const day = po ? new Date(po.po_date) : businessDayOf(new Date());
    // An unreadable date shows as "—" (poDetailDate); it never breaks the page.
    return Number.isNaN(day.getTime()) ? "" : day.toISOString().slice(0, 10);
};

// The master price of an item at the PO supplier (`item_suppliers`), as the item options give it: per item unit (BR12).
type MasterLink = { unit_price: number; currency: SupplierCurrencyDTO };

// BR12: a line uses its master price only when the link currency equals the PO currency, and only in the item unit.
// Compared per line, never against the supplier currency. A line without a loaded link has no mismatch.
export const linkCurrencyMismatch = (link: MasterLink | undefined, poCurrency: SupplierCurrencyDTO): boolean =>
    link !== undefined && link.currency !== poCurrency;

export const lineMasterPrice = (link: MasterLink | undefined, poCurrency: SupplierCurrencyDTO): string | null =>
    link && !linkCurrencyMismatch(link, poCurrency) && Number.isFinite(link.unit_price) ? String(link.unit_price) : null;

// The factor of a conversion unit as muted text under the "Satuan" Select ("= 500 PCS"); null for the item unit.
export const unitEquivalenceText = (unit: { ratio: RatioText }, itemUnitName: string, isItemUnit: boolean): string | null => {
    if (isItemUnit) return null;
    const factor = itemQuantityText(1, unit.ratio, 4);
    return factor === null ? null : `= ${factor} ${itemUnitName}`;
};

// One entry of the "Satuan" Select: the item unit by name, a conversion unit with its factor ("ROLL (= 500 PCS)").
export const unitOptionLabel = (unit: { name: string; ratio: RatioText }, itemUnitName: string, isItemUnit: boolean): string => {
    if (isItemUnit) return unit.name;
    const factor = itemQuantityText(1, unit.ratio, 4);
    return factor === null ? unit.name : `${unit.name} (= ${factor} ${itemUnitName})`;
};

// The quantity of a line in the item unit as text ("1.500"), exact through the ratio (BR8). Null for a quantity that is not a number.
export const itemQuantityText = (quantity: number | string, ratio: RatioText, decimals = 2): string | null => {
    try {
        return formatQuantity(Number(formatRatio(quantityInItemUnit(quantity, ratio))), decimals);
    } catch {
        return null;
    }
};

// BR9: a new PO starts in the currency of its supplier. `supplier_currency` is the FE-only baseline of the notice.
export const supplierCurrencyDefaults = (supplier: { currency: SupplierCurrencyDTO }) => ({
    currency: supplier.currency,
    supplier_currency: supplier.currency,
});

export const defaultLine = (): PurchaseOrderFormValues["items"][number] => ({
    item_id: "",
    // 0 = no unit yet; the line editor sets the item unit when the item is chosen (AC10).
    unit_id: 0,
    unit_name: null,
    // Empty on purpose: the user types the quantity and the master price fills an empty price (user decision 2026-11-23).
    ordered_qty: "",
    manual_qty: "0",
    manual_reason: null,
    wo_open_qty: null,
    unit_price: "",
    master_unit_price: null,
    override_reason: null,
    sync_master_price: false,
    // BR19: a manual line starts as Non-Priority.
    priority: "NON_PRIORITY",
    allocated_qty: null,
    allocations: [],
});
export const defaultCharge = () => ({ label: "", charge_type: "PERCENT" as const, percent_value: "", fixed_amount: "", category_slug: "" });
export const defaultPaymentTerm = () => ({ percent_of_total: "", due_date: "" });

export const buildDefaultValues = (initial?: ResponsePurchaseOrderDTO): PurchaseOrderFormValues => {
    if (initial) {
        return {
            supplier_slug: initial.supplier.slug,
            expected_delivery_date: initial.expected_delivery_date
                ? new Date(initial.expected_delivery_date).toISOString().slice(0, 10)
                : undefined,
            expected_version: initial.version,
            notes: initial.notes,
            currency: initial.currency,
            supplier_currency: initial.supplier.currency,
                exchange_rate: initial.currency === "IDR" ? undefined : String(initial.exchange_rate),
            exchange_rate_date: initial.exchange_rate_date
                    ? new Date(initial.exchange_rate_date).toISOString().slice(0, 10)
                : null,
            no_additional_charges: initial.no_additional_charges ?? false,
            vat_exempt: initial.vat_exempt ?? false,
            items: (initial.items ?? []).map((item) => ({
                item_slug: item.slug,
                item_id: item.item?.id ?? "",
                unit_id: item.unit?.id ?? 0,
                unit_name: item.unit?.name ?? null,
                // A draft stores an empty quantity or price as 0 (BR8); the page shows it empty again.
                ordered_qty: item.ordered_qty === 0 ? "" : String(item.ordered_qty),
                manual_qty: String(item.manual_qty),
                priority: initial.line_details?.[item.slug]?.priority ?? "NON_PRIORITY",
                allocated_qty: initial.line_details?.[item.slug]?.allocated_qty ?? null,
                // The item schema is strict and carries no reason; `item_extras` does (AC36). Without it the
                // reason of a stored line would be lost on the next save.
                manual_reason: initial.item_extras?.[item.slug]?.manual_reason ?? item.manual_reason ?? null,
                wo_open_qty: initial.item_extras?.[item.slug]?.wo_open_qty ?? null,
                unit_price: item.unit_price === 0 ? "" : String(item.unit_price),
                master_unit_price: null,
                expected_delivery_date: item.expected_delivery_date
                    ? new Date(item.expected_delivery_date).toISOString().slice(0, 10)
                    : null,
                notes: item.notes,
                override_reason: item.override_reason,
                sync_master_price: false,
                allocations: item.allocations.map((a) => ({
                    work_order_id: a.work_order_id,
                    allocated_qty: String(a.allocated_qty),
                })),
            })),
            charges: (initial.charges ?? []).map((charge) => ({ label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value === null ? "" : String(charge.percent_value), fixed_amount: charge.percent_value === null ? String(charge.amount) : "", category_slug: charge.category.slug, treatment: charge.treatment })),
            payment_terms: (initial.payment_terms ?? []).map((term) => ({ slug: term.slug, percent_of_total: String(term.percent_of_total), due_date: new Date(term.due_date).toISOString().slice(0, 10) })),
        };
    }
    return {
        supplier_slug: "",
        notes: null,
        no_additional_charges: false,
        vat_exempt: false,
        items: [],
        charges: [],
        payment_terms: [],
    };
};
