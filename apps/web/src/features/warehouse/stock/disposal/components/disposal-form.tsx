import { useFormContext, useFormState } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { isItemStockDateDisabled } from "@/features/warehouse/stock/item-stock-date";
import { ItemLinesTable } from "./item-lines-table";
import type { DisposalFormValues } from "../disposal-form.schema";
import { DISPOSAL_TYPE_CONFIG } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";
import { DisposalItemPicker } from "./disposal-item-picker";

interface Option { value: string; label: string }
interface Props {
    locations: Option[];
    locationsLoading: boolean;
    /** An edit keeps the Gudang of the document: the reservation sits there. */
    locationLocked: boolean;
    today: string;
    disabled: boolean;
    type?: ItemStockType;
}

/** The header group and the item table of a disposal (ui.md S7e): Gudang, Tanggal Kejadian, Alasan, Catatan, then the lines. A new Gudang clears the lines, because their Sisa belongs to the old one. */
export function DisposalForm({ locations, locationsLoading, locationLocked, today, disabled, type = "fg" }: Props) {
    const { control, watch, setValue } = useFormContext<DisposalFormValues>();
    const { errors } = useFormState({ control });
    const location = watch("location_slug");
    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectForm name="location_slug" control={control} label="Gudang" required placeholder="Pilih Gudang" options={locations} canSearching disabled={disabled || locationLocked} isLoading={locationsLoading} error={errors.location_slug}
                    onValueChange={() => setValue("lines", [], { shouldDirty: true })} />
                <DatePickerForm name="occurred_on" control={control} label="Tanggal Kejadian" required disabled={disabled}
                    description="Tanggal pada dokumen. Stok dipesan saat Simpan." error={errors.occurred_on}
                    isDateDisabled={(date) => isItemStockDateDisabled(date, today)} />
                <InputForm name="reason" control={control} label="Alasan" required maxLength={500} disabled={disabled} error={errors.reason} />
                <TextareaForm name="notes" control={control} label="Catatan" maxLength={2000} disabled={disabled} error={errors.notes} />
            </div>
            <p className="text-sm text-muted-foreground">Barang diambil dari Gudang Reject. Stok berkurang setelah dokumen disetujui.</p>
            <ItemLinesTable disabled={disabled} quantityMode={DISPOSAL_TYPE_CONFIG[type].quantityMode} renderPicker={(picker) => <DisposalItemPicker type={type} locationSlug={location} taken={picker.taken} disabled={picker.disabled} onPick={picker.onPick} />} />
        </>
    );
}
