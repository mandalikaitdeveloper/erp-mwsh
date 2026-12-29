import { useRef } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { formatDeduction } from "@/features/purchase/po/po-discount";
import type { AmendChargeRow, AmendState, AmendFormValues } from "./amend-form";
import { PoChargeCategorySelect } from "../form/po-charge-category-select";
import { applyChargeCategoryDefaults } from "@/features/purchase/po/po-charge-defaults";
import type { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";

// Client-only row ids: state rows have no id of their own and the ids never reach the request (chargesFromState).
let nextChargeRowId = 0;
const newChargeRowId = (): string => `charge-row-${++nextChargeRowId}`;

const CHARGE_OPTIONS = [{ value: "PERCENT", label: "Persentase" }, { value: "FIXED", label: "Nominal" }];

export const INACTIVE_CATEGORY_NOTICE = "Jenis biaya nonaktif memakai perlakuan tersimpan pada pratinjau. Nilai akhir dihitung oleh server.";

export function AmendCharges({ charges, currencyChanged, picker, fieldErrors, onChange, currency, rowAmounts, sectionError, inactiveCategoryNotice, readOnly = false }: {
    charges: AmendState["charges"];
    currencyChanged: boolean;
    picker: ReturnType<typeof useChargeCategorySelector>;
    // Server issues keyed by payload path; the payload sends every charge in state order.
    fieldErrors: Record<string, string>;
    onChange: (charges: AmendState["charges"]) => void;
    currency: SupplierCurrencyDTO;
    // Preview of each row in the PO currency (preview only, FD09). A discount row is a deduction (po-discount N6).
    rowAmounts: readonly AmendChargeRow[];
    // PO_DISCOUNT_EXCEEDS_SUBTOTAL from the server, or the preview of the same rule.
    sectionError: string | null;
    // A row has a category outside the active masters: its preview keeps the stored pair (BR8).
    inactiveCategoryNotice: boolean;
    // A waiting revision locks every charge control (BB35, ui.md → Ubah PO).
    readOnly?: boolean;
}) {
    const { control } = useFormContext<AmendFormValues>();
    // One id per row, in row order. Add and remove keep it aligned; a length change from outside (reset) is padded or cut.
    const rowIds = useRef<string[]>([]);
    while (rowIds.current.length < charges.length) rowIds.current.push(newChargeRowId());
    if (rowIds.current.length > charges.length) rowIds.current.length = charges.length;
    const addCharge = () => {
        rowIds.current.push(newChargeRowId());
        onChange([...charges, { label: "", charge_type: "FIXED", value: "", category_slug: "" }]);
    };
    const removeCharge = (index: number) => {
        rowIds.current.splice(index, 1);
        onChange(charges.filter((_, i) => i !== index));
    };
    const fieldError = (key: string) => (fieldErrors[key] ? { message: fieldErrors[key] } : undefined);
    // The parent reconciles the switches from the new charge list (a charge turns its conflicting switch off, BR14).
    const update = (index: number, patch: Partial<AmendState["charges"][number]>) =>
        onChange(charges.map((charge, i) => i === index ? { ...charge, ...patch } : charge));
    const applyCategory = (index: number, slug: string) => {
        const category = picker.bySlug.get(slug);
        const charge = charges[index];
        if (!category || !charge) return;
        update(index, { category_slug: slug, billed_by: category.billed_by, treatment: category.treatment, ...applyChargeCategoryDefaults(charge, category) });
    };
    return <section className="flex flex-col gap-3" aria-label="Biaya">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya</h3>
            <Button type="button" variant="outline" size="sm" className="rounded-md border-info/25 text-info shadow-none hover:bg-info/10" disabled={readOnly} onClick={addCharge}>
                <Plus className="size-4" />Tambah biaya
            </Button>
        </div>
        {charges.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">Belum ada biaya tambahan.</CardContent></Card>}
        {charges.map((charge, index) => <Card key={rowIds.current[index]} className="py-0 rounded-md border-border shadow-none"><CardContent className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-[170px_minmax(0,1fr)_160px_120px_32px] sm:items-end">
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1">
                <PoChargeCategorySelect name={`charges.${index}.category_slug`} control={control} label={`Jenis biaya ${index + 1}`} options={picker.options} isLoading={picker.isLoading} loadFailed={picker.error !== null} disabled={readOnly} error={fieldError(`charges.${index}.category_slug`)} onValueChange={(slug) => applyCategory(index, slug)} />
                {charge.billed_by === "THIRD_PARTY" && <span className="w-fit rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Pihak ketiga</span>}
            </div>
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1">
                <InputForm name={`charges.${index}.label`} control={control} label="Label biaya" aria-label={`Label biaya ${index + 1}`} error={fieldError(`charges.${index}.label`)} readOnly={readOnly} onChange={(event) => update(index, { label: event.target.value })} className="bg-card text-xs" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <SelectForm name={`charges.${index}.charge_type`} control={control} label={`Tipe biaya ${index + 1}`} options={CHARGE_OPTIONS} disabled={readOnly} onValueChange={(value) => {
                    if ((value === "PERCENT" || value === "FIXED") && value !== charge.charge_type) update(index, { charge_type: value, value: "" });
                }} />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <InputForm name={`charges.${index}.value`} control={control} label={charge.charge_type === "PERCENT" ? "Persentase (%)" : "Nominal"} inputMode="decimal" aria-label={`Nilai biaya ${index + 1}`} error={fieldError(`charges.${index}.${charge.charge_type === "PERCENT" ? "percent_value" : "fixed_amount"}`)} readOnly={readOnly} onChange={(event) => update(index, { value: event.target.value })}
                    className={`bg-card text-right text-xs tabular-nums ${currencyChanged && charge.charge_type === "FIXED" ? "border-warning" : ""}`} />
            </div>
            <div className="col-span-2 flex justify-end sm:col-span-1">
                <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus biaya ${index + 1}`} disabled={readOnly} onClick={() => removeCharge(index)}><Trash2 className="size-4" /></Button>
            </div>
            <div className="col-span-2 flex items-baseline justify-end gap-2 text-xs sm:col-span-5">
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Jumlah</span>
                <span className="font-black tabular-nums">{rowAmounts[index]?.discount ? formatDeduction(rowAmounts[index].amount, currency) : formatCurrencyAmount(rowAmounts[index]?.amount ?? 0, currency)}</span>
            </div>
        </CardContent></Card>)}
        {inactiveCategoryNotice && <p className="text-[11px] text-muted-foreground">{INACTIVE_CATEGORY_NOTICE}</p>}
        {sectionError && <p role="alert" className="text-xs text-destructive">{sectionError}</p>}
    </section>;
}
