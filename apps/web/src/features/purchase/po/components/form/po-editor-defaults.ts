import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponseSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";
import { supplierLinkCurrency } from "@/features/inventory/rm/rm.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";

// The RM–supplier link of a PO line, as the RM detail response gives it.
type MasterLink = Pick<ResponseSupplierMaterialDTO, "unit_price" | "supplier_currency"> & { currency?: SupplierCurrencyDTO };

// BR6: a line uses its master price only when the link currency equals the PO currency.
// Compared per line, never against the supplier currency. A line without a loaded link has no mismatch.
export const linkCurrencyMismatch = (link: MasterLink | undefined, poCurrency: SupplierCurrencyDTO): boolean => {
    if (!link) return false;
    const currency = supplierLinkCurrency(link);
    return currency !== undefined && currency !== poCurrency;
};

export const lineMasterPrice = (link: MasterLink | undefined, poCurrency: SupplierCurrencyDTO): string | null =>
    link && !linkCurrencyMismatch(link, poCurrency) && Number.isFinite(link.unit_price) ? String(link.unit_price) : null;

// BR9: a new PO starts in the currency of its supplier. `supplier_currency` is the FE-only baseline of the notice.
export const supplierCurrencyDefaults = (supplier: { currency: SupplierCurrencyDTO }) => ({
    currency: supplier.currency,
    supplier_currency: supplier.currency,
});

export const defaultLine = (): PurchaseOrderFormValues["items"][number] => ({
    rm_slug: "",
    ordered_qty: "0.01",
    manual_qty: "0",
    manual_reason: null,
    wo_open_qty: null,
    unit_price: "0.01",
    master_unit_price: null,
    override_reason: null,
    sync_master_price: false,
    allocations: [],
    paired_fg: null,
});
export const defaultCharge = () => ({ label: "", charge_type: "PERCENT" as const, percent_value: "", fixed_amount: "", category_slug: "" });
export const defaultPaymentTerm = () => ({ percent_of_total: "", due_date: "" });

export const buildDefaultValues = (initial?: ResponsePurchaseOrderDTO): PurchaseOrderFormValues => {
    if (initial) {
        return {
            supplier_slug: initial.supplier.slug,
            destination_warehouse_slug: initial.destination_warehouse?.slug ?? "",
            po_date: new Date(initial.po_date).toISOString().slice(0, 10),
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
                rm_slug: item.rm.slug,
                paired_fg: item.rm.paired_fg ?? null,
                ordered_qty: String(item.ordered_qty),
                manual_qty: String(item.manual_qty),
                // The item schema is strict and carries no reason; `item_extras` does (AC36). Without it the
                // reason of a stored line would be lost on the next save.
                manual_reason: initial.item_extras?.[item.slug]?.manual_reason ?? item.manual_reason ?? null,
                wo_open_qty: initial.item_extras?.[item.slug]?.wo_open_qty ?? null,
                unit_price: String(item.unit_price),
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
        destination_warehouse_slug: "",
        po_date: new Date().toISOString().slice(0, 10),
        notes: null,
        no_additional_charges: false,
        vat_exempt: false,
        items: [defaultLine()],
        charges: [],
        payment_terms: [],
    };
};
