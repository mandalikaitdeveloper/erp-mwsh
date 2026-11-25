import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import { QueryPurchaseOrderFieldsSchema } from "@erp/shared/purchase/po/po.schema";

/**
 * URL search of the main PO list: the wire list query plus the period of the "Kebutuhan dari WO" cards.
 * The period keys never move the draft list (AC29). The list is infinite (FD04 mode 2): `page` and `take`
 * are not search keys, because the router writes validated defaults into the URL.
 */
export const PurchaseOrderListSearchSchema = QueryPurchaseOrderFieldsSchema.omit({ page: true, take: true }).extend({
    wo_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
    wo_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
}).strict();
export type PurchaseOrderListSearchDTO = z.infer<typeof PurchaseOrderListSearchSchema>;

/** Keys that old bookmarks still carry (the removed "WO Siap Dibeli" section, paging keys), so the route drops them before the strict parse. */
const REMOVED_SEARCH_KEYS = ["wo_search", "wo_page", "page", "take"] as const;

export function parsePurchaseOrderListSearch(search: unknown): PurchaseOrderListSearchDTO {
    if (typeof search !== "object" || search === null) return PurchaseOrderListSearchSchema.parse(search);
    const kept = Object.fromEntries(Object.entries(search).filter(([key]) => !(REMOVED_SEARCH_KEYS as readonly string[]).includes(key)));
    return PurchaseOrderListSearchSchema.parse(kept);
}
