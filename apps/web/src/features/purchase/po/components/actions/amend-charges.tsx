import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AmendState } from "./amend-form";

export function AmendCharges({ charges, currencyChanged, onChange }: {
    charges: AmendState["charges"];
    currencyChanged: boolean;
    onChange: (charges: AmendState["charges"]) => void;
}) {
    const update = (index: number, patch: Partial<AmendState["charges"][number]>) =>
        onChange(charges.map((charge, i) => i === index ? { ...charge, ...patch } : charge));
    return <section className="flex flex-col gap-3" aria-label="Biaya">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Biaya</h3>
            <Button type="button" variant="outline" size="sm" className="rounded-md border-info/25 text-info shadow-none hover:bg-info/10" onClick={() => onChange([...charges, { label: "", charge_type: "FIXED", value: "" }])}>
                <Plus className="size-4" />Tambah biaya
            </Button>
        </div>
        {charges.length === 0 && <Card className="py-0 rounded-md border-dashed border-border bg-muted/30 shadow-none"><CardContent className="p-4 text-xs text-muted-foreground">Belum ada biaya tambahan.</CardContent></Card>}
        {charges.map((charge, index) => <Card key={index} className="py-0 rounded-md border-border shadow-none"><CardContent className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_130px_120px_32px] sm:items-end">
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1">
                <Label htmlFor={`amend-charge-label-${index}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Label biaya</Label>
                <Input id={`amend-charge-label-${index}`} aria-label={`Label biaya ${index + 1}`} value={charge.label} onChange={(event) => update(index, { label: event.target.value })} className="h-9 bg-card text-xs" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`amend-charge-type-${index}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Tipe biaya</Label>
                <Select value={charge.charge_type} onValueChange={(value) => {
                    if (value === "PERCENT" || value === "FIXED") update(index, { charge_type: value, value: "" });
                }}>
                    <SelectTrigger id={`amend-charge-type-${index}`} aria-label={`Tipe biaya ${index + 1}`} className="h-9 w-full bg-card text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="PERCENT">Persentase</SelectItem><SelectItem value="FIXED">Nominal</SelectItem></SelectContent>
                </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`amend-charge-value-${index}`} className="text-[10px] font-extrabold uppercase text-muted-foreground">{charge.charge_type === "PERCENT" ? "Persentase (%)" : "Nominal"}</Label>
                <Input id={`amend-charge-value-${index}`} inputMode="decimal" aria-label={`Nilai biaya ${index + 1}`} value={charge.value} onChange={(event) => update(index, { value: event.target.value })}
                    className={`h-9 bg-card text-right text-xs tabular-nums ${currencyChanged && charge.charge_type === "FIXED" ? "border-warning" : ""}`} />
            </div>
            <div className="col-span-2 flex justify-end sm:col-span-1">
                <Button type="button" variant="destructive" size="icon" className="size-8 rounded-md shadow-none" aria-label={`Hapus biaya ${index + 1}`} onClick={() => onChange(charges.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>
            </div>
        </CardContent></Card>)}
    </section>;
}
