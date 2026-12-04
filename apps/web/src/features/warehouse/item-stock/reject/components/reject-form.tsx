import { formatQuantity } from "@/lib/utils";
import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { isRejectDateDisabled, type RejectFormValues } from "../reject-form.schema";
import { RejectFileField } from "./reject-file-field";

interface Props {
    form: UseFormReturn<RejectFormValues>;
    row: ResponseItemStockItemDTO;
    locations: { value: string; label: string }[];
    disabled: boolean;
    locationsLoading: boolean;
    locationsEmpty: boolean;
    today: string;
    onFileChange: (file: File | null) => void;
}
export function RejectForm({ form, row, locations, disabled, locationsLoading, locationsEmpty, today, onFileChange }: Props) {
    const location = form.watch("location_slug");
    const available = row.balances.find((balance) => balance.location_slug === location)?.good_available_qty;
    const { errors } = useFormState({ control: form.control });
    return <>
        <div className="grid gap-1.5"><span className="text-[10px] font-extrabold uppercase text-muted-foreground">Item</span><p>{row.sku} — {row.name}</p></div>
        <SelectForm name="location_slug" label="Lokasi" required placeholder="Pilih Lokasi" options={locations} canSearching disabled={disabled} isLoading={locationsLoading} description={locationsEmpty ? "Belum ada gudang untuk stok" : undefined} error={errors.location_slug} />
        <DatePickerForm name="occurred_on" control={form.control} label="Tanggal Kejadian" required disabled={disabled}
            description="Tanggal pada dokumen. Stok berubah saat Simpan." error={errors.occurred_on}
            isDateDisabled={(date) => isRejectDateDisabled(date, today)} />
        <div className="grid gap-1.5">
        <InputForm name="qty" label="Jumlah Reject" required inputMode="numeric" autoFocus disabled={disabled} />
        {available != null && <p className="text-sm text-muted-foreground tabular-nums">Tersedia: {formatQuantity(available)}</p>}
        </div>
        <InputForm name="reason" label="Alasan" required maxLength={500} disabled={disabled} />
        <TextareaForm name="notes" label="Catatan" maxLength={2000} disabled={disabled} error={errors.notes} />
        <Controller name="file" control={form.control} render={({ field }) => <RejectFileField value={field.value} onChange={(file) => { field.onChange(file); onFileChange(file); }} disabled={disabled} />} />
    </>;
}
