import { redirect } from "@tanstack/react-router";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import { purchaseOrderCapabilityAuth } from "../po-capability-guard";
import { legacyCandidateCategories } from "./candidates.access";

/**
 * `beforeLoad` of `/purchase/candidates` (BR17, ui.md → Kandidat WO Lama). UX only: the API decides (FS01).
 * - A URL without a category goes to the first category of the picker.
 * - A category outside the picker answers 403, the same answer as an unreadable category.
 * - A token with no category answers 403.
 */
export function requireLegacyCandidatesCategory(
    store: typeof jotaiStore,
    search: { category?: PurchaseOrderCategoryDTO | undefined },
): void {
    const auth = purchaseOrderCapabilityAuth(store);
    if (!auth) return;
    const categories = legacyCandidateCategories((key) => auth.isSuperAdmin || auth.permissions.includes(key));
    if (categories.length === 0) throw new ApiClientError(403, "Permission required: a candidate key and the read key of a Purchase category");
    if (search.category === undefined) throw redirect({ to: "/purchase/candidates", search: { ...search, category: categories[0] } });
    if (!categories.includes(search.category)) {
        throw new ApiClientError(403, `Permission required: a candidate key and the read key of ${search.category}`);
    }
}
