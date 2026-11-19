import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type TrackingRefreshNoticeProps = {
    /** Retries the failed read. It never resets a form or a draft. */
    onRetry: () => void;
    disabled?: boolean;
};

/** A temporary failure of the latest read while the view still shows earlier data or an open draft. */
export function TrackingRefreshNotice({ onRetry, disabled }: TrackingRefreshNoticeProps) {
    return (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
            <span>Data terbaru gagal dimuat. Data yang tampil bisa sudah berubah.</span>
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRetry}><RefreshCw className="size-4" />Coba lagi</Button>
        </div>
    );
}
