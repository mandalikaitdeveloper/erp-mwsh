import type { UseFormReturn } from "react-hook-form";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { dateInputValue, shipmentEtaView, shipmentShipDay, shipmentTransitDaysAvailable, type ShipmentFormValues } from "../tracking-form.schema";
import { TRACKING_LEGACY_ETA_LABEL as LEGACY_ETA_LABEL, TRACKING_TRANSPORT_OPTIONS } from "../tracking.labels";
import { formatTrackingDay } from "../tracking-format";
import { TrackingShipmentDateField } from "./tracking-shipment-date-field";

const REFERENCE_HINT = "Isi nomor BL bila ada. Nomor ini bisa dicari di PO Tracking dan PO Delivery.";

type ShipmentFieldsProps = {
    form: UseFormReturn<ShipmentFormValues>;
    watched: ShipmentFormValues;
    shipment: ResponsePurchaseTrackingShipmentDTO | null;
    poDate: ResponsePurchaseTrackingDetailDTO["po_date"];
    received: boolean;
    locked: boolean;
};

export function TrackingShipmentFields({ form, watched, shipment, poDate, received, locked }: ShipmentFieldsProps) {
    const shipDay = shipmentShipDay(shipment);
    const etaView = shipmentEtaView(watched, shipment);
    return (
        <>
            <h2 className="mb-3 text-base font-semibold">Pengiriman</h2>
            <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 [&>div]:min-w-0">
                <SelectForm control={form.control} name="transport_choice" label="Metode" required disabled={locked} options={TRACKING_TRANSPORT_OPTIONS.map((option) => ({ ...option }))} error={form.formState.errors.transport_choice} />
                {watched.transport_choice === "OTHER" && <InputForm control={form.control} name="other_transport_method" label="Metode lainnya" required disabled={locked} maxLength={30} error={form.formState.errors.other_transport_method} />}
                <InputForm control={form.control} name="reference" label="No. Referensi / BL" description={REFERENCE_HINT} maxLength={100} error={form.formState.errors.reference} />
                {/* BR39: a date picker until `Terima Fisik`. Old data without a ship date stays text. */}
                <TrackingShipmentDateField
                    control={form.control}
                    editable={!received && (shipment === null || shipDay !== "")}
                    textDay={shipDay}
                    minDay={dateInputValue(poDate)}
                    disabled={locked}
                    error={form.formState.errors.shipped_on}
                />
                {shipmentTransitDaysAvailable(shipment) ? (
                    <InputForm
                        control={form.control}
                        name="transit_days"
                        label="Lama Pengiriman (hari)"
                        inputMode="numeric"
                        maxLength={3}
                        disabled={received}
                        aria-invalid={form.formState.errors.transit_days ? true : undefined}
                        error={form.formState.errors.transit_days}
                    />
                ) : (
                    <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-muted-foreground">Lama Pengiriman (hari)</span>
                        <p className="text-sm text-muted-foreground">Pengiriman lama tanpa tanggal kirim: lama pengiriman tidak dapat diisi.</p>
                    </div>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-background px-3 py-2 sm:col-span-2">
                    <span className="block text-xs font-medium text-muted-foreground">ETA</span>
                    <p data-testid="shipment-eta" className="flex flex-wrap items-center text-sm font-semibold tabular-nums">
                        {etaView.date === "" ? "—" : formatTrackingDay(etaView.date)}
                        {etaView.legacy && <>{" "}<span className="ml-1 text-muted-foreground">{LEGACY_ETA_LABEL}</span></>}
                    </p>
                    <p className="text-xs text-muted-foreground">ETA dihitung dari tanggal kirim dan lama pengiriman. Jika belum tiba setelah ETA, pengiriman terlambat.</p>
                </div>
            </div>
        </>
    );
}

export function TrackingShipmentNote({ form, required }: Pick<ShipmentFieldsProps, "form"> & { required: boolean }) {
    return (
        <div className="flex flex-col gap-1">
            <TextareaForm
                control={form.control}
                name="note"
                label="Catatan"
                required={required}
                maxLength={500}
                placeholder="Tulis catatan pengiriman"
                error={form.formState.errors.note}
            />
            <p className="text-xs text-muted-foreground">Wajib jika Tanggal Kirim atau Lama Pengiriman diubah. Catatan menjadi alasan revisi ETA.</p>
        </div>
    );
}
