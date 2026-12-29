import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderRevisionDetailDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { RevisionApproveDialog } from "../revision/components/revision-approve-dialog";
import { RevisionComparePanel } from "../revision/components/revision-compare-panel";
import { RevisionReturnDialog } from "../revision/components/revision-return-dialog";
import { RevisionWithdrawDialog } from "../revision/components/revision-withdraw-dialog";

export type PoRevisionDialogKind = "approve" | "return" | "withdraw";

type ReadState = { data: ResponsePurchaseOrderRevisionDetailDTO | undefined; isLoading: boolean; isError: boolean; refetch: () => unknown };

interface PoRevisionDialogsProps {
    po: ResponsePurchaseOrderDTO;
    dialog: PoRevisionDialogKind | null;
    onDialogChange: (dialog: PoRevisionDialogKind | null) => void;
    /** The revision whose compare panel is open, or null. */
    compareSlug: string | null;
    onCompareChange: (slug: string | null) => void;
    /** The read of the waiting revision for the decision dialogs (`viewer_can_decide`). */
    decisionRead: ReadState;
    /** The read of the revision of the compare panel. */
    compareRead: ReadState;
    onRefreshResult?: (fresh: boolean) => void;
    /** "Muat Ulang" after a 409 not pending: the page reads the PO and the revision again. */
    onReload: () => void;
}

/**
 * The revision dialogs and the compare panel of the PO detail (BR21, BR29; ui.md → PO detail). A decision dialog mounts only while it
 * is open, so each open starts a new attempt. The dialogs hide themselves for a viewer who cannot decide or acts as another user (AB1).
 */
export function PoRevisionDialogs({ po, dialog, onDialogChange, compareSlug, onCompareChange, decisionRead, compareRead, onRefreshResult, onReload }: PoRevisionDialogsProps) {
    const pending = po.pending_revision ?? null;
    return (
        <>
            {dialog === "approve" && decisionRead.data !== undefined && (
                <RevisionApproveDialog open onOpenChange={(open) => onDialogChange(open ? "approve" : null)} po={po} revision={decisionRead.data} onRefreshResult={onRefreshResult} onReload={onReload} />
            )}
            {dialog === "return" && decisionRead.data !== undefined && (
                <RevisionReturnDialog open onOpenChange={(open) => onDialogChange(open ? "return" : null)} po={po} revision={decisionRead.data} onRefreshResult={onRefreshResult} onReload={onReload} />
            )}
            {dialog === "withdraw" && pending !== null && (
                <RevisionWithdrawDialog open onOpenChange={(open) => onDialogChange(open ? "withdraw" : null)} po={po} pending={pending} onRefreshResult={onRefreshResult} onReload={onReload} />
            )}
            <RevisionComparePanel
                open={compareSlug !== null}
                onOpenChange={(open) => { if (!open) onCompareChange(null); }}
                po={po}
                revision={compareRead.data}
                isLoading={compareRead.isLoading}
                isError={compareRead.isError}
                onRetry={() => void compareRead.refetch()}
            />
        </>
    );
}
