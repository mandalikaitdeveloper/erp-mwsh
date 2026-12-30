import { useState } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TrackingSectionCard } from "./tracking-section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useTrackingShipments } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentCard } from "./tracking-shipment-card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

const TAKE = 10;

export type TrackingShipmentsSectionProps = {
    poSlug: string;
    canWrite: boolean;
    /** False when the PO has no shipment record (`shipment_data_available`). */
    dataAvailable: boolean;
    onOpenShipment: (shipmentSlug?: string) => void;
    savedRefreshFailed?: boolean;
    savedRefreshRetrying?: boolean;
    onRetrySavedRefresh?: () => void;
};

export function TrackingShipmentsSection({ poSlug, canWrite, dataAvailable, onOpenShipment, savedRefreshFailed = false, savedRefreshRetrying = false, onRetrySavedRefresh }: TrackingShipmentsSectionProps) {
    const [page, setPage] = useState(1);
    const { has } = usePermissions();
    const canOpenIncoming = has(PERMISSIONS.qc.incomingRead);
    const query = useTrackingShipments(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));
    const singleShipment = query.data?.total === 1;
    // A terminal error hides the cached rows and their links; a temporary one keeps them.
    const terminal = query.isError && isTerminalTrackingError(query.error);

    return (
        <TrackingSectionCard
            label="Pengiriman"
            action={!terminal && query.data && <span className="text-xs text-muted-foreground">{query.data.total} pengiriman</span>}
            contentClassName="flex min-w-0 flex-col gap-3 px-0 [&>[role]]:mx-3 [&>p]:mx-3"
        >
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
                    <div className="flex min-w-0 flex-col divide-y">
                        {query.data.items.map((entry) => (
                            <TrackingShipmentCard
                                key={entry.slug}
                                shipment={entry}
                                canWrite={canWrite}
                                singleShipment={singleShipment}
                                canOpenIncoming={canOpenIncoming}
                                onOpenShipment={onOpenShipment}
                            />
                        ))}
                    </div>
                    {totalPages > 1 && (
                        <div className="border-t px-3 py-2 sm:px-5 [&_button]:size-11">
                            <TrackingPager page={page} totalPages={totalPages} onPageChange={setPage} previousLabel="Pengiriman sebelumnya" nextLabel="Pengiriman berikutnya" />
                        </div>
                    )}
                </>
            )}
        </TrackingSectionCard>
    );
}
