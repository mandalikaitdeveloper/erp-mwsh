import type { PurchaseOrderPendingRevisionDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatWib } from "@/lib/utils";
import { PURCHASE_ORDER_REVISION_TYPE_LABELS } from "../revision.labels";

interface RevisionBannerProps {
    pending: PurchaseOrderPendingRevisionDTO;
    onViewCompare: () => void;
    onWithdraw: () => void;
}

/**
 * The warning banner under the PO header while a revision waits (ui.md U6, BR21). Both buttons are secondary: the one primary
 * action of the page is "Setujui Revisi" in the header (DS-B01). "Tarik Revisi" follows the `viewer_can_withdraw` hint; the server
 * decides (BR29, U19).
 */
export function RevisionBanner({ pending, onViewCompare, onWithdraw }: RevisionBannerProps) {
    const requester = pending.requested_by_name ?? pending.requested_by;
    return (
        <Alert variant="warning" className="rounded-md">
            <AlertTitle className="line-clamp-none">Revisi menunggu persetujuan</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p>{`${PURCHASE_ORDER_REVISION_TYPE_LABELS[pending.type]} · "${pending.reason}" · ${requester} · ${formatWib(pending.requested_at)}`}</p>
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={onViewCompare}>Lihat Perbandingan</Button>
                    {pending.viewer_can_withdraw && <Button type="button" variant="outline" size="sm" onClick={onWithdraw}>Tarik Revisi</Button>}
                </div>
            </AlertDescription>
        </Alert>
    );
}
