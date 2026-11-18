import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
import type { QueryPurchaseTrackingDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { useTrackingShipments } from "../use.tracking";
import { formatTrackingDate } from "../tracking-format";
import { TRACKING_MISSING_ETA_LABEL } from "../tracking.labels";

const TAKE = 10;
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

function statusOf(shipment: ResponsePurchaseTrackingShipmentDTO): string {
    if (shipment.arrived_on !== null) return "Tiba";
    return shipment.is_shipped ? "Dikirim" : "Belum dikirim";
}

function ShipmentStatus({ shipment }: { shipment: ResponsePurchaseTrackingShipmentDTO }) {
    return (
        <div className="flex flex-col items-start gap-1">
            <span className={`${PILL} border-border bg-muted text-muted-foreground`}>{statusOf(shipment)}</span>
            {shipment.overdue_days !== null && <span className={`${PILL} border-warning/25 bg-warning/10 text-warning`}>Terlambat {shipment.overdue_days} hari</span>}
            {shipment.missing_eta && <span className={`${PILL} border-border bg-muted text-muted-foreground`}>{TRACKING_MISSING_ETA_LABEL}</span>}
        </div>
    );
}

export type TrackingShipmentsSectionProps = { poSlug: string; listSearch: QueryPurchaseTrackingDTO; canWrite: boolean; dataAvailable: boolean };

export function TrackingShipmentsSection({ poSlug, listSearch, canWrite, dataAvailable }: TrackingShipmentsSectionProps) {
    const [page, setPage] = useState(1);
    const query = useTrackingShipments(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));

    return (
        <section aria-label="Pengiriman" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-foreground">Pengiriman</h2>
            {query.isError ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">Pengiriman gagal dimuat</p>
                        <Button variant="outline" size="sm" onClick={() => { void query.refetch(); }}><RefreshCw className="size-4" />Coba lagi</Button>
                    </div>
                </div>
            ) : query.isPending ? (
                <div role="status" aria-label="Memuat pengiriman" className="flex flex-col gap-2">
                    <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
                </div>
            ) : query.data.total === 0 ? (
                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
                    {dataAvailable ? "Belum ada pengiriman" : "Data pengiriman tidak tersedia untuk PO ini"}
                </p>
            ) : (
                <>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Metode</TableHead>
                                <TableHead>Referensi</TableHead>
                                <TableHead>Item</TableHead>
                                <TableHead>Tanggal Kirim</TableHead>
                                <TableHead>ETA</TableHead>
                                <TableHead>Tanggal Tiba</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead><span className="sr-only">Aksi</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {query.data.items.map((shipment) => (
                                <TableRow key={shipment.slug}>
                                    <TableCell className="text-sm font-medium">{shipment.transport_method}</TableCell>
                                    <TableCell className="text-sm">{shipment.reference ?? "—"}</TableCell>
                                    <TableCell className="text-xs">
                                        {shipment.items.map((entry) => <div key={entry.po_item_slug}>{entry.rm_name} × {formatNumber(entry.quantity)}{entry.unit ? ` ${entry.unit}` : ""}</div>)}
                                    </TableCell>
                                    <TableCell className="tabular-nums">{formatTrackingDate(shipment.shipped_on)}</TableCell>
                                    <TableCell className="tabular-nums">{formatTrackingDate(shipment.eta_date)}</TableCell>
                                    <TableCell className="tabular-nums">{formatTrackingDate(shipment.arrived_on)}</TableCell>
                                    <TableCell><ShipmentStatus shipment={shipment} /></TableCell>
                                    <TableCell>
                                        <Button asChild variant="outline" size="sm">
                                            <Link to="/purchase/tracking/$poSlug/shipments/$shipmentSlug" params={{ poSlug, shipmentSlug: shipment.slug }} search={listSearch} aria-label={`${canWrite ? "Ubah" : "Lihat"} pengiriman ${shipment.reference ?? shipment.transport_method}`}>
                                                {canWrite ? "Ubah" : "Lihat"}
                                            </Link>
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-muted-foreground tabular-nums">Halaman {page} dari {totalPages}</span>
                        <div className="flex items-center gap-1.5">
                            <Button variant="outline" size="sm" aria-label="Pengiriman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
                            <Button variant="outline" size="sm" aria-label="Pengiriman berikutnya" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
