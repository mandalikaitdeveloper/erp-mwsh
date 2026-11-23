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

/** The list is infinite (FD04 mode 2): an old link keeps its filters and sort, never `page` or `take`. */
export function withoutPagingKeys<T extends object>(search: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = search as T & { page?: unknown; take?: unknown };
    void page;
    void take;
    return rest;
}

/** Status for an old `/purchase/po/<category>` link: its own lifecycle status, else the Dipesan tab. */
export function purchaseOrderLifecycleStatus(search: unknown) {
    const parsed = QueryPurchaseOrderSchema.safeParse(search);
    const status = LifecycleStatusSchema.safeParse(parsed.success ? parsed.data.status : undefined);
    return status.success ? status.data : "ORDERED";
}

/**
 * Sidebar active rule for the old category links that redirect to `/purchase/po` (L060):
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
