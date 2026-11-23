import { Link } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { canReadTracking } from "@/features/purchase/tracking/tracking-access";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PURCHASE_TRACKING_STATUS } from "@erp/shared/purchase/tracking/tracking.schema";

/** Opens the tracking detail when the PO state and current session allow access. */
export function PoTrackingLink({ po }: { po: ResponsePurchaseOrderDTO }) {
    const { perms, isSuperAdmin } = usePermissions();

    if (!PURCHASE_TRACKING_STATUS.some((status) => status === po.status) || !canReadTracking(perms, isSuperAdmin)) return null;

    const tab = po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED" ? "active" : "history";

    return (
        <Button asChild size="sm" variant="outline">
            <Link to="/purchase/tracking/$poSlug" params={{ poSlug: po.slug }} search={{ tab, page: 1, take: 25 }}>
                <Truck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Lihat Pelacakan
            </Link>
        </Button>
    );
}
