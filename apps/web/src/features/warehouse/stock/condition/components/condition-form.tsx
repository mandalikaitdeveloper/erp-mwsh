import { formatQuantity } from "@/lib/utils";
import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { conditionMoveOf, conditionSourceQty } from "../condition-moves";
import { isItemStockDateDisabled } from "@/features/warehouse/stock/item-stock-date";
import type { ConditionFormValues } from "../condition-form.schema";
import { ConditionFileField } from "./condition-file-field";

interface Props {
    form: UseFormReturn<ConditionFormValues>;
    row: ResponseItemStockItemDTO;
    /** The moves that the user's keys allow. */
    moves: { value: string; label: string }[];
    locations: { value: string; label: string }[];
    disabled: boolean;
    locationsLoading: boolean;
    locationsEmpty: boolean;
    today: string;
    onFileChange: (file: File | null) => void;
}
/** Field order (ui.md, S7e): Item, Perpindahan, Lokasi, Tanggal Kejadian, Jumlah, Alasan, Catatan, Lampiran. */
export function ConditionForm({ form, row, moves, locations, disabled, locationsLoading, locationsEmpty, today, onFileChange }: Props) {
    const location = form.watch("location_slug");
    const from = conditionMoveOf(form.watch("move")).from;
    const source = conditionSourceQty(row.balances.find((balance) => balance.location_slug === location), from);
    const { errors } = useFormState({ control: form.control });
    return <>
        <div className="grid gap-1.5"><span className="text-[10px] font-extrabold uppercase text-muted-foreground">Item</span><p>{row.sku} — {row.name}</p></div>
        <SelectForm name="move" label="Perpindahan" required options={moves} disabled={disabled || moves.length === 0} error={errors.move} />
        <SelectForm name="location_slug" label="Lokasi" required placeholder="Pilih Lokasi" options={locations} canSearching disabled={disabled} isLoading={locationsLoading} description={locationsEmpty ? "Belum ada gudang untuk stok" : undefined} error={errors.location_slug} />
        <DatePickerForm name="occurred_on" control={form.control} label="Tanggal Kejadian" required disabled={disabled}
            description="Tanggal pada dokumen. Stok berubah saat Simpan." error={errors.occurred_on}
            isDateDisabled={(date) => isItemStockDateDisabled(date, today)} />
        <div className="grid gap-1.5">
        <InputForm name="qty" label="Jumlah" required inputMode="numeric" autoFocus disabled={disabled} />
        {source != null && <p className="text-sm text-muted-foreground tabular-nums">{from === "GOOD" ? "Tersedia" : "Sisa"}: {formatQuantity(source)}</p>}
        </div>
        <InputForm name="reason" label="Alasan" required maxLength={500} disabled={disabled} />
        <TextareaForm name="notes" label="Catatan" maxLength={2000} disabled={disabled} error={errors.notes} />
        <Controller name="file" control={form.control} render={({ field }) => <ConditionFileField value={field.value} onChange={(file) => { field.onChange(file); onFileChange(file); }} disabled={disabled} />} />
    </>;
}
