import type { ResponsePurchaseTrackingRemarkDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { formatTrackingDate } from "../tracking-format";

export type TrackingRemarkSectionProps = {
    remark: ResponsePurchaseTrackingRemarkDTO | null;
    /** The caller decides: the write grant and a writable PO state (hidden on a cancelled PO, AC31, AC32). */
    canEdit: boolean;
    onEdit: () => void;
};

/** Section `Keterangan` of the PO Tracking object page: the PO remark, who changed it, and the edit action. */
export function TrackingRemarkSection({ remark, canEdit, onEdit }: TrackingRemarkSectionProps) {
    return (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
                {remark === null || remark.text === "" ? (
                    <p className="text-sm text-muted-foreground">Belum ada keterangan.</p>
                ) : (
                    <>
                        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{remark.text}</p>
                        <p className="text-xs text-muted-foreground">diubah {remark.updated_by}, {formatTrackingDate(remark.updated_at)}</p>
                    </>
                )}
            </div>
            {canEdit && <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onEdit}>Ubah Keterangan</Button>}
        </div>
    );
}
