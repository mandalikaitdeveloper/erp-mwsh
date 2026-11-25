import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";

export const TrackingShipmentLoading = () => (
    <div role="status" aria-label="Memuat pengiriman" className="flex flex-col gap-3">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
    </div>
);

type TrackingShipmentLoadErrorProps = { message: string; onRetry?: () => void; retrying?: boolean };

export function TrackingShipmentLoadError({ message, onRetry, retrying }: TrackingShipmentLoadErrorProps) {
    return (
        <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col items-start gap-2">
                <p className="text-sm font-bold">{message}</p>
                {onRetry && <Button variant="outline" size="sm" disabled={retrying} onClick={onRetry}><RefreshCw className="size-4" />Coba lagi</Button>}
            </div>
        </div>
    );
}

const LOAD_REJECTED_MESSAGE = "Penyimpanan pengiriman ditolak. Alasannya tidak dapat ditampilkan karena data pengiriman belum dapat dimuat.";

/** A load error that stands in for the form, with the confirmed rejection of the save the form sent before it. */
export function TrackingShipmentLoadErrorWithRejection({ onClose, ...error }: TrackingShipmentLoadErrorProps & { onClose: () => void }) {
    return (
        <div className="flex flex-col gap-3">
            <TrackingShipmentLoadError {...error} />
            <MutationOutcomeNotice title={LOAD_REJECTED_MESSAGE} actionLabel="Tutup" onAction={onClose} />
        </div>
    );
}
