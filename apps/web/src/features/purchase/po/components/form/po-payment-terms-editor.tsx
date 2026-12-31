import { useId } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { cn, formatCurrencyAmount, formatPercent } from "@/lib/utils";
import { defaultPaymentTerm } from "./po-editor-defaults";
import type { PoFinancialsFormValues } from "./po.form.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

const numeric = (value: unknown): number => Number.isFinite(Number(value ?? "")) ? Number(value) : 0;

// Term amounts use the supplier payable, not the grand total (po-discount BR11).
export function POPaymentTermsEditor({ payableTotal, currency }: { payableTotal: number; currency: SupplierCurrencyDTO }) {
    const { control, register, formState } = useFormContext<PoFinancialsFormValues>();
    const id = useId();
    const { fields, append, remove } = useFieldArray({ control, name: "payment_terms" });
    const terms = useWatch({ control, name: "payment_terms" }) ?? [];
    const totalBps = terms.reduce((sum, term) => sum + Math.round(numeric(term.percent_of_total) * 100), 0);
    const percentage = formatPercent(totalBps / 100);
    const errors = formState.errors.payment_terms;
    // An error of the whole list (the total, a server refusal) has no field of its own: it marks the first percent.
    const listError = errors?.root?.message ?? errors?.message;
    const listMessage = totalBps !== 10000 ? "Total persentase termin pembayaran harus tepat 100%" : listError;
    return (
        <section className="@container/terms flex min-w-0 flex-col gap-3 border-t pt-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-sm font-semibold">Termin Pembayaran</h3>
                <span aria-label="Total persentase termin" className="text-xs text-muted-foreground tabular-nums">Total {percentage}</span>
                <Button type="button" variant="ghost" size="sm" className="ml-auto h-10 px-1 text-primary" onClick={() => append(defaultPaymentTerm())}>
                    <Plus aria-hidden /> Tambah Termin
                </Button>
            </div>
            {!fields.length && <p className="text-xs text-muted-foreground">Belum ada termin. Total persentase harus 100%.</p>}
            {fields.map((field, index) => {
                const percentError = errors?.[index]?.percent_of_total?.message;
                const dateError = errors?.[index]?.due_date;
                // The inputs align at the bottom, because a label can wrap. An error text below an input needs the top instead.
                const invalid = Boolean(percentError || dateError);
                const percentErrorId = `${id}-percent-${index}`;
                return <div key={field.id} className={cn("grid min-w-0 grid-cols-1 items-end gap-3 @xs/terms:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] @lg/terms:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)]", invalid && "items-start")}>
                    <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                        Persentase termin {index + 1} (%)
                        <Input inputMode="decimal" placeholder="0" aria-label={`Persentase termin ${index + 1}`}
                            aria-invalid={percentError || (index === 0 && listError) ? true : undefined}
                            aria-describedby={percentError ? percentErrorId : undefined}
                            {...register(`payment_terms.${index}.percent_of_total`)} className="mt-1.5 h-9 text-right text-sm text-foreground tabular-nums" />
                        {percentError && <span id={percentErrorId} role="alert" className="block text-destructive">{percentError}</span>}
                    </label>
                    <DatePickerForm name={`payment_terms.${index}.due_date`} control={control} label={`Jatuh tempo termin ${index + 1}`} placeholder="Pilih tanggal"
                        error={dateError} />
                    <div className={cn("flex items-center justify-end gap-2 @xs/terms:col-span-2 @lg/terms:col-span-1", invalid && "@lg/terms:mt-5.5")}>
                        <span className="text-right text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">
                            {formatCurrencyAmount(payableTotal * numeric(terms[index]?.percent_of_total) / 100, currency)}
                        </span>
                        <Button type="button" variant="ghost" size="icon" className="max-md:size-11" aria-label="Hapus termin" onClick={() => remove(index)}>
                            <Trash2 aria-hidden />
                        </Button>
                    </div>
                </div>;
            })}
            {terms.length > 0 && listMessage && <p className="text-xs text-destructive">{listMessage}</p>}
        </section>
    );
}
