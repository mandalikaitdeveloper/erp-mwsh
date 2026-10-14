import { SelectForm } from "@/components/ui/form/select";
import type { Control, FieldValues, Path } from "react-hook-form";
import type { ChargeCategoryOption } from "@/features/master/charge-category/use.charge-category-picker";

export function PoChargeCategorySelect<T extends FieldValues>({ name, control, options, isLoading, error, onValueChange, label = "Jenis biaya" }: {
    name: Path<T>; control: Control<T>; options: ChargeCategoryOption[]; isLoading: boolean; error?: { message?: string }; onValueChange?: (slug: string) => void; label?: string;
}) {
    return <SelectForm name={name} control={control} label={label} placeholder="Pilih jenis" options={options} isLoading={isLoading} canSearching error={error} onValueChange={onValueChange} />;
}
