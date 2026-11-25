import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import { formatCurrencyAmount } from "@/lib/utils";
import type { PoNumberChange } from "./amend-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoField } from "@/components/ui/info-field";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendTotals } from "../../po-amend-calc";
import { formatDeduction } from "../../po-discount";

// Date rows show the day as the picker does (e.g. "03 Nov 2026").
const formatDay = (iso: string): string => format(parseISO(iso), "dd MMM yyyy", { locale: id });

export function AmendSummary({ before, after, beforeCurrency, afterCurrency, dateChange, numberChange }: {
    before: AmendTotals; after: AmendTotals; beforeCurrency: SupplierCurrencyDTO; afterCurrency: SupplierCurrencyDTO;
    // PO number edit (BR12): a row appears only when the save changes the date or the number.
    dateChange?: { from: string; to: string } | null; numberChange?: PoNumberChange;
}) {
    // A discount is positive in the totals and shows as a deduction (po-discount BR2, ui.md); zero stays unsigned.
    const row = (label: string, from: number, to: number, fromCurrency: SupplierCurrencyDTO = beforeCurrency, toCurrency: SupplierCurrencyDTO = afterCurrency, deduction = false) => {
        const show = (amount: number, currency: SupplierCurrencyDTO) => deduction && amount > 0 ? formatDeduction(amount, currency) : formatCurrencyAmount(amount, currency);
        return <InfoField label={label} className="min-w-0">
            <span className="break-words tabular-nums"><span className="font-normal text-muted-foreground">{show(from, fromCurrency)} → </span>{show(to, toCurrency)}</span>
        </InfoField>;
    };
    return <Card className="py-0 gap-0 rounded-md border-border bg-muted/30 shadow-none" aria-label="Ringkasan amend">
        <CardHeader className="p-4 pb-0"><CardTitle className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</CardTitle></CardHeader>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
            {dateChange && <InfoField label="Tanggal PO" className="min-w-0">
                <span className="break-words tabular-nums"><span className="font-normal text-muted-foreground">{formatDay(dateChange.from)} → </span>{formatDay(dateChange.to)}</span>
            </InfoField>}
            {numberChange && <InfoField label="Nomor PO" className="min-w-0">
                <span className="break-words tabular-nums"><span className="font-normal text-muted-foreground">{numberChange.from} → </span>{numberChange.to}{numberChange.automatic ? " (otomatis)" : ""}</span>
            </InfoField>}
            {row("Subtotal", before.subtotal, after.subtotal)}
            {(before.discount > 0 || after.discount > 0) && row("Diskon", before.discount, after.discount, beforeCurrency, afterCurrency, true)}
            {row("Biaya", before.chargeTotal, after.chargeTotal)}
            {row("Tagihan supplier", before.supplierPayable, after.supplierPayable)}
            {row("Pihak ketiga", before.thirdParty, after.thirdParty)}
            {row("Total", before.total, after.total)}
            {row("Total IDR", before.totalIdr, after.totalIdr, "IDR", "IDR")}
        </CardContent>
    </Card>;
}
