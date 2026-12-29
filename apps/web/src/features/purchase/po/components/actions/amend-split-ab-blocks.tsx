import { useFormContext } from "react-hook-form";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SelectForm } from "@/components/ui/form/select";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseSplitTermsBModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { AmendTermRow, SplitChargeMode } from "@/features/purchase/po/po-amend-calc";
import { formatPercentText } from "@/features/purchase/po/revision/revision-compare-format";
import { AmendPaymentTerms } from "./amend-payment-terms";
import type { AmendFormValues, SplitFixedChargeRow } from "./amend-form";

export const SPLIT_READ_ONLY_HINT = "Split diajukan terpisah dari perubahan lain";
export const PERCENT_CHARGE_HINT = "Biaya persentase berlaku untuk tiap PO";

const CHARGE_MODE_OPTIONS: Array<{ value: SplitChargeMode; label: string }> = [
    { value: "KEEP_ON_A", label: "Tetap di PO A" },
    { value: "MOVE_TO_B", label: "Pindah ke PO B" },
    { value: "DIVIDE", label: "Dibagi" },
];
const isChargeMode = (value: string): value is SplitChargeMode => CHARGE_MODE_OPTIONS.some((option) => option.value === value);

const termsPatternHint = (percentages: Array<number | null>): string => {
    const known = percentages.filter((percent): percent is number => percent !== null).map(formatPercentText);
    return known.length === 0 ? "Termin PO B mengikuti pola PO A" : `Termin PO B mengikuti pola PO A (${known.join(", ")})`;
};

type AmendSplitAbBlocksProps = {
    currency: SupplierCurrencyDTO;
    fixedCharges: readonly SplitFixedChargeRow[];
    hasPercentCharge: boolean;
    termsB: { mode: PurchaseSplitTermsBModeDTO; rows: AmendTermRow[] };
    termsBPercentages: Array<number | null>;
    termsBError: string | null;
    // The percents of the payment terms of PO A: "Salin pola PO A" copies them to PO B (ui.md U20 hint).
    patternPercentages: Array<number | null>;
    // The result of the split on the client (U20 "Hasil", AC34): the supplier payable of each PO and the lines that move.
    result: { payableA: number; payableB: number; movedLines: number };
    onChargeMode: (slug: string, mode: SplitChargeMode) => void;
    onTermsMode: (mode: PurchaseSplitTermsBModeDTO) => void;
    onTermChange: (index: number, patch: Partial<AmendTermRow>) => void;
    onTermAdd: () => void;
    onTermRemove: (index: number) => void;
};

/**
 * The blocks that "Qty ke PO B" opens in the "Ubah PO" sheet (U20, BR24, BR28): "Biaya Tetap", "Termin PO B", and the result.
 * The amounts are a client hint; the server computes them at the approve (S10).
 */
export function AmendSplitAbBlocks({
    currency, fixedCharges, hasPercentCharge, termsB, termsBPercentages, termsBError, patternPercentages, result,
    onChargeMode, onTermsMode, onTermChange, onTermAdd, onTermRemove,
}: AmendSplitAbBlocksProps) {
    const { control } = useFormContext<AmendFormValues>();
    const show = (amount: number) => formatCurrencyAmount(amount, currency);
    return <>
        <section className="flex flex-col gap-3" aria-label="Biaya Tetap">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya Tetap</h3>
            {fixedCharges.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">PO ini tidak punya biaya tetap.</CardContent></Card>}
            {fixedCharges.map((charge) => <Card key={charge.slug} className="py-0 rounded-md border-border shadow-none"><CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-end">
                <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-foreground">{charge.label}</p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">Nominal {show(charge.amount)}</p>
                    <p className="text-xs tabular-nums text-foreground">{`PO A ${show(charge.a)} · PO B ${show(charge.b)}`}</p>
                </div>
                <SelectForm name={`splitCharges.${charge.slug}`} control={control} label={`Perlakuan ${charge.label}`} options={CHARGE_MODE_OPTIONS}
                    onValueChange={(value) => { if (isChargeMode(value)) onChargeMode(charge.slug, value); }} />
            </CardContent></Card>)}
            {hasPercentCharge && <p className="text-[11px] text-muted-foreground">{PERCENT_CHARGE_HINT}</p>}
        </section>
        <section className="flex flex-col gap-3" aria-label="Termin PO B">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Termin PO B</h3>
            <RadioGroup value={termsB.mode} onValueChange={(value) => { if (value === "COPY_PATTERN" || value === "MANUAL") onTermsMode(value); }} className="gap-2" aria-label="Termin PO B">
                <div className="flex items-center gap-2"><RadioGroupItem value="COPY_PATTERN" id="amend-terms-b-copy" /><Label htmlFor="amend-terms-b-copy" className="text-xs font-semibold">Salin pola PO A</Label></div>
                <div className="flex items-center gap-2"><RadioGroupItem value="MANUAL" id="amend-terms-b-manual" /><Label htmlFor="amend-terms-b-manual" className="text-xs font-semibold">Atur termin PO B</Label></div>
            </RadioGroup>
            {termsB.mode === "COPY_PATTERN" && <p className="text-[11px] text-muted-foreground">{termsPatternHint(patternPercentages)}</p>}
            {termsB.mode === "MANUAL" && <>
                <AmendPaymentTerms terms={termsB.rows} percentages={termsBPercentages} currency={currency} error={termsBError} fieldPrefix="termsB.rows" labelSuffix=" PO B"
                    title="Termin PO B" payableLabel="nilai PO B" onChange={onTermChange} onAdd={onTermAdd} onRemove={onTermRemove} />
            </>}
        </section>
        <Card className="py-0 gap-0 rounded-md border-border bg-muted/30 shadow-none" aria-label="Hasil split"><CardContent className="grid gap-2 p-4 text-xs tabular-nums sm:grid-cols-2">
            <p><span className="font-bold">PO A</span> · tagihan supplier {show(result.payableA)}</p>
            <p><span className="font-bold">PO B</span> · {result.movedLines} baris · tagihan supplier {show(result.payableB)}</p>
        </CardContent></Card>
    </>;
}
