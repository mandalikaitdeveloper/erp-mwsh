import { Button } from "@/components/ui/button";

export const TRACKING_STALE_MESSAGE = "Data sudah berubah. Muat ulang sebelum menyimpan lagi.";

/** Shown after a 409 STALE_VERSION. The form keeps the attempted input until the user reloads or closes it. */
export function TrackingStaleNotice({ reloading, onReload }: { reloading: boolean; onReload: () => void }) {
    return (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
            <p className="font-semibold">{TRACKING_STALE_MESSAGE}</p>
            <Button type="button" size="sm" variant="outline" className="w-fit" disabled={reloading} onClick={onReload}>
                {reloading ? "Memuat ulang..." : "Muat ulang"}
            </Button>
        </div>
    );
}
