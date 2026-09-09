import { useNavigate } from "@tanstack/react-router";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";
import { normalizePurchaseOrderDraftSearch } from "./lifecycle-route";

export const validatePurchaseOrderDraftSearch = (category: PurchaseOrderCategory, search: Record<string, unknown>) =>
    normalizePurchaseOrderDraftSearch(category, search);

export function PurchaseOrderDraftPage({ category, search }: { category: PurchaseOrderCategory; search: QueryPurchaseOrderDTO }) {
    const navigate = useNavigate();
    return <PurchaseOrderListPage mode="draft" category={category} search={search} onPatchSearch={(next) => void navigate({ to: purchaseOrderDraftRoute[category], search: (current) => normalizePurchaseOrderDraftSearch(category, { ...current, ...next }) })} />;
}
