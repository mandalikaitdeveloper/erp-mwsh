import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
        {terms.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">Belum ada termin pembayaran.</CardContent></Card>}
        {terms.map((term, index) => {
            const auto = index === lastUnlocked;
            return <Card key={term.slug ?? `new-${index}`} className="py-0 rounded-md border-border shadow-none"><CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">Termin #{index + 1}</span>
                    <Badge variant="outline" className={`text-[9px] font-black uppercase tracking-widest ${term.locked ? "border-success/25 bg-success/10 text-success" : auto ? "border-info/25 bg-info/10 text-info" : "border-border bg-muted text-muted-foreground"}`}>
                        {term.locked ? "Lunas · Terkunci" : auto ? "Sisa otomatis" : "Belum dibayar"}
                    </Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`amend-term-amount-${index}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Nominal</Label>
                        {term.locked || auto
                            ? <Input id={`amend-term-amount-${index}`} readOnly aria-label={`Nominal termin ${index + 1}`} value={formatCurrencyAmount(term.amount, currency)} className="h-9 bg-muted/30 text-right text-sm font-bold tabular-nums" />
                            : <Input id={`amend-term-amount-${index}`} inputMode="decimal" aria-label={`Nominal termin ${index + 1}`} value={term.input ?? String(term.amount)} onChange={(event) => onChange(index, { input: event.target.value, amount: parseAmountInput(event.target.value) })} className="h-9 bg-card text-right text-xs tabular-nums" />}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`amend-term-date-${index}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Jatuh tempo</Label>
                        <Input id={`amend-term-date-${index}`} type="date" aria-label={`Jatuh tempo termin ${index + 1}`} disabled={term.locked} value={term.due_date} onChange={(event) => onChange(index, { due_date: event.target.value })} className="h-9 bg-card text-xs" />
                    </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] tabular-nums text-muted-foreground">{percentages[index]?.toLocaleString("id-ID", { maximumFractionDigits: 2 })}% dari total PO</span>
                    {!term.locked && <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus termin ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button>}
                </div>
            </CardContent></Card>;
        })}
        {error && <Alert variant="destructive" className="rounded-md border-destructive/25 bg-destructive/10"><TriangleAlert aria-hidden="true" /><AlertDescription className="text-xs text-destructive">{error}</AlertDescription></Alert>}
    </section>;
}
