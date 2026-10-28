import {
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderSchema,
    type QueryPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategory } from "./po-permissions";

const PURCHASE_ORDER_LIST_PATH = "/purchase/po";
const LifecycleStatusSchema = QueryPurchaseOrderLineSchema.shape.status;

/** Which half of the `/purchase/po` tabs a status opens: lifecycle tabs, or the Draf tab for any other value. */
export type PurchaseOrderListStage = "draft" | "lifecycle";

function listStage(status: QueryPurchaseOrderDTO["status"]): PurchaseOrderListStage {
    return LifecycleStatusSchema.safeParse(status).success ? "lifecycle" : "draft";
}

/** Status for an old `/purchase/po/<category>` link: its own lifecycle status, else the Dipesan tab. */
export function purchaseOrderLifecycleStatus(search: unknown) {
    const parsed = QueryPurchaseOrderSchema.safeParse(search);
    const status = LifecycleStatusSchema.safeParse(parsed.success ? parsed.data.status : undefined);
    return status.success ? status.data : "ORDERED";
}

/**
 * Sidebar active rule for the old category links that redirect to `/purchase/po` (L057):
 * active when the list shows `category` on a tab of `stage`.
 */
export function purchaseOrderActiveOn(category: PurchaseOrderCategory, stage: PurchaseOrderListStage) {
    return {
        path: PURCHASE_ORDER_LIST_PATH,
        search: (search: unknown) => {
            const parsed = QueryPurchaseOrderSchema.safeParse(search);
            return parsed.success && parsed.data.category === category && listStage(parsed.data.status) === stage;
        },
    };
}
