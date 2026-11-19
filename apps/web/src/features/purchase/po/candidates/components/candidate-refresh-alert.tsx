import { Button } from "@/components/ui/button";

type CandidateRefreshAlertProps = { onRetry: () => void };

/** After a conflict the reload of the WO row failed: the buyer cannot confirm against old data, and retries here. */
export function CandidateRefreshAlert({ onRetry }: CandidateRefreshAlertProps) {
    return (
        <div role="alert" className="flex items-center gap-3 text-xs text-destructive">
            Gagal memuat data terbaru. Konfirmasi ditahan sampai data berhasil dimuat.
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>Coba lagi</Button>
        </div>
    );
}
