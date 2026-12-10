import { useState } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { qcIncomingCreatePermissions } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useTrackingShipments, type TrackingShipmentAttemptSlot } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { TrackingArrivalSheet } from "./tracking-arrival-sheet";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentCard } from "./tracking-shipment-card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

const TAKE = 10;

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
                    <div className="flex flex-col gap-3">
                        {query.data.items.map((entry) => (
                            <TrackingShipmentCard
                                key={entry.slug}
                                shipment={entry}
                                canWrite={canWrite}
                                canArrive={canArrive}
                                canOpenIncoming={canOpenIncoming}
                                onArrive={setArriving}
                                onOpenShipment={onOpenShipment}
                            />
                        ))}
                    </div>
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
