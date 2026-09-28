import { useNavigate } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema, type QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderLifecycleRoute } from "../po-permissions";

const DEFAULT_QUERY = { page: 1, take: 25, sort_by: "po_date", sort_order: "desc" } as const;
const LIFECYCLE_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

const lifecycleStatus = (value: unknown): LifecycleStatus => {
    if (value === "ORDERED" || value === "PARTIALLY_RECEIVED" || value === "RECEIVED" || value === "CANCELLED") return value;
    return "ORDERED";
};

export const normalizePurchaseOrderDraftSearch = (
    category: PurchaseOrderCategoryDTO,
    search: Record<string, unknown>,
): QueryPurchaseOrderDTO => QueryPurchaseOrderSchema.parse({
    ...DEFAULT_QUERY,
    ...search,
    status: undefined,
    category,
    scope: "draft",
});

export const normalizePurchaseOrderLifecycleSearch = (
    category: PurchaseOrderCategoryDTO,
    search: Record<string, unknown>,
): QueryPurchaseOrderDTO => QueryPurchaseOrderSchema.parse({
    ...DEFAULT_QUERY,
    ...search,
    category,
    status: lifecycleStatus(search.status),
});

export function PurchaseOrderLifecyclePage({ category, search }: { category: PurchaseOrderCategoryDTO; search: QueryPurchaseOrderDTO }) {
    const navigate = useNavigate();
    return <PurchaseOrderListPage mode="lifecycle" category={category} search={search} onPatchSearch={(next) => void navigate({
        to: purchaseOrderLifecycleRoute[category],
        search: (current) => normalizePurchaseOrderLifecycleSearch(category, { ...current, ...next }),
    })} />;
}
