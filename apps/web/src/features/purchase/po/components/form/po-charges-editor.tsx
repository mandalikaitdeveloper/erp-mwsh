import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectForm } from "@/components/ui/form/select";
import { formatCurrencyAmount } from "@/lib/utils";
import { previewChargesFromForm } from "@/features/purchase/po/po-charge-preview";
import { previewChargeAmounts, summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, formatDeduction } from "@/features/purchase/po/po-discount";
import { defaultCharge } from "./po-editor-defaults";
import { PoChargeCategorySelect } from "./po-charge-category-select";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import { applyChargeCategoryDefaults } from "@/features/purchase/po/po-charge-defaults";
import { PoChargeFlagSwitches } from "../charge-flag-switches";
import { reconcileChargeFlags, type PoChargeFlags } from "@/features/purchase/po/po-flags";
import type { PoFinancialsFormValues } from "./po.form.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";

const SummaryLine = ({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) => (
    <div className={`flex justify-between gap-6 ${strong ? "font-bold text-foreground" : "text-muted-foreground"}`}><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>
);

/** A charge field with a visible label, so the row reads clearly in the narrow financials sheet. */
const ChargeField = ({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) => (
    <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={id} className="block text-[10px] font-extrabold uppercase text-muted-foreground">{label}</label>
        {children}
        {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
);
const invalidProps = (id: string, error: string | undefined) => (error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});

export function POChargesEditor({ subtotal, currency }: { subtotal: number; currency: SupplierCurrencyDTO }) {
    const { control, register, setValue, formState } = useFormContext<PoFinancialsFormValues>();
    const picker = useChargeCategorySelector();
    const { fields, append, remove } = useFieldArray({ control, name: "charges" });
    const charges = useWatch({ control, name: "charges" }) ?? [];
    // Preview only (FD09, N6): the sign comes from the treatment of the row, with the master pair of BR8; the server decides.
    const previewCharges = previewChargesFromForm(charges, picker.bySlug);
    const rowAmounts = previewChargeAmounts(subtotal, previewCharges, 1);
    const scopes = summarizeChargeScopes(subtotal, previewCharges, 1);
    const sectionError = formState.errors.charges?.message ?? formState.errors.charges?.root?.message ?? (scopes.discountExceedsSubtotal ? DISCOUNT_EXCEEDS_MESSAGE : null);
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
    // Each charge is one panel. The layout follows the width of this section, not the screen: in the 544px financials sheet the
    // four fields sit in two columns and the amount wraps to its own line; from @3xl (the wizard) the panel becomes one row.
    return <section className="@container flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">Biaya Tambahan</h3><Button type="button" variant="outline" size="sm" onClick={addCharge}><Plus className="mr-1.5 size-4" />Tambah Biaya</Button></div>
        <PoChargeFlagSwitches flags={flags} charges={charges} onChange={setFlags} />
        {fields.map((field, index) => {
            const row = charges[index];
            const amount = rowAmounts[index]?.amount ?? 0;
            const isDiscount = previewCharges[index]?.treatment === "DISCOUNT";
            const labelId = `charge-label-${field.id}`;
            const valueId = `charge-value-${field.id}`;
            const labelError = formState.errors.charges?.[index]?.label?.message;
            const valueError = formState.errors.charges?.[index]?.[row?.charge_type === "FIXED" ? "fixed_amount" : "percent_value"]?.message;
            return <div key={field.id} className="grid grid-cols-1 items-end gap-x-4 gap-y-4 rounded-lg border border-border bg-card p-4 @md:grid-cols-2 @3xl:grid-cols-[170px_minmax(120px,1fr)_140px_120px_auto] @3xl:gap-x-3 @3xl:rounded-none @3xl:border-0 @3xl:bg-transparent @3xl:p-0" role="row" aria-label={`Biaya ${index + 1}`}>
                <PoChargeCategorySelect name={`charges.${index}.category_slug`} control={control} label={`Jenis biaya ${index + 1}`} options={picker.options} isLoading={picker.isLoading} loadFailed={picker.error !== null} error={formState.errors.charges?.[index]?.category_slug} onValueChange={(slug) => applyCategory(index, slug)} />
                <ChargeField id={labelId} label="Label" error={labelError}>
                    <Input id={labelId} placeholder="Label biaya" {...register(`charges.${index}.label`)} {...invalidProps(labelId, labelError)} className="h-9 text-xs" />
                </ChargeField>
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
                <ChargeField id={valueId} label={row?.charge_type === "FIXED" ? "Nominal" : "Persentase (%)"} error={valueError}>
                    <Input id={valueId} inputMode="decimal" placeholder={row?.charge_type === "FIXED" ? "Nominal" : "%"} {...register(`charges.${index}.${row?.charge_type === "FIXED" ? "fixed_amount" : "percent_value"}`)} {...invalidProps(valueId, valueError)} className="h-9 text-xs" />
                </ChargeField>
                <div className="flex items-center justify-between gap-2 border-t border-border pt-3 @md:col-span-2 @3xl:col-span-1 @3xl:justify-end @3xl:border-0 @3xl:pt-0">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground @3xl:hidden">Jumlah biaya</span>
                    <span className="flex items-center gap-1"><span className="min-w-24 text-right text-xs font-black tabular-nums">{isDiscount ? formatDeduction(amount, currency) : formatCurrencyAmount(amount, currency)}</span><Button type="button" variant="ghost" size="icon" aria-label="Hapus biaya" onClick={() => remove(index)}><Trash2 className="size-4" /></Button></span>
                </div>
            </div>;
        })}
        {sectionError && <p role="alert" className="text-xs text-destructive">{sectionError}</p>}
        {scopes.discount > 0 && <dl aria-label="Ringkasan biaya" className="ml-auto flex w-full max-w-xs flex-col gap-1 text-xs">
            <SummaryLine label="Subtotal" value={formatCurrencyAmount(scopes.subtotal, currency)} />
            <SummaryLine label="Diskon" value={formatDeduction(scopes.discount, currency)} />
            <SummaryLine label="Tagihan supplier" value={formatCurrencyAmount(scopes.supplierPayable, currency)} strong />
        </dl>}
    </section>;
}
