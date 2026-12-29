import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CURRENCY_SYMBOL } from "@/lib/utils/currency";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { parseAmountInput, type AmendTermRow } from "@/features/purchase/po/po-amend-calc";
import type { AmendFormValues } from "./amend-form";

export function AmendPaymentTerms({ terms, percentages, currency, error, onChange, onAdd, onRemove, fieldPrefix = "terms", labelSuffix = "", title = "Termin Pembayaran", payableLabel = "tagihan supplier" }: {
    terms: AmendTermRow[];
    percentages: Array<number | null>;
    currency: SupplierCurrencyDTO;
    error: string | null;
    onChange: (index: number, patch: Partial<AmendTermRow>) => void;
    onAdd: () => void;
    onRemove: (index: number) => void;
    // The editor of PO B (BR24) reuses this component: its rows live under `termsB.rows` and its labels end with " PO B".
    fieldPrefix?: "terms" | "termsB.rows";
    labelSuffix?: string;
    title?: string;
    payableLabel?: string;
}) {
    const { control } = useFormContext<AmendFormValues>();
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    return <section className="flex flex-col gap-3" aria-label={`Termin pembayaran${labelSuffix}`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">{title}</h3>
            <Button type="button" variant="outline" size="sm" className="rounded-md border-info/25 text-info shadow-none hover:bg-info/10" onClick={onAdd}><Plus className="size-4" />Tambah termin</Button></div>
        {terms.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">Belum ada termin pembayaran.</CardContent></Card>}
        {terms.map((term, index) => {
            const auto = index === lastUnlocked;
            return <Card key={term.slug ?? `new-${index}`} className="py-0 rounded-md border-border shadow-none"><CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">Termin #{index + 1}</span>
                    <Badge variant="outline" className={`text-[9px] font-black uppercase tracking-widest ${term.locked ? "border-success/25 bg-success/10 text-success" : auto ? "border-info/25 bg-info/10 text-info" : "border-border bg-muted text-muted-foreground"}`}>
                        {term.locked ? (term.partlyPaid ? "Dibayar Sebagian · Terkunci" : "Lunas · Terkunci") : auto ? "Sisa otomatis" : "Belum dibayar"}
                    </Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <InputForm name={`${fieldPrefix}.${index}.input`} control={control} label="Nominal" readOnly={term.locked || auto} inputMode="decimal" aria-label={`Nominal termin${labelSuffix} ${index + 1}`}
                            onChange={(event) => { if (!term.locked && !auto) onChange(index, { input: event.target.value, amount: parseAmountInput(event.target.value) }); }}
                            suffix={!term.locked && !auto ? <span className="text-[11px] text-muted-foreground">{CURRENCY_SYMBOL[currency]}</span> : undefined}
                            className={`text-right text-xs tabular-nums ${term.locked || auto ? "bg-muted/30 font-bold" : "bg-card"}`} />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <DatePickerForm name={`${fieldPrefix}.${index}.due_date`} control={control} label={`Jatuh tempo termin${labelSuffix} ${index + 1}`} placeholder="Pilih tanggal jatuh tempo" disabled={term.locked}
                            onChange={(date) => onChange(index, { due_date: date })} className="min-w-0" />
                    </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] tabular-nums text-muted-foreground">{(auto && !(term.amount > 0)) || percentages[index] == null ? "-" : `${percentages[index].toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`} dari {payableLabel}</span>
                    {!term.locked && <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus termin${labelSuffix} ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button>}
                </div>
            </CardContent></Card>;
        })}
        {error && <Alert variant="destructive" className="rounded-md border-destructive/25 bg-destructive/10"><TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-destructive">{error}</AlertDescription></Alert>}
    </section>;
}
