import { redirect } from "@tanstack/react-router";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import { purchaseOrderCapabilityAuth, requirePurchaseOrderListCategory } from "../po-capability-guard";
import { purchaseOrderListTab } from "../po-list-tabs";
import { woTabCategories } from "./candidates.access";

type ListGuardSearch = {
    category?: PurchaseOrderCategoryDTO | undefined;
    status?: QueryPurchaseOrderDTO["status"];
    scope?: QueryPurchaseOrderDTO["scope"];
};

/**
 * `beforeLoad` of `/purchase/po` (T62, BR21, ui.md → Route guard of the tab "Kebutuhan WO"). The picker of the tab
 * follows `woTabCategories`: a Forecast key gives all three categories, old candidate keys give the categories with a
 * candidate key and a read key.
 * - A URL without a category goes to the first category of the picker.
 * - A category outside the picker answers 403 (the existing answer of an unreadable category).
 * - A token with no category on this tab cannot open it. A URL without a tab then lands on the Draf tab, under the
 *   guard of that tab: 403 for a token with no purchase read key, the category redirect of the list otherwise.
 * - Every other tab keeps its guard (`requirePurchaseOrderListCategory`) unchanged.
 */
export function requireWorkOrderTabOrListCategory(store: typeof jotaiStore, search: ListGuardSearch): void {
    const auth = purchaseOrderCapabilityAuth(store);
    if (!auth || purchaseOrderListTab(search) !== "wo") {
        requirePurchaseOrderListCategory(store, search);
        return;
    }
    const categories = woTabCategories((key) => auth.isSuperAdmin || auth.permissions.includes(key));
    if (categories.length === 0) {
        const draftTab = { ...search, status: "DRAFT" as const };
        requirePurchaseOrderListCategory(store, draftTab);
        throw redirect({ to: "/purchase/po", search: draftTab });
    }
    if (search.category === undefined) throw redirect({ to: "/purchase/po", search: { ...search, category: categories[0] } });
    if (!categories.includes(search.category)) {
        throw new ApiClientError(403, `Permission required: a candidate key and the read key of ${search.category}, or a Forecast key`);
    }
}
