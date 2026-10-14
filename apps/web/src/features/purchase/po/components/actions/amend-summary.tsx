import { formatCurrencyAmount } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTotals } from "../../po-amend-calc";

export function AmendSummary({ before, after, beforeCurrency, afterCurrency }: { before: AmendTotals; after: AmendTotals; beforeCurrency: SupplierCurrencyDTO; afterCurrency: SupplierCurrencyDTO }) {
    const row = (label: string, from: number, to: number, fromCurrency: SupplierCurrencyDTO = beforeCurrency, toCurrency: SupplierCurrencyDTO = afterCurrency) => <InfoField label={label} className="min-w-0">
        <span className="break-words tabular-nums"><span className="font-normal text-muted-foreground">{formatCurrencyAmount(from, fromCurrency)} → </span>{formatCurrencyAmount(to, toCurrency)}</span>
    </InfoField>;
    return <Card className="py-0 gap-0 rounded-md border-border bg-muted/30 shadow-none" aria-label="Ringkasan amend">
        <CardHeader className="p-4 pb-0"><CardTitle className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</CardTitle></CardHeader>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
            {row("Subtotal", before.subtotal, after.subtotal)}
            {row("Biaya", before.chargeTotal, after.chargeTotal)}
            {row("Tagihan supplier", before.supplierPayable, after.supplierPayable)}
            {row("Pihak ketiga", before.thirdParty, after.thirdParty)}
            {row("Total", before.total, after.total)}
            {row("Total IDR", before.totalIdr, after.totalIdr, "IDR", "IDR")}
        </CardContent>
    </Card>;
}
