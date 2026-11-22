import { Button } from "@/components/ui/button";

export const TRACKING_STALE_MESSAGE = "Data sudah berubah. Muat ulang sebelum menyimpan lagi.";
export const TRACKING_RELOAD_FAILED_MESSAGE = "Data terbaru gagal dimuat. Isian Anda tetap tersimpan di form. Coba muat ulang lagi.";

export type TrackingStaleNoticeProps = {
    reloading: boolean;
    /** Set when the last explicit reload failed. The draft stays and the action can be tried again. */
    reloadError: string | null;
    onReload: () => void;
};

/** Shown after a 409 STALE_VERSION. The form keeps the attempted input until a reload succeeds or the form closes. */
export function TrackingStaleNotice({ reloading, reloadError, onReload }: TrackingStaleNoticeProps) {
    return (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
            <p className="font-semibold">{TRACKING_STALE_MESSAGE}</p>
            {reloadError && <p>{reloadError}</p>}
            <Button type="button" size="sm" variant="outline" className="w-fit" disabled={reloading} onClick={onReload}>
                {reloading ? "Memuat ulang..." : "Muat ulang"}
            </Button>
        </div>
    );
}
