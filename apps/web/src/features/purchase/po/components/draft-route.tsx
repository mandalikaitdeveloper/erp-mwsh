import { useNavigate } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema, type QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";

const draftScope = (category: PurchaseOrderCategory) => ({ status: "DRAFT", category } as const);

export const validatePurchaseOrderDraftSearch = (category: PurchaseOrderCategory, search: Record<string, unknown>) =>
    QueryPurchaseOrderSchema.parse({ page: 1, take: 25, sort_by: "po_date", sort_order: "desc", ...search, ...draftScope(category) });

export function PurchaseOrderDraftPage({ category }: { category: PurchaseOrderCategory }) {
    const navigate = useNavigate();
    const scope = draftScope(category);
    return <PurchaseOrderListPage mode="draft" category={category} onPatchSearch={(next) => void navigate({ to: purchaseOrderDraftRoute[category], search: (current) => QueryPurchaseOrderSchema.parse({ ...current, ...next, ...scope }) as QueryPurchaseOrderDTO })} />;
}
