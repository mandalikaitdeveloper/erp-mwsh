import { useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UNIT_CONVERSION_MAX_LEVELS } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import type { UnitConversionFormValues } from "../unit-conversion-form.schema";

export type UnitOption = { id: number; name: string };
type UnitSelectProps = { value: number; onChange: (value: number) => void; units: UnitOption[]; disabled: boolean; label: string; id?: string; "aria-invalid"?: boolean | "true" | "false"; "aria-describedby"?: string };
export function UnitSelect({ value, onChange, units, disabled, label, id, "aria-invalid": invalid, "aria-describedby": describedBy }: UnitSelectProps) {
    return <Select value={value > 0 ? String(value) : ""} onValueChange={(v) => { if (v !== "") onChange(Number(v)); }} disabled={disabled}>
        <SelectTrigger id={id} aria-invalid={invalid} aria-describedby={describedBy} aria-label={label} className="w-full"><SelectValue placeholder="Pilih satuan" /></SelectTrigger>
        <SelectContent>{units.map((unit) => <SelectItem key={unit.id} value={String(unit.id)}>{unit.name}</SelectItem>)}</SelectContent>
    </Select>;
}
export function clearInvalidParents(form: UseFormReturn<UnitConversionFormValues>, base: number) {
    const rows = form.getValues("levels");
    const allowed = new Set([base]);
    rows.forEach((row, index) => {
        if (row.parent_unit_id && !allowed.has(row.parent_unit_id)) {
            form.setValue(`levels.${index}.parent_unit_id`, 0, { shouldDirty: true });
        }
        if (row.child_unit_id === base) {
            form.setValue(`levels.${index}.child_unit_id`, 0, { shouldDirty: true });
        } else if (row.child_unit_id) {
            allowed.add(row.child_unit_id);
        }
    });
}
type UnitConversionLevelRowsProps = { form: UseFormReturn<UnitConversionFormValues>; units: UnitOption[]; readOnly: boolean };
export function UnitConversionLevelRows({ form, units, readOnly }: UnitConversionLevelRowsProps) {
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "levels" });
    const levels = useWatch({ control: form.control, name: "levels" }) ?? [];
    const base = useWatch({ control: form.control, name: "base_unit_id" });
    return <section className="space-y-3"><h3 className="font-semibold">Tingkat</h3>
        {(form.formState.errors.levels?.message ?? form.formState.errors.levels?.root?.message) && <p role="alert" className="text-sm text-destructive">{form.formState.errors.levels?.message ?? form.formState.errors.levels?.root?.message}</p>}
        {fields.map((row, index) => {
            const current = levels[index];
            const parentIds = [base, ...levels.slice(0, index).map((level) => level.child_unit_id)];
            const used = new Set([base, ...levels.map((level) => level.child_unit_id)]);
            const parents = units.filter((unit) => parentIds.includes(unit.id));
            const children = units.filter((unit) => !used.has(unit.id) || unit.id === current?.child_unit_id);
            const hasChildren = current?.child_unit_id > 0 && levels.some((level) => level.parent_unit_id === current.child_unit_id);
            return <div key={row.id} className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">Tingkat {index + 1}</p>
                <div className="grid grid-cols-2 gap-2">
                    {/* Dynamic level fields need row-specific controls and error paths. */}
                    {(["parent_quantity", "parent_unit_id", "child_quantity", "child_unit_id"] as const).map((key) => key === "parent_quantity" || key === "child_quantity" ? <FormField key={key} control={form.control} name={`levels.${index}.${key}`} render={({ field }) => <FormItem>
                        <FormLabel>{key === "parent_quantity" ? "Angka induk" : "Angka anak"}</FormLabel><FormControl><Input type="number" step="any" disabled={readOnly} defaultValue={field.value} name={field.name} ref={field.ref} onBlur={field.onBlur} onChange={(e) => field.onChange(e.target.value === "" ? NaN : Number(e.target.value))} /></FormControl><FormMessage />
                    </FormItem>} /> : <FormField key={key} control={form.control} name={`levels.${index}.${key}`} render={({ field }) => <FormItem>
                        <FormLabel>{key === "parent_unit_id" ? "Satuan induk" : "Satuan anak"}</FormLabel><FormControl><UnitSelect
                            label={`${key === "parent_unit_id" ? "Satuan induk" : "Satuan anak"} ${index + 1}`}
                            value={field.value}
                            onChange={(value) => {
                                field.onChange(value);
                                if (key === "child_unit_id") clearInvalidParents(form, base);
                            }}
                            units={key === "parent_unit_id" ? parents : children}
                            disabled={readOnly}
                        /></FormControl><FormMessage />
                    </FormItem>} />)}
                </div>
                {!readOnly && <><Button type="button" variant="outline" disabled={hasChildren} onClick={() => remove(index)}>Hapus tingkat {index + 1}</Button>{hasChildren && <p className="text-sm text-muted-foreground">Hapus tingkat anak terlebih dahulu.</p>}</>}
            </div>;
        })}
        {!readOnly && <Button type="button" variant="outline" disabled={fields.length >= UNIT_CONVERSION_MAX_LEVELS} onClick={() => append({ parent_unit_id: base || 0, parent_quantity: 1, child_unit_id: 0, child_quantity: 1 })}>Tambah tingkat</Button>}
    </section>;
}
