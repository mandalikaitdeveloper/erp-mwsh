import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleAlert, RefreshCw } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { qcIncomingCreatePermissions } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQuantity } from "@/lib/utils";
import { useTrackingShipments, type TrackingShipmentAttemptSlot } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { TRACKING_MISSING_ETA_LABEL, TRACKING_SHIPMENT_STATUS_LABELS, TRACKING_STATUS_PILL_CLASSES } from "../tracking.labels";
import { TrackingArrivalSheet } from "./tracking-arrival-sheet";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

const TAKE = 10;
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

function statusOf(shipment: ResponsePurchaseTrackingShipmentDTO): string {
    if (shipment.arrived_on !== null) return shipment.qc_incoming ? `${TRACKING_SHIPMENT_STATUS_LABELS.arrived} · ${shipment.qc_incoming.code}` : TRACKING_SHIPMENT_STATUS_LABELS.arrived;
    return shipment.is_shipped ? TRACKING_SHIPMENT_STATUS_LABELS.shipped : TRACKING_SHIPMENT_STATUS_LABELS.notShipped;
}

type ShipmentStatusProps = { shipment: ResponsePurchaseTrackingShipmentDTO };

/** Status of one shipment. The overdue days and the missing ETA come from the server. */
function ShipmentStatus({ shipment }: ShipmentStatusProps) {
    const statusTone = shipment.arrived_on !== null ? TRACKING_STATUS_PILL_CLASSES.success : shipment.is_shipped ? TRACKING_STATUS_PILL_CLASSES.info : TRACKING_STATUS_PILL_CLASSES.neutral;
    return (
        <div className="flex flex-col items-start gap-1">
            <span className={`${PILL} ${statusTone}`}>{statusOf(shipment)}</span>
            {shipment.overdue_days !== null && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.warning}`}>Terlambat {shipment.overdue_days} hari</span>}
            {shipment.missing_eta && <span className={`${PILL} ${TRACKING_STATUS_PILL_CLASSES.neutral}`}>{TRACKING_MISSING_ETA_LABEL}</span>}
        </div>
    );
}

export type TrackingShipmentsSectionProps = {
    poSlug: string;
    canWrite: boolean;
    /** The PO category: "Tandai Tiba" needs its receive key. */
    category: PurchaseOrderCategoryDTO;
    /** False when the PO has no shipment record (`shipment_data_available`). */
    dataAvailable: boolean;
    onOpenShipment: (shipmentSlug?: string) => void;
    savedRefreshFailed?: boolean;
    savedRefreshRetrying?: boolean;
    onRetrySavedRefresh?: () => void;
    /** The attempt slot of the PO, shared with the shipment sheets (FS12). A section that stands alone keeps none. */
    slot?: TrackingShipmentAttemptSlot;
    /** A confirmed arrival whose refresh failed: reported for the shipment, the page keeps the saved-but-stale notice. */
    onArrivalRefreshResult?: (shipmentSlug: string, fresh: boolean) => void;
};

export function TrackingShipmentsSection({ poSlug, canWrite, category, dataAvailable, onOpenShipment, savedRefreshFailed = false, savedRefreshRetrying = false, onRetrySavedRefresh, slot, onArrivalRefreshResult }: TrackingShipmentsSectionProps) {
    const [page, setPage] = useState(1);
    const [arriving, setArriving] = useState<ResponsePurchaseTrackingShipmentDTO | null>(null);
    const { hasAll, has } = usePermissions();
    const canOpenIncoming = has(PERMISSIONS.qc.incomingRead);
    // Tandai Tiba creates a QC incoming: it needs the tracking write grant (`canWrite`), the category receive key and the QC create key.
    // Its dialog reads the QC warehouse lookup, which needs no Warehouse key (receipt-flow BR17).
    const canArrive = canWrite && hasAll(qcIncomingCreatePermissions(category));
    const query = useTrackingShipments(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));
    // A terminal error hides the cached rows and their links; a temporary one keeps them.
    const terminal = query.isError && isTerminalTrackingError(query.error);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingShipmentDTO>[]>(
        () => [
            { id: "method", header: "Metode", cell: ({ row }) => <span className="text-sm font-medium">{row.original.transport_method}</span> },
            { id: "reference", header: "Referensi", cell: ({ row }) => <span className="text-sm">{row.original.reference ?? "—"}</span> },
            {
                id: "items",
                header: "Item",
                cell: ({ row }) => (
                    <div className="text-xs">
                        {row.original.items.map((entry) => <div key={entry.po_item_slug}>{entry.rm_name} × {formatQuantity(entry.quantity)}{entry.unit ? ` ${entry.unit}` : ""}</div>)}
                    </div>
                ),
            },
            { id: "shipped_on", header: "Tanggal Kirim", cell: ({ row }) => <span className="tabular-nums">{formatTrackingDate(row.original.shipped_on)}</span> },
            { id: "eta_date", header: "ETA", cell: ({ row }) => <span className="tabular-nums">{formatTrackingDate(row.original.eta_date)}</span> },
            { id: "arrived_on", header: "Tanggal Tiba", cell: ({ row }) => <span className="tabular-nums">{formatTrackingDate(row.original.arrived_on)}</span> },
            { id: "status", header: "Status", cell: ({ row }) => <ShipmentStatus shipment={row.original} /> },
            {
                id: "action",
                header: "Aksi",
                cell: ({ row }) => {
                    const entry = row.original;
                    const name = entry.reference ?? entry.transport_method;
                    const arrived = entry.arrived_on !== null;
                    return (
                        <div className="flex flex-wrap items-center gap-2">
                            {!arrived && canArrive && <Button type="button" size="sm" variant="outline" aria-label={`Tandai tiba pengiriman ${name}`} onClick={() => setArriving(entry)}>Tandai Tiba</Button>}
                            {arrived && entry.qc_incoming && canOpenIncoming && (
                                <Button asChild variant="outline" size="sm">
                                    <Link to="/qc/incoming/$slug" params={{ slug: entry.qc_incoming.slug }} aria-label={`Buka dokumen QC ${entry.qc_incoming.code}`}>{entry.qc_incoming.code}</Link>
                                </Button>
                            )}
                            {/* Writers can edit shipment fields after arrival; item quantities stay locked. */}
                            <Button type="button" variant="outline" size="sm" aria-label={`${canWrite ? "Ubah" : "Lihat"} pengiriman ${name}`} onClick={() => onOpenShipment(entry.slug)}>{canWrite ? "Ubah" : "Lihat"}</Button>
                        </div>
                    );
                },
            },
        ],
        [poSlug, canWrite, canArrive, canOpenIncoming, onOpenShipment],
    );

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader><h2 className="text-sm font-bold text-foreground">Pengiriman</h2></CardHeader>
                <CardContent className="flex flex-col gap-3">
            {savedRefreshFailed && onRetrySavedRefresh && <MutationOutcomeNotice description="Pengiriman tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={onRetrySavedRefresh} disabled={savedRefreshRetrying} />}
            {!savedRefreshFailed && query.isError && !terminal && query.data !== undefined && <TrackingRefreshNotice disabled={query.isFetching} onRetry={() => { void query.refetch({ cancelRefetch: false }); }} />}
            {terminal || (query.isError && query.data === undefined) ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">{terminal ? "Pengiriman tidak tersedia: PO tidak ditemukan atau akses dicabut" : "Pengiriman gagal dimuat"}</p>
                        {!terminal && <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                    </div>
                </div>
            ) : query.data === undefined ? (
                <div role="status" aria-label="Memuat pengiriman" className="flex flex-col gap-2">
                    <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
                </div>
            ) : query.data.total === 0 ? (
                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
                    {dataAvailable ? "Belum ada pengiriman. Catat pengiriman pertama dari supplier." : "Data pengiriman tidak tersedia untuk PO ini"}
                </p>
            ) : (
                <>
                    <TrackingDataTable tableId="purchase-tracking-shipments" columns={columns} data={query.data.items} getRowId={(row) => row.slug} />
                    <TrackingPager page={page} totalPages={totalPages} onPageChange={setPage} previousLabel="Pengiriman sebelumnya" nextLabel="Pengiriman berikutnya" />
                </>
            )}
                </CardContent>
            </Card>
            {arriving !== null && (
                <TrackingArrivalSheet
                    open
                    onOpenChange={(open) => { if (!open) setArriving(null); }}
                    poSlug={poSlug}
                    shipment={arriving}
                    slot={slot}
                    onRefreshResult={(fresh) => onArrivalRefreshResult?.(arriving.slug, fresh)}
                />
            )}
        </>
    );
}
