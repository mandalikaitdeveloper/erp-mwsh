import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectForm } from "@/components/ui/form/select";
import { formatCurrencyAmount } from "@/lib/utils";
import { defaultCharge } from "./po-editor-defaults";
import { PoChargeCategorySelect } from "./po-charge-category-select";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { applyChargeCategoryDefaults } from "@/features/purchase/po/po-charge-defaults";
import { PoChargeFlagSwitches } from "../charge-flag-switches";
import { reconcileChargeFlags, type PoChargeFlags } from "@/features/purchase/po/po-flags";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

const numeric = (value: unknown): number => {
    const result = Number(value ?? "");
    return Number.isFinite(result) ? result : 0;
};

export function POChargesEditor({ subtotal, currency }: { subtotal: number; currency: SupplierCurrencyDTO }) {
    const { control, register, setValue, formState } = useFormContext<PurchaseOrderFormValues>();
    const picker = useChargeCategorySelector();
    const { fields, append, remove } = useFieldArray({ control, name: "charges" });
    const charges = useWatch({ control, name: "charges" }) ?? [];
    const flags = {
        noAdditionalCharges: useWatch({ control, name: "no_additional_charges" }) === true,
        vatExempt: useWatch({ control, name: "vat_exempt" }) === true,
    };
    const setFlags = (next: PoChargeFlags) => {
        setValue("no_additional_charges", next.noAdditionalCharges, { shouldDirty: true });
        setValue("vat_exempt", next.vatExempt, { shouldDirty: true });
    };
    // A new row has no category yet, so it only conflicts with "Tanpa biaya tambahan"; a category with INPUT_VAT
    // turns "Non-PPN" off through the same rule when the row is loaded or re-read.
    const addCharge = () => {
        append(defaultCharge());
        setFlags(reconcileChargeFlags(flags, [...charges, {}]));
    };
    // Picking a category fills its defaults and its treatment, then the switches follow the new charge list (BR14).
    const applyCategory = (index: number, slug: string) => {
        const category = picker.bySlug.get(slug);
        const charge = charges[index];
        if (!category || !charge) return;
        const defaults = applyChargeCategoryDefaults({ label: charge.label ?? "", charge_type: charge.charge_type ?? "PERCENT", value: (charge.charge_type === "FIXED" ? charge.fixed_amount : charge.percent_value) ?? "" }, category);
        setValue(`charges.${index}.label`, defaults.label, { shouldDirty: true });
        setValue(`charges.${index}.charge_type`, defaults.charge_type, { shouldDirty: true });
        setValue(`charges.${index}.percent_value`, defaults.charge_type === "PERCENT" ? defaults.value : "", { shouldDirty: true });
        setValue(`charges.${index}.fixed_amount`, defaults.charge_type === "FIXED" ? defaults.value : "", { shouldDirty: true });
        setValue(`charges.${index}.treatment`, category.treatment, { shouldDirty: true });
        setFlags(reconcileChargeFlags(flags, charges.map((item, i) => i === index ? { ...item, treatment: category.treatment } : item)));
    };
    return <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3"><h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Biaya Tambahan</h3><Button type="button" variant="outline" size="sm" onClick={addCharge}><Plus className="mr-1.5 size-4" />Tambah Biaya</Button></div>
        <PoChargeFlagSwitches flags={flags} charges={charges} onChange={setFlags} />
        {fields.map((field, index) => {
            const row = charges[index];
            const amount = row?.charge_type === "FIXED" ? numeric(row.fixed_amount) : subtotal * numeric(row?.percent_value) / 100;
            return <div key={field.id} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[170px_minmax(0,1fr)_140px_120px_auto]" role="row" aria-label={`Biaya ${index + 1}`}>
                <PoChargeCategorySelect name={`charges.${index}.category_slug`} control={control} label={`Jenis biaya ${index + 1}`} options={picker.options} isLoading={picker.isLoading} loadFailed={picker.error !== null} error={formState.errors.charges?.[index]?.category_slug} onValueChange={(slug) => applyCategory(index, slug)} />
                <Input placeholder="Label biaya" {...register(`charges.${index}.label`)} className="h-9 text-xs" />
                <SelectForm
                    name={`charges.${index}.charge_type`}
                    control={control}
                    label="Tipe biaya"
                    placeholder="Pilih tipe"
                    options={[{ value: "PERCENT", label: "Persentase" }, { value: "FIXED", label: "Nominal" }]}
                    onValueChange={(type) => {
                        setValue(`charges.${index}.percent_value`, type === "PERCENT" ? row?.percent_value ?? "" : "");
                        setValue(`charges.${index}.fixed_amount`, type === "FIXED" ? row?.fixed_amount ?? "" : "");
                    }}
                />
                <Input inputMode="decimal" placeholder={row?.charge_type === "FIXED" ? "Nominal" : "%"} {...register(`charges.${index}.${row?.charge_type === "FIXED" ? "fixed_amount" : "percent_value"}`)} className="h-9 text-xs" />
                <div className="flex items-center gap-1"><span className="min-w-24 text-right text-xs font-black tabular-nums">{formatCurrencyAmount(amount, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label="Hapus biaya" onClick={() => remove(index)}><Trash2 className="size-4" /></Button></div>
            </div>;
        })}
    </section>;
}
