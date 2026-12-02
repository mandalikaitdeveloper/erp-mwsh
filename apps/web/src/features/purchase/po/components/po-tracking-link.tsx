import { Link } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "../po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_STATUS,
    QueryPurchaseTrackingSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";

/** Opens the tracking detail when the PO state and current session allow access. */
export function PoTrackingLink({ po }: { po: ResponsePurchaseOrderDTO }) {
    const { perms, isSuperAdmin } = usePermissions();

    const canReadTracking = isSuperAdmin || (perms.includes(PERMISSIONS.purchase.trackingRead) && PURCHASE_ORDER_READ_PERMISSIONS.some((key) => perms.includes(key)));
    if (!PURCHASE_TRACKING_STATUS.some((status) => status === po.status) || !canReadTracking) return null;

    const tab = PURCHASE_TRACKING_ACTIVE_STATUS.some((status) => status === po.status) ? "active" : "history";
    const search = QueryPurchaseTrackingSchema.parse({ tab });

    return (
        <Button asChild size="sm" variant="outline">
            <Link to="/purchase/tracking/$poSlug" params={{ poSlug: po.slug }} search={search}>
                <Truck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Lihat Pelacakan
            </Link>
        </Button>
    );
}
