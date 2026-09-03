import { useNavigate } from "@tanstack/react-router";
import {
    QueryPurchaseOrderOpenLinesSchema,
    type QueryPurchaseOrderOpenLinesDTO,
} from "@erp/shared/purchase/po/open-lines.schema";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderOpenRoute, type PurchaseOrderCategory } from "../po-permissions";

export const validatePurchaseOrderOpenSearch = (category: PurchaseOrderCategory, search: Record<string, unknown>) =>
    QueryPurchaseOrderOpenLinesSchema.parse({ page: 1, take: 25, sort_by: "po_date", sort_order: "desc", ...search, category });

export function PurchaseOrderOpenPage({ category }: { category: PurchaseOrderCategory }) {
    const navigate = useNavigate();
    return (
        <PurchaseOrderListPage
            mode="open"
            category={category}
            onPatchSearch={(next) =>
                void navigate({
                    to: purchaseOrderOpenRoute[category],
                    search: (current) => QueryPurchaseOrderOpenLinesSchema.parse({ ...current, ...next, category }) satisfies QueryPurchaseOrderOpenLinesDTO,
                })
            }
        />
    );
}
