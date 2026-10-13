import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    return <section className="flex flex-col gap-2" aria-label="Termin pembayaran">
        <div className="flex items-center justify-between"><h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Termin Pembayaran</h3>
            <Button type="button" variant="outline" size="sm" onClick={onAdd}><Plus className="mr-1.5 size-4" />Tambah termin</Button></div>
        {terms.map((term, index) => {
            const auto = index === lastUnlocked;
            return <div key={term.slug ?? `new-${index}`} className="grid grid-cols-[32px_minmax(0,1fr)_150px_64px_32px] items-center gap-2">
                <span className="text-xs font-bold">#{index + 1}</span>
                {term.locked || auto
                    ? <p className="text-xs tabular-nums"><span className="font-black">{formatCurrencyAmount(term.amount, currency)}</span> <span className={term.locked ? "text-success" : "text-muted-foreground"}>{term.locked ? "Lunas · Terkunci" : "Sisa otomatis"}</span></p>
                    : <Input inputMode="decimal" aria-label={`Nominal termin ${index + 1}`} value={term.input ?? String(term.amount)} onChange={(event) => onChange(index, { input: event.target.value, amount: parseAmountInput(event.target.value) })} className="h-9 text-right text-xs tabular-nums" />}
                <Input type="date" aria-label={`Jatuh tempo termin ${index + 1}`} disabled={term.locked} value={term.due_date} onChange={(event) => onChange(index, { due_date: event.target.value })} className="h-9 text-xs" />
                <span className="text-right text-[11px] tabular-nums text-muted-foreground">{percentages[index]?.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</span>
                {term.locked ? <span /> : <Button type="button" variant="ghost" size="icon" aria-label={`Hapus termin ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button>}
            </div>;
        })}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </section>;
}
