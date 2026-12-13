import { Link } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { canReadTracking } from "@/features/purchase/tracking/tracking-access";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_STATUS,
} from "@erp/shared/purchase/tracking/tracking.schema";

/** Opens the tracking detail when the PO state and current session allow access. */
export function PoTrackingLink({ po }: { po: ResponsePurchaseOrderDTO }) {
    const { perms, isSuperAdmin } = usePermissions();

    if (!PURCHASE_TRACKING_STATUS.some((status) => status === po.status) || !canReadTracking(perms, isSuperAdmin)) return null;

    // "Kembali ke daftar" of the detail opens the tab Produksi for an active PO and Riwayat otherwise.
    const tab = PURCHASE_TRACKING_ACTIVE_STATUS.some((status) => status === po.status) ? "production" : "history";
    const search = { tab } as const;

    return (
        <Button asChild size="sm" variant="outline">
            <Link to="/purchase/tracking/$poSlug" params={{ poSlug: po.slug }} search={search}>
                <Truck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Lihat PO Tracking
            </Link>
        </Button>
    );
}
