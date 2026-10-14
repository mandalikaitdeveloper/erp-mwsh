import { Plus, Trash2 } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import type { AmendState, AmendFormValues } from "./amend-form";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../form/po-editor-defaults";

const CHARGE_OPTIONS = [{ value: "PERCENT", label: "Persentase" }, { value: "FIXED", label: "Nominal" }];

export function AmendCharges({ charges, currencyChanged, onChange }: {
    charges: AmendState["charges"];
    currencyChanged: boolean;
    onChange: (charges: AmendState["charges"]) => void;
}) {
    const { control } = useFormContext<AmendFormValues>();
    const update = (index: number, patch: Partial<AmendState["charges"][number]>) =>
        onChange(charges.map((charge, i) => i === index ? { ...charge, ...patch } : charge));
    return <section className="flex flex-col gap-3" aria-label="Biaya">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya</h3>
            <Button type="button" variant="outline" size="sm" className="rounded-md border-info/25 text-info shadow-none hover:bg-info/10" onClick={() => onChange([...charges, { label: "", charge_type: "FIXED", value: "", category_slug: LEGACY_CHARGE_CATEGORY_SLUG }])}>
                <Plus className="size-4" />Tambah biaya
            </Button>
        </div>
        {charges.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">Belum ada biaya tambahan.</CardContent></Card>}
        {charges.map((charge, index) => <Card key={index} className="py-0 rounded-md border-border shadow-none"><CardContent className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_130px_120px_32px] sm:items-end">
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1">
                <InputForm name={`charges.${index}.label`} control={control} label="Label biaya" aria-label={`Label biaya ${index + 1}`} onChange={(event) => update(index, { label: event.target.value })} className="bg-card text-xs" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <SelectForm name={`charges.${index}.charge_type`} control={control} label={`Tipe biaya ${index + 1}`} options={CHARGE_OPTIONS} onValueChange={(value) => {
                    if ((value === "PERCENT" || value === "FIXED") && value !== charge.charge_type) update(index, { charge_type: value, value: "" });
                }} />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <InputForm name={`charges.${index}.value`} control={control} label={charge.charge_type === "PERCENT" ? "Persentase (%)" : "Nominal"} inputMode="decimal" aria-label={`Nilai biaya ${index + 1}`} onChange={(event) => update(index, { value: event.target.value })}
                    className={`bg-card text-right text-xs tabular-nums ${currencyChanged && charge.charge_type === "FIXED" ? "border-warning" : ""}`} />
            </div>
            <div className="col-span-2 flex justify-end sm:col-span-1">
                <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus biaya ${index + 1}`} onClick={() => onChange(charges.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>
            </div>
        </CardContent></Card>)}
    </section>;
}
