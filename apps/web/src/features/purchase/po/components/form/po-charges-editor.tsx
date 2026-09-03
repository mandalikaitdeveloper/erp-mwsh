import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyAmount } from "@/lib/utils";
import { defaultCharge } from "./po-editor-defaults";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

const numeric = (value: unknown): number => {
    const result = Number(value ?? "");
    return Number.isFinite(result) ? result : 0;
};

export function POChargesEditor({ subtotal, currency }: { subtotal: number; currency: SupplierCurrencyDTO }) {
    const { control, register, setValue } = useFormContext<PurchaseOrderFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "charges" });
    const charges = useWatch({ control, name: "charges" }) ?? [];
    return <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between"><h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Biaya Tambahan</h3><Button type="button" variant="outline" size="sm" onClick={() => append(defaultCharge())}><Plus className="mr-1.5 size-4" />Tambah Biaya</Button></div>
        {fields.map((field, index) => {
            const row = charges[index];
            const amount = row?.charge_type === "FIXED" ? numeric(row.fixed_amount) : subtotal * numeric(row?.percent_value) / 100;
            return <div key={field.id} className="grid grid-cols-[1fr_120px_120px_auto] items-center gap-2" role="row" aria-label={`Biaya ${index + 1}`}>
                <Input placeholder="Label biaya" {...register(`charges.${index}.label`)} className="h-9 text-xs" />
                <select aria-label="Tipe biaya" className="h-9 rounded-md border border-input bg-card px-2 text-xs" {...register(`charges.${index}.charge_type`, { onChange: (event) => { const type = event.target.value; setValue(`charges.${index}.percent_value`, type === "PERCENT" ? row?.percent_value ?? "" : ""); setValue(`charges.${index}.fixed_amount`, type === "FIXED" ? row?.fixed_amount ?? "" : ""); } })}><option value="PERCENT">Persentase</option><option value="FIXED">Nominal</option></select>
                <Input inputMode="decimal" placeholder={row?.charge_type === "FIXED" ? "Nominal" : "%"} {...register(`charges.${index}.${row?.charge_type === "FIXED" ? "fixed_amount" : "percent_value"}`)} className="h-9 text-xs" />
                <div className="flex items-center gap-1"><span className="min-w-24 text-right text-xs font-black tabular-nums">{formatCurrencyAmount(amount, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label="Hapus biaya" onClick={() => remove(index)}><Trash2 className="size-4" /></Button></div>
            </div>;
        })}
    </section>;
}
