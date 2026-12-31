import type { ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { MergePanel } from "../merge/components/merge-panel";
import { MovePanel } from "../supplier-change/components/move-panel";
import type { MergeOptions } from "../merge/use.merge";

/** The side panel that a control opens, and the draft or drafts it acts on. */
export type PurchaseOrderPanelTarget =
    | { kind: "move"; slug: string; /** The lines that start checked; without it, every line (U5). */ lines?: readonly string[] }
    | { kind: "merge"; /** The first slug is the main draft (BR14). */ slugs: readonly string[] };
/** The target with the control that gets the focus back after the close. */
export type PurchaseOrderPanelRequest = PurchaseOrderPanelTarget & { opener: HTMLElement | null };

interface PurchaseOrderActionPanelsProps extends Pick<MergeOptions, "refreshQueryKeys" | "onRefreshResult"> {
    /** The open panel; `null` closes it. The screen that opens the panel holds it, not the URL (U4). */
    request: PurchaseOrderPanelRequest | null;
    onClose: () => void;
    onMerged?: (response: ResponseMergeDTO) => void;
}

/** The side panels "Ubah Supplier" and "Gabung Draft" of one screen (BR3). One is open at a time. */
export function PurchaseOrderActionPanels({ request, onClose, onMerged, refreshQueryKeys, onRefreshResult }: PurchaseOrderActionPanelsProps) {
    if (request === null) return null;
    const shared = { opener: request.opener, onClose, refreshQueryKeys, onRefreshResult };
    return request.kind === "move"
        ? <MovePanel slug={request.slug} lines={request.lines} {...shared} />
        : <MergePanel slugs={request.slugs} onMerged={onMerged} {...shared} />;
}
