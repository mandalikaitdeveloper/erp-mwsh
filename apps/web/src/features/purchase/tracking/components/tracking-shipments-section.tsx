import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleAlert, RefreshCw } from "lucide-react";
import type { QueryPurchaseTrackingDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQuantity } from "@/lib/utils";
import { useTrackingShipments } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { TRACKING_MISSING_ETA_LABEL } from "../tracking.labels";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";

const TAKE = 10;
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

function statusOf(shipment: ResponsePurchaseTrackingShipmentDTO): string {
    if (shipment.arrived_on !== null) return "Tiba";
    return shipment.is_shipped ? "Dikirim" : "Belum dikirim";
}

type ShipmentStatusProps = { shipment: ResponsePurchaseTrackingShipmentDTO };

/** Status of one shipment. The overdue days and the missing ETA come from the server. */
function ShipmentStatus({ shipment }: ShipmentStatusProps) {
    return (
        <div className="flex flex-col items-start gap-1">
            <span className={`${PILL} border-border bg-muted text-muted-foreground`}>{statusOf(shipment)}</span>
            {shipment.overdue_days !== null && <span className={`${PILL} border-warning/25 bg-warning/10 text-warning`}>Terlambat {shipment.overdue_days} hari</span>}
            {shipment.missing_eta && <span className={`${PILL} border-border bg-muted text-muted-foreground`}>{TRACKING_MISSING_ETA_LABEL}</span>}
        </div>
    );
}

export type TrackingShipmentsSectionProps = {
    poSlug: string;
    listSearch: QueryPurchaseTrackingDTO;
    canWrite: boolean;
    /** False when the PO has no shipment record (`shipment_data_available`). */
    dataAvailable: boolean;
};

export function TrackingShipmentsSection({ poSlug, listSearch, canWrite, dataAvailable }: TrackingShipmentsSectionProps) {
    const [page, setPage] = useState(1);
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
                cell: ({ row }) => (
                    <Button asChild variant="outline" size="sm">
                        <Link to="/purchase/tracking/$poSlug/shipments/$shipmentSlug" params={{ poSlug, shipmentSlug: row.original.slug }} search={listSearch} aria-label={`${canWrite ? "Ubah" : "Lihat"} pengiriman ${row.original.reference ?? row.original.transport_method}`}>
                            {canWrite ? "Ubah" : "Lihat"}
                        </Link>
                    </Button>
                ),
            },
        ],
        [poSlug, listSearch, canWrite],
    );

    return (
        <section aria-label="Pengiriman" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-foreground">Pengiriman</h2>
            {query.isError && !terminal && query.data !== undefined && <TrackingRefreshNotice disabled={query.isFetching} onRetry={() => { void query.refetch({ cancelRefetch: false }); }} />}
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
                    {dataAvailable ? "Belum ada pengiriman" : "Data pengiriman tidak tersedia untuk PO ini"}
                </p>
            ) : (
                <>
                    <TrackingDataTable tableId="purchase-tracking-shipments" columns={columns} data={query.data.items} getRowId={(row) => row.slug} />
                    <TrackingPager page={page} totalPages={totalPages} onPageChange={setPage} previousLabel="Pengiriman sebelumnya" nextLabel="Pengiriman berikutnya" />
                </>
            )}
        </section>
    );
}
