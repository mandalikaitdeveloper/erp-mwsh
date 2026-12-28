import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { PO_BLOCKER_ACTION_TEXT, PO_BLOCKER_CAUSE_TEXT, poBlockerOwnersText } from "../po-blocker-text";

interface PoBlockerStripProps {
    /** `blockers` of the PO detail; `undefined` until the read fills it. */
    blockers: ResponsePurchaseOrderDTO["blockers"];
}

/**
 * The blockers of a PO on its detail and edit screen (BR10, BR11): every cause with its owners and its action. A cause of
 * lines names how many lines it holds. A PO with no blocker shows nothing.
 */
export function PoBlockerStrip({ blockers }: PoBlockerStripProps) {
    return (
        <BlockerStrip
            items={(blockers ?? []).map((blocker) => ({
                key: blocker.cause,
                lines: [PO_BLOCKER_CAUSE_TEXT[blocker.cause]],
                details: blocker.item_slugs.length > 0 ? [`${blocker.item_slugs.length} baris`] : [],
                owners: poBlockerOwnersText(blocker.owners),
                action: PO_BLOCKER_ACTION_TEXT[blocker.action],
            }))}
        />
    );
}
