import { format } from "date-fns";
import type { Control } from "react-hook-form";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
import { formatTrackingDay } from "../tracking-format";
import type { ShipmentFormValues } from "../tracking-form.schema";

type TrackingShipmentDateFieldProps = {
    control: Control<ShipmentFormValues>;
    /** A date picker while the ship date can change; text after `Terima Fisik` and for old data without a ship date. */
    editable: boolean;
    /** The day shown as text when the field is not editable ("YYYY-MM-DD", or "" for none). */
    textDay: string;
    /** The PO date ("YYYY-MM-DD"): no earlier day can be picked. "" sets no lower bound. */
    minDay: string;
    disabled: boolean;
    error?: { message?: string };
};

/** BR39: `Tanggal Kirim`. The server stays the authority for the range (AC60); the calendar only keeps the user inside it. */
export function TrackingShipmentDateField({ control, editable, textDay, minDay, disabled, error }: TrackingShipmentDateFieldProps) {
    if (!editable) {
        return (
            <div className="space-y-1.5">
                <span className="block uppercase text-[10px] font-extrabold text-muted-foreground">Tanggal Kirim</span>
                <p data-testid="shipment-ship-date" className="flex h-9 items-center text-sm tabular-nums">{textDay === "" ? "—" : formatTrackingDay(textDay)}</p>
            </div>
        );
    }
    const today = todayInJakarta();
    const outsideRange = (date: Date) => {
        const day = format(date, "yyyy-MM-dd");
        return day > today || (minDay !== "" && day < minDay);
    };
    return <DatePickerForm control={control} name="shipped_on" label="Tanggal Kirim" required disabled={disabled} error={error} isDateDisabled={outsideRange} />;
}
