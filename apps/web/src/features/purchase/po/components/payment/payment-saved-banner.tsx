import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { TRACKING_READ, TRACKING_WRITE } from "@/features/purchase/tracking/tracking-access";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { QueryPurchaseTrackingSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";

// The tracking detail takes the list search of the visit; the banner shows only for an active PO.
const TRACKING_ACTIVE_SEARCH = QueryPurchaseTrackingSchema.parse({ tab: "active" });

type Props ={ po: ResponsePurchaseOrderDTO; onClose: () => void };

// BR29: a payment can start production only on a PO that still receives goods (A20: a RECEIVED PO starts none).
const STARTS_PRODUCTION: ReadonlyArray<ResponsePurchaseOrderDTO["status"]> = ["ORDERED", "PARTIALLY_RECEIVED"];

/**
 * Status message after a confirmed payment save (DS-M01 Alert). UX only: it shows for a holder of tracking write,
 * tracking read and the PO category read key. The tracking endpoints check the keys again.
 */
export function PaymentSavedBanner({ po, onClose }: Props) {
    const { has, hasAll } = usePermissions();
    const allowed = has(TRACKING_WRITE) && has(TRACKING_READ) && hasAll(purchaseCapabilityPermissions(po.category, "read"));
    if (!allowed || !STARTS_PRODUCTION.includes(po.status)) return null;
    return (
        <Alert variant="default" role="status">
            <CheckCircle2 aria-hidden />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-foreground">
                <span>Pembayaran tercatat. Cek PO Tracking produksi.</span>
                <span className="flex items-center gap-2">
                    <Button asChild size="sm" variant="outline">
                        <Link to="/purchase/tracking/$poSlug" params={{ poSlug: po.slug }} search={TRACKING_ACTIVE_SEARCH}>Buka PO Tracking</Link>
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={onClose}>Tutup</Button>
                </span>
            </AlertDescription>
        </Alert>
    );
}
