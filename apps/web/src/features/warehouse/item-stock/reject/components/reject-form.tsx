import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { format } from "date-fns";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { rejectDateBounds } from "@erp/shared/warehouse/item-stock/reject/reject-date";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { RejectFormValues } from "../reject-form.schema";
import { RejectFileField } from "./reject-file-field";

interface Props {
    form: UseFormReturn<RejectFormValues>;
    row: ResponseItemStockItemDTO;
    locations: { value: string; label: string }[];
    disabled: boolean;
    today: string;
    onFileChange: (file: File | null) => void;
    onInvalidFile: (invalid: boolean) => void;
}
export function RejectForm({ form, row, locations, disabled, today, onFileChange, onInvalidFile }: Props) {
    const bounds = rejectDateBounds(today);
    const { errors } = useFormState({ control: form.control });
    return <>
        <div className="grid gap-1.5"><span className="text-[10px] font-extrabold uppercase text-muted-foreground">Item</span><p>{row.sku} — {row.name}</p></div>
        <SelectForm name="location_slug" label="Lokasi" required placeholder="Pilih Lokasi" options={locations} canSearching disabled={disabled} error={errors.location_slug} />
        <DatePickerForm name="occurred_on" control={form.control} label="Tanggal Kejadian" required disabled={disabled}
            description="Tanggal pada dokumen. Stok berubah saat Simpan." error={errors.occurred_on}
            isDateDisabled={(date) => { const value = format(date, "yyyy-MM-dd"); return value < bounds.min || value > bounds.max; }} />
        <InputForm name="qty" label="Jumlah Reject" required inputMode="numeric" autoFocus disabled={disabled} />
        <InputForm name="reason" label="Alasan" required maxLength={500} disabled={disabled} />
        <TextareaForm name="notes" label="Catatan" maxLength={2000} disabled={disabled} error={errors.notes} />
        <Controller name="file" control={form.control} render={({ field }) => <RejectFileField value={field.value} onInvalidChange={onInvalidFile} onChange={(file) => { field.onChange(file); onFileChange(file); }} disabled={disabled} />} />
    </>;
}
