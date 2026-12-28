import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { TRACKING_READ, TRACKING_REQUIRED_ANY } from "../tracking-access";
import { deliveryDetailSearchForItem, type TrackingListSearch } from "../tracking-search";
import { TRACKING_NEXT_ACTION_LABELS } from "../tracking.labels";

export type TrackingNextActionProps = { row: ResponsePurchaseTrackingRowDTO; search: TrackingListSearch };

/**
 * The one button of column `Tindakan` (DS-G04, ui.md → Tindakan). The server sends `next_action`; each button only
 * navigates, and the target page checks its own permission key. A row from a server without `next_action` shows `Lihat`.
 */
export function TrackingNextAction({ row, search }: TrackingNextActionProps) {
    const { has, hasAny } = usePermissions();
    const action = row.next_action ?? "MONITOR";
    // UX only (FS01): hide a button whose destination the viewer may not read. The destination route guard and the API stay the authority.
    const reachable = action === "DECIDE_REJECT_FOLLOWUP"
        ? has(poPermission(row.category, "read"))
        : has(TRACKING_READ) && hasAny(TRACKING_REQUIRED_ANY);
    if (!reachable) return null;
    const label = TRACKING_NEXT_ACTION_LABELS[action];
    return (
        <Button asChild variant="outline" size="sm" className="whitespace-nowrap">
            <NextActionLink action={action} row={row} search={search}>{label}</NextActionLink>
        </Button>
    );
}

function NextActionLink({ action, row, search, children }: TrackingNextActionProps & { action: NonNullable<ResponsePurchaseTrackingRowDTO["next_action"]>; children: string }) {
    if (action === "COMPLETE_PACKING_LIST" || action === "CREATE_DELIVERY") {
        return <Link to="/purchase/delivery/$poSlug" params={{ poSlug: row.slug }} search={deliveryDetailSearchForItem(undefined, search.category)}>{children}</Link>;
    }
    if (action === "DECIDE_REJECT_FOLLOWUP") return <Link to="/purchase/po/$slug" params={{ slug: row.slug }}>{children}</Link>;
    return <Link to="/purchase/tracking/$poSlug" params={{ poSlug: row.slug }} search={search}>{children}</Link>;
}
