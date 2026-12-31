import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { cn, formatCurrencyAmount } from "@/lib/utils";
import { formatDeduction } from "../po-discount";

type Charge = NonNullable<ResponsePurchaseOrderDTO["charges"]>[number];

const chargeLabel = (charge: Charge) =>
    `${charge.label}${charge.percent_value !== null ? ` (${charge.percent_value}%)` : ""}${charge.billed_by === "THIRD_PARTY" ? " · Pihak ketiga" : ""}`;

/** The server totals of the PO with each charge, side by side, so the open row of the PO list stays short. */
export function PurchaseOrderItemsTotals({ po, label }: { po: ResponsePurchaseOrderDTO; label: string }) {
    const total = (key: string, name: string, amount: number, amountIdr: number, { strong = false, deduction = false } = {}) => {
        const format = deduction ? formatDeduction : formatCurrencyAmount;
        return <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
            <dt className={cn(strong ? "font-semibold" : "text-muted-foreground")}>{name}</dt>
            <dd className={cn("tabular-nums", strong && "font-semibold")}>
                {format(amount, po.currency)}
                {po.currency !== "IDR" && <span className="block font-normal text-muted-foreground">{format(amountIdr, "IDR")}</span>}
            </dd>
        </div>;
    };
    const charges = (billedBy: Charge["billed_by"]) => (po.charges ?? []).filter((charge) => charge.billed_by === billedBy)
        .map((charge) => total(charge.slug, chargeLabel(charge), charge.amount, charge.amount_idr, { deduction: charge.treatment === "DISCOUNT" }));
    return <dl role="group" aria-label={label} className="flex flex-wrap justify-end gap-x-6 gap-y-2 border-t border-border bg-muted/30 px-2 py-2 text-right text-xs">
        {total("subtotal", "Subtotal", po.subtotal_amount, po.subtotal_amount_idr)}
        {charges("SUPPLIER")}
        {total("payable", "Tagihan supplier", po.supplier_payable_amount, po.supplier_payable_amount_idr, { strong: true })}
        {charges("THIRD_PARTY")}
        {total("total", "Total kas keluar", po.total_amount, po.total_amount_idr, { strong: true })}
    </dl>;
}
