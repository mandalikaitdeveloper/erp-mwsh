import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTotals } from "../../po-amend-calc";

export function AmendSummary({ before, after, beforeCurrency, afterCurrency }: { before: AmendTotals; after: AmendTotals; beforeCurrency: SupplierCurrencyDTO; afterCurrency: SupplierCurrencyDTO }) {
    const row = (label: string, from: number, to: number, fromCurrency: SupplierCurrencyDTO = beforeCurrency, toCurrency: SupplierCurrencyDTO = afterCurrency) => <div className="grid grid-cols-[100px_1fr] gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">{formatCurrencyAmount(from, fromCurrency)} → <span className="font-black">{formatCurrencyAmount(to, toCurrency)}</span></span>
    </div>;
    return <section className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3" aria-label="Ringkasan amend">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</h3>
        {row("Subtotal", before.subtotal, after.subtotal)}
        {row("Biaya", before.chargeTotal, after.chargeTotal)}
        {row("Total", before.total, after.total)}
        {row("Total IDR", before.totalIdr, after.totalIdr, "IDR", "IDR")}
    </section>;
}
