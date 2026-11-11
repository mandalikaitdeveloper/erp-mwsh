import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { formatCurrencyAmount } from "@/lib/utils";
import { defaultPaymentTerm } from "./po-editor-defaults";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

const numeric = (value: unknown): number => Number.isFinite(Number(value ?? "")) ? Number(value) : 0;

// Term amounts use the supplier payable, not the grand total (po-discount BR11).
export function POPaymentTermsEditor({ payableTotal, currency }: { payableTotal: number; currency: SupplierCurrencyDTO }) {
    const { control, register } = useFormContext<PurchaseOrderFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "payment_terms" });
    const terms = useWatch({ control, name: "payment_terms" }) ?? [];
    const totalBps = terms.reduce((sum, term) => sum + Math.round(numeric(term.percent_of_total) * 100), 0);
    return <section className="flex flex-col gap-3"><div className="flex items-center justify-between gap-3"><h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Termin Pembayaran</h3><span aria-label="Total persentase termin" className="text-xs font-black tabular-nums">Total: {(totalBps / 100).toFixed(2)}%</span><Button type="button" variant="outline" size="sm" onClick={() => append(defaultPaymentTerm())}><Plus className="mr-1.5 size-4" />Tambah Termin</Button></div>
        {fields.map((field, index) => <div key={field.id} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[120px_minmax(0,1fr)_auto]"><div><Input inputMode="decimal" placeholder="%" aria-label={`Persentase termin ${index + 1}`} {...register(`payment_terms.${index}.percent_of_total`)} className="h-9 text-xs" /></div><DatePickerForm name={`payment_terms.${index}.due_date`} control={control} label={`Jatuh tempo termin ${index + 1}`} placeholder="Pilih tanggal" /><div className="flex items-center justify-end gap-1"><span className="min-w-24 text-right text-xs font-black tabular-nums">{formatCurrencyAmount(payableTotal *numeric(terms[index]?.percent_of_total) / 100, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label="Hapus termin" onClick={() => remove(index)}><Trash2 className="size-4" /></Button></div></div>)}
        {terms.length > 0 && totalBps !== 10000 && <p className="text-[11px] font-bold text-destructive">Total persentase termin pembayaran harus tepat 100%</p>}
    </section>;
}
