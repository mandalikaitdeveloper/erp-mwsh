import { SelectForm } from "@/components/ui/form/select";
import type { Control, FieldValues, Path } from "react-hook-form";
import type { ChargeCategoryOption } from "@/features/master/charge-category/use.charge-category-picker";

export function PoChargeCategorySelect<T extends FieldValues>({ name, control, options, isLoading, loadFailed = false, error, onValueChange, label = "Jenis biaya", disabled = false }: {
    name: Path<T>; control: Control<T>; options: ChargeCategoryOption[]; isLoading: boolean; loadFailed?: boolean; error?: { message?: string }; onValueChange?: (slug: string) => void; label?: string; disabled?: boolean;
}) {
    return <div className="flex min-w-0 flex-col gap-1">
        <SelectForm name={name} control={control} label={label} placeholder="Pilih jenis" options={options} isLoading={isLoading} canSearching disabled={disabled} error={error} onValueChange={onValueChange} />
        {loadFailed && <p role="alert" className="text-[11px] text-destructive">Daftar jenis biaya gagal dimuat. Pastikan akun punya izin baca Jenis Biaya PO.</p>}
    </div>;
}
