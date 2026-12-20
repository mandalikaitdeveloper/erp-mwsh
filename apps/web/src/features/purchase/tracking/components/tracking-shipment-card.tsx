import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { arrivalOfDates, formatTrackingDate, formatTransitDays } from "../tracking-format";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { TRACKING_ARRIVAL_TONE, TRACKING_MISSING_ETA_LABEL, TRACKING_SHIPMENT_STATUS_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingCountResultTable } from "./tracking-count-result-table";

const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";
const STEP_TONE = {
    info: "border-info/25 bg-info/10 text-info",
    success: "border-success/25 bg-success/10 text-success",
} as const;

function statusOf(shipment: ResponsePurchaseTrackingShipmentDTO): string {
    if (shipment.arrived_on !== null) return shipment.qc_incoming ? `${TRACKING_SHIPMENT_STATUS_LABELS.arrived} · ${shipment.qc_incoming.code}` : TRACKING_SHIPMENT_STATUS_LABELS.arrived;
    return shipment.is_shipped ? TRACKING_SHIPMENT_STATUS_LABELS.shipped : TRACKING_SHIPMENT_STATUS_LABELS.notShipped;
}

/** Status of one shipment. The overdue days and the missing ETA come from the server. */
function ShipmentStatus({ shipment }: { shipment: ResponsePurchaseTrackingShipmentDTO }) {
    const statusTone = shipment.arrived_on !== null ? TRACKING_STATUS_PILL_CLASSES.success : shipment.is_shipped ? TRACKING_STATUS_PILL_CLASSES.info : TRACKING_STATUS_PILL_CLASSES.neutral;
    return (
        <div className="flex flex-col items-end gap-1">
            <span className={`${PILL} ${statusTone}`}>{statusOf(shipment)}</span>
            {shipment.overdue_days !== null && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>Terlambat {shipment.overdue_days} hari</span>}
            {shipment.missing_eta && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.neutral}`}>{TRACKING_MISSING_ETA_LABEL}</span>}
        </div>
    );
}

type Step = { label: string; done: boolean; tone: keyof typeof STEP_TONE };

/** The four steps of a shipment: Dibuat, Dikirim, Di QC (the incoming exists), Tiba (`arrived_on` is the ATA of `Terima Fisik`). */
export function shipmentSteps(shipment: ResponsePurchaseTrackingShipmentDTO): Step[] {
    return [
        { label: "Dibuat", done: true, tone: "info" },
        { label: TRACKING_SHIPMENT_STATUS_LABELS.shipped, done: shipment.is_shipped, tone: "info" },
        { label: "Di QC", done: shipment.qc_incoming != null, tone: "info" },
        { label: TRACKING_SHIPMENT_STATUS_LABELS.arrived, done: shipment.arrived_on !== null, tone: "success" },
    ];
}

export type TrackingShipmentCardProps = {
    shipment: ResponsePurchaseTrackingShipmentDTO;
    canWrite: boolean;
    canOpenIncoming: boolean;
    onOpenShipment: (shipmentSlug: string) => void;
};

/** One shipment: its dates (ETA, ATA), items, the status steps, the note, the QC document, and Ubah or Lihat. */
export function TrackingShipmentCard({ shipment, canWrite, canOpenIncoming, onOpenShipment }: TrackingShipmentCardProps) {
    const name = shipment.reference ?? shipment.transport_method;
    // BR34: ATA − ETA of the shipment (a stored legacy ETA counts), from the detail dates.
    const arrival = arrivalOfDates(shipment.eta_date, shipment.arrived_on);
    return (
        <article aria-label={`Pengiriman ${name}`} className="flex flex-col gap-3 rounded-md border border-border p-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col items-start gap-0.5">
                    <span className="text-sm font-bold">{shipment.reference ?? "Tanpa referensi"}</span>
                    <span className="text-xs text-muted-foreground">{shipment.transport_method}</span>
                </div>
                <ShipmentStatus shipment={shipment} />
            </header>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                <div><dt className="text-muted-foreground">Tanggal Kirim</dt><dd className="tabular-nums">{formatTrackingDate(shipment.shipped_on)}</dd></div>
                <div><dt className="text-muted-foreground">Lama Kirim</dt><dd className="tabular-nums">{formatTransitDays(shipment.transit_days)}</dd></div>
                <div><dt className="text-muted-foreground">ETA</dt><dd className="tabular-nums">{formatTrackingDate(shipment.eta_date)}</dd></div>
                <div><dt className="text-muted-foreground">ATA</dt><dd className="tabular-nums">{formatTrackingDate(shipment.arrived_on)}</dd></div>
                <div><dt className="text-muted-foreground">Ketepatan</dt><dd>{arrival === null ? "-" : <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[arrival.status]]}`}>{trackingArrivalLabel(arrival.status, arrival.days)}</span>}</dd></div>
            </dl>
            <ul className="flex flex-col gap-0.5 text-xs">
                {shipment.items.map((entry) => <li key={entry.po_item_slug}>{entry.item ? <span className="mr-1 font-mono text-muted-foreground">{trackingItemSku(entry)}</span> : null}{entry.item ? " " : ""}{trackingItemName(entry)} × {formatQuantity(entry.quantity)}{entry.unit ? ` ${entry.unit}` : ""}{trackingItemEquivalent(entry) !== null ? ` (${trackingItemEquivalent(entry)})` : ""}</li>)}
            </ul>
            {shipment.note && <p className="text-xs text-muted-foreground">Catatan: {shipment.note}</p>}
            <ol aria-label="Tahap pengiriman" className="flex flex-wrap gap-1.5">
                {shipmentSteps(shipment).map((step) => (
                    // The mark is part of the text, as in the ui.md wireframe ("Dibuat ✓ Dikirim ✓ Tiba ○"). The state word is for screen readers.
                    <li
                        key={step.label}
                        aria-label={`${step.label}: ${step.done ? "selesai" : "belum"}`}
                        data-state={step.done ? "done" : "pending"}
                        className={`${PILL} ${step.done ? STEP_TONE[step.tone] : TRACKING_STATUS_PILL_CLASSES.neutral}`}
                    >
                        {`${step.label} ${step.done ? "✓" : "○"}`}
                    </li>
                ))}
            </ol>
            <footer className="flex flex-wrap items-center gap-2">
                {shipment.qc_incoming && canOpenIncoming && (
                    <Button asChild variant="outline" size="sm">
                        <Link to="/qc/incoming/$slug" params={{ slug: shipment.qc_incoming.slug }} aria-label={`Buka dokumen QC ${shipment.qc_incoming.code}`}>{shipment.qc_incoming.code}</Link>
                    </Button>
                )}
                {/* After `Terima Fisik` a writer still edits the transport, the reference, and the note; the sheet locks the rest. */}
                <Button type="button" variant="ghost" size="sm" aria-label={`${canWrite ? "Ubah" : "Lihat"} pengiriman ${name}`} onClick={() => onOpenShipment(shipment.slug)}>{canWrite ? "Ubah" : "Lihat"}</Button>
            </footer>
        </article>
    );
}
