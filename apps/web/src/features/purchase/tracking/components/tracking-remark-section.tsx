import type { ResponsePurchaseTrackingRemarkDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { TrackingSectionCard } from "./tracking-section-card";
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
        <TrackingSectionCard label="Keterangan" contentClassName="p-3 sm:p-5"
            action={canEdit && <Button type="button" variant="outline" size="sm" className="max-lg:h-11" onClick={onEdit}>Ubah Keterangan</Button>}>
            <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
                {remark === null || remark.text === "" ? (
                    <p className="text-sm text-muted-foreground">Belum ada keterangan.</p>
                ) : (
                    <>
                        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{remark.text}</p>
                        <p className="text-xs text-muted-foreground">diubah {remark.updated_by}, {formatTrackingDate(remark.updated_at)}</p>
                    </>
                )}
            </div>
        </TrackingSectionCard>
    );
}
