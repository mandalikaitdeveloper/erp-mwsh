import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { TableCell, TableFooter, TableHead, TableRow } from "@/components/ui/table";
import { cn, formatCurrencyAmount } from "@/lib/utils";
import { formatDeduction } from "../po-discount";

// The style of the PO list sets the padding of every nested cell, so this footer overrides it.
const CELL = "h-auto py-1! text-right align-top text-xs whitespace-normal";

type Charge = NonNullable<ResponsePurchaseOrderDTO["charges"]>[number];

const chargeLabel = (charge: Charge) =>
    `${charge.label}${charge.percent_value !== null ? ` (${charge.percent_value}%)` : ""}${charge.billed_by === "THIRD_PARTY" ? " · Pihak ketiga" : ""}`;

/** Footer of the compact item table: the server totals of the PO with each charge. `labelSpan` covers every column before the amount. */
export function PurchaseOrderItemsTotals({ po, labelSpan }: { po: ResponsePurchaseOrderDTO; labelSpan: number }) {
    const row = (key: string, label: string, amount: number, amountIdr: number, { strong = false, deduction = false } = {}) => {
        const format = deduction ? formatDeduction : formatCurrencyAmount;
        return <TableRow key={key} className="border-b-0 hover:bg-transparent">
            <TableHead scope="row" colSpan={labelSpan} className={cn(CELL, "tracking-normal normal-case [overflow-wrap:anywhere]", strong ? "font-semibold text-foreground" : "font-normal")}>{label}</TableHead>
            <TableCell className={cn(CELL, "tabular-nums", strong ? "font-semibold" : "font-normal")}>
                {format(amount, po.currency)}
                {po.currency !== "IDR" && <span className="block font-normal text-muted-foreground">{format(amountIdr, "IDR")}</span>}
            </TableCell>
        </TableRow>;
    };
    const chargeRows = (billedBy: Charge["billed_by"]) => (po.charges ?? []).filter((charge) => charge.billed_by === billedBy)
        .map((charge) => row(charge.slug, chargeLabel(charge), charge.amount, charge.amount_idr, { deduction: charge.treatment === "DISCOUNT" }));
    return <TableFooter className="bg-muted/30 [&>tr:first-child>*]:pt-2! [&>tr:last-child>*]:pb-2!">
        {row("subtotal", "Subtotal", po.subtotal_amount, po.subtotal_amount_idr)}
        {chargeRows("SUPPLIER")}
        {row("payable", "Tagihan supplier", po.supplier_payable_amount, po.supplier_payable_amount_idr, { strong: true })}
        {chargeRows("THIRD_PARTY")}
        {row("total", "Total kas keluar", po.total_amount, po.total_amount_idr, { strong: true })}
    </TableFooter>;
}
