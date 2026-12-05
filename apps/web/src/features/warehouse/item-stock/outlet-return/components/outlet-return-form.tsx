import { Controller, useFormContext, useFormState } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ConditionFileField } from "../../condition/components/condition-file-field";
import { isConditionDateDisabled } from "../../condition/condition-form.schema";
import type { OutletReturnFormValues } from "../outlet-return-form.schema";

interface Option { value: string; label: string }
interface Props {
    locations: Option[];
    locationsLoading: boolean;
    outlets: Option[];
    outletsLoading: boolean;
    /** The chosen Gudang has no supplied outlet: the select explains why it is empty. */
    outletsEmpty: boolean;
    today: string;
    disabled: boolean;
    onFileChange: (file: File | null) => void;
}

/** The header group (ui.md S7e): Gudang, Outlet, Tanggal Kejadian, Alasan, Catatan, Lampiran. "Outlet" waits for "Gudang". */
export function OutletReturnForm({ locations, locationsLoading, outlets, outletsLoading, outletsEmpty, today, disabled, onFileChange }: Props) {
    const { control, watch, setValue } = useFormContext<OutletReturnFormValues>();
    const { errors } = useFormState({ control });
    const location = watch("location_slug");
    const outletHint = !location ? "Pilih gudang lebih dulu." : outletsEmpty ? "Gudang ini belum memasok outlet." : undefined;
    return (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectForm name="location_slug" control={control} label="Gudang" required placeholder="Pilih Gudang" options={locations} canSearching disabled={disabled} isLoading={locationsLoading} error={errors.location_slug}
                onValueChange={() => setValue("outlet_slug", "", { shouldDirty: true })} />
            <SelectForm name="outlet_slug" control={control} label="Outlet" required placeholder="Pilih Outlet" options={outlets} canSearching disabled={disabled || !location} isLoading={outletsLoading} description={outletHint} error={errors.outlet_slug} />
            <DatePickerForm name="occurred_on" control={control} label="Tanggal Kejadian" required disabled={disabled}
                description="Tanggal pada dokumen. Stok berubah saat Simpan." error={errors.occurred_on}
                isDateDisabled={(date) => isConditionDateDisabled(date, today)} />
            <InputForm name="reason" control={control} label="Alasan" required maxLength={500} disabled={disabled} error={errors.reason} />
            <TextareaForm name="notes" control={control} label="Catatan" maxLength={2000} disabled={disabled} error={errors.notes} />
            <Controller name="file" control={control} render={({ field }) => <ConditionFileField value={field.value} onChange={(file) => { field.onChange(file); onFileChange(file); }} disabled={disabled} />} />
        </div>
    );
}
