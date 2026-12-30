import { Eye, Pencil } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { trackingDocumentAddress } from "../tracking-document-address";
import { arrivalOfDates, formatTrackingDate, formatTransitDays } from "../tracking-format";
import { TRACKING_ARRIVAL_TONE, TRACKING_MISSING_ETA_LABEL, TRACKING_SHIPMENT_STATUS_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TrackingCountResultTable } from "./tracking-count-result-table";

const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 max-w-full text-[11px] font-medium";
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
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:order-last max-sm:w-full">
            <span className={`${PILL} ${statusTone}`}>{statusOf(shipment)}</span>
            {shipment.overdue_days !== null && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>Terlambat {shipment.overdue_days} hari</span>}
            {shipment.missing_eta && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.neutral}`}>{TRACKING_MISSING_ETA_LABEL}</span>}
            {shipment.missing_packing_list === true && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>PL Belum Ada</span>}
        </div>
    );
}

type StoredDocument = NonNullable<ResponsePurchaseTrackingShipmentDTO["documents"]>[number];

/** One stored file with `Lihat` (opens the stored file in a new tab) and `Unduh` (downloads it). Read only (PU4 BR12). */
function DocumentFile({ document }: { document: StoredDocument }) {
    const address = trackingDocumentAddress(document.url);
    return (
        <li className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 font-semibold">{document.file_name}</span>
            {address !== null && (
                <>
                    <Button asChild variant="ghost" size="sm">
                        <a href={address} target="_blank" rel="noopener noreferrer" aria-label={`Lihat ${document.file_name}`}>Lihat</a>
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                        <a href={address} download={document.file_name} rel="noopener noreferrer" aria-label={`Unduh ${document.file_name}`}>Unduh</a>
                    </Button>
                </>
            )}
        </li>
    );
}

/** The Packing List files, then the legacy Surat Jalan files under their own label (ui.md → PO Delivery detail). */
function ShipmentDocuments({ documents }: { documents: readonly StoredDocument[] }) {
    const groups = [
        { label: "Packing List", files: documents.filter((entry) => entry.document_type === "PACKING_LIST") },
        { label: "Surat Jalan (data lama)", files: documents.filter((entry) => entry.document_type === "DELIVERY_NOTE") },
    ].filter((group) => group.files.length > 0);
    if (groups.length === 0) return null;
    return (
        <div className="flex flex-col gap-1.5 text-xs">
            {groups.map((group) => (
                <div key={group.label} className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">{group.label}</span>
                    <ul aria-label={group.label} className="flex flex-col gap-0.5">{group.files.map((file) => <DocumentFile key={file.slug} document={file} />)}</ul>
                </div>
            ))}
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
    singleShipment?: boolean;
    canOpenIncoming: boolean;
    onOpenShipment: (shipmentSlug: string) => void;
};

/** One shipment: its dates (ETA, ATA), items, the status steps, the note, the QC document, and Ubah or Lihat. */
export function TrackingShipmentCard({ shipment, canWrite, singleShipment, canOpenIncoming, onOpenShipment }: TrackingShipmentCardProps) {
    const primaryEdit = canWrite && singleShipment;
    const name = shipment.reference ?? shipment.transport_method;
    // BR34: ATA − ETA of the shipment (a stored legacy ETA counts), from the detail dates.
    const arrival = arrivalOfDates(shipment.eta_date, shipment.arrived_on);
    return (
        <article aria-label={`Pengiriman ${name}`} className="flex min-w-0 flex-col gap-3 px-3 py-4 [overflow-wrap:anywhere] sm:px-5 max-lg:[&_button]:min-h-11 max-lg:[&_a]:min-h-11 [&_td]:px-2 [&_td]:py-2 [&_th]:px-2">
            <header className="flex flex-wrap items-center gap-2 sm:gap-4">
                <div className="flex min-w-0 flex-col items-start gap-0.5 max-sm:flex-1">
                    {shipment.reference !== null && <span className="text-xs font-medium text-muted-foreground">No. Referensi / BL</span>}
                    <span className="text-sm font-bold">{shipment.reference ?? "Tanpa referensi"}</span>
                    <span className="text-xs text-muted-foreground">{shipment.transport_method}</span>
                </div>
                <ShipmentStatus shipment={shipment} />
                <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 max-sm:contents [&_a]:h-auto [&_a]:min-h-8 [&_a]:whitespace-normal">
                    {shipment.qc_incoming && canOpenIncoming && (
                        <Button asChild variant="outline" size="sm" className="max-sm:order-last max-sm:max-w-full">
                            <Link to="/qc/incoming/$slug" params={{ slug: shipment.qc_incoming.slug }} aria-label={`Buka dokumen QC ${shipment.qc_incoming.code}`}>{shipment.qc_incoming.code}</Link>
                        </Button>
                    )}
                    {/* After `Terima Fisik` a writer still edits the transport, the reference, and the note; the sheet locks the rest. */}
                    <Button
                        type="button"
                        variant={primaryEdit ? "default" : "outline"}
                        className={cn(
                            "focus-visible:ring-2 focus-visible:ring-primary max-sm:gap-1.5 max-sm:px-3 max-sm:text-xs",
                            !primaryEdit && "border-primary/50 text-primary hover:text-primary",
                            canWrite && !primaryEdit && "bg-primary/10 hover:bg-primary/20",
                        )}
                        aria-label={`${canWrite ? "Ubah" : "Lihat"} pengiriman ${name}`}
                        onClick={() => onOpenShipment(shipment.slug)}
                    >
                        {canWrite ? <Pencil aria-hidden="true" /> : <Eye aria-hidden="true" />}
                        <span>{canWrite ? "Ubah" : "Lihat"}<span className="hidden sm:inline"> Pengiriman</span></span>
                    </Button>
                </div>
            </header>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5 [&_dd]:mt-0.5 [&_dd]:font-semibold">
                <div><dt className="text-muted-foreground">Tanggal Kirim</dt><dd className="tabular-nums">{formatTrackingDate(shipment.shipped_on)}</dd></div>
                <div><dt className="text-muted-foreground">Lama Kirim</dt><dd className="tabular-nums">{formatTransitDays(shipment.transit_days)}</dd></div>
                <div><dt className="text-muted-foreground">ETA</dt><dd className="tabular-nums">{formatTrackingDate(shipment.eta_date)}</dd></div>
                <div><dt className="text-muted-foreground">ATA</dt><dd className="tabular-nums">{formatTrackingDate(shipment.arrived_on)}</dd></div>
                <div><dt className="text-muted-foreground">Ketepatan</dt><dd>{arrival === null ? "-" : <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[arrival.status]]}`}>{trackingArrivalLabel(arrival.status, arrival.days)}</span>}</dd></div>
            </dl>
            <ol aria-label="Tahap pengiriman" className="grid grid-cols-2 gap-1.5 min-[400px]:flex min-[400px]:flex-wrap">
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
            <TrackingCountResultTable items={shipment.items} />
            {shipment.documents !== undefined && <ShipmentDocuments documents={shipment.documents} />}
            {shipment.note && <p className="text-xs text-muted-foreground">Catatan: {shipment.note}</p>}
        </article>
    );
}
