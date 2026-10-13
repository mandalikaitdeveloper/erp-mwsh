import { formatCurrencyAmount } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTotals } from "../../po-amend-calc";

export function AmendSummary({ before, after, beforeCurrency, afterCurrency }: { before: AmendTotals; after: AmendTotals; beforeCurrency: SupplierCurrencyDTO; afterCurrency: SupplierCurrencyDTO }) {
    const row = (label: string, from: number, to: number, fromCurrency: SupplierCurrencyDTO = beforeCurrency, toCurrency: SupplierCurrencyDTO = afterCurrency) => <div className="grid gap-1 text-xs sm:grid-cols-[100px_minmax(0,1fr)] sm:gap-3">
        <span className="text-muted-foreground">{label}</span>
        <span className="break-words tabular-nums text-foreground">{formatCurrencyAmount(from, fromCurrency)} → <span className="font-bold">{formatCurrencyAmount(to, toCurrency)}</span></span>
    </div>;
    return <Card className="rounded-md border-border bg-muted/30 shadow-none" aria-label="Ringkasan amend"><CardContent className="flex flex-col gap-3 p-4">
        <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</h3>
        {row("Subtotal", before.subtotal, after.subtotal)}
        {row("Biaya", before.chargeTotal, after.chargeTotal)}
        {row("Total", before.total, after.total)}
        {row("Total IDR", before.totalIdr, after.totalIdr, "IDR", "IDR")}
    </CardContent></Card>;
}
