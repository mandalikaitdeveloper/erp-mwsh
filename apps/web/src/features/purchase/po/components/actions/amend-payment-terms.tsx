import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { parseAmountInput, type AmendTermRow } from "../../po-amend-calc";

export function AmendPaymentTerms({ terms, percentages, currency, error, onChange, onAdd, onRemove }: {
    terms: AmendTermRow[];
    percentages: number[];
    currency: SupplierCurrencyDTO;
    error: string | null;
    onChange: (index: number, patch: Partial<AmendTermRow>) => void;
    onAdd: () => void;
    onRemove: (index: number) => void;
}) {
    const lastUnlocked = terms.reduce((last, term, index) => (term.locked ? last : index), -1);
    return <section className="flex flex-col gap-3" aria-label="Termin pembayaran">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Termin Pembayaran</h3>
            <Button type="button" variant="outline" size="sm" className="rounded-md border-info/25 text-info shadow-none hover:bg-info/10" onClick={onAdd}><Plus className="size-4" />Tambah termin</Button></div>
        {terms.length === 0 && <p className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-xs text-muted-foreground">Belum ada termin pembayaran.</p>}
        {terms.map((term, index) => {
            const auto = index === lastUnlocked;
            return <Card key={term.slug ?? `new-${index}`} className="rounded-md border-border shadow-none"><CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">Termin #{index + 1}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${term.locked ? "border-success/25 bg-success/10 text-success" : auto ? "border-info/25 bg-info/10 text-info" : "border-border bg-muted text-muted-foreground"}`}>
                        {term.locked ? "Lunas · Terkunci" : auto ? "Sisa otomatis" : "Belum dibayar"}
                    </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Nominal</span>
                {term.locked || auto
                    ? <p className="flex min-h-9 items-center rounded-md border border-border bg-muted/30 px-3 text-sm font-bold tabular-nums text-foreground">{formatCurrencyAmount(term.amount, currency)}</p>
                    : <Input inputMode="decimal" aria-label={`Nominal termin ${index + 1}`} value={term.input ?? String(term.amount)} onChange={(event) => onChange(index, { input: event.target.value, amount: parseAmountInput(event.target.value) })} className="h-9 bg-card text-right text-xs tabular-nums" />}
                </div>
                <label className="flex min-w-0 flex-col gap-1.5 text-[10px] font-extrabold uppercase text-muted-foreground">Jatuh tempo
                    <Input type="date" aria-label={`Jatuh tempo termin ${index + 1}`} disabled={term.locked} value={term.due_date} onChange={(event) => onChange(index, { due_date: event.target.value })} className="h-9 bg-card text-xs font-normal normal-case" />
                </label>
                </div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] tabular-nums text-muted-foreground">{percentages[index]?.toLocaleString("id-ID", { maximumFractionDigits: 2 })}% dari total PO</span>
                    {!term.locked && <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus termin ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button>}
                </div>
            </CardContent></Card>;
        })}
        {error && <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    </section>;
}
