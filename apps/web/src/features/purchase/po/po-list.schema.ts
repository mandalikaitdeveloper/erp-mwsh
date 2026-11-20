import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";

/**
 * URL search of the main PO list: the wire list query plus the period of the "Kebutuhan dari WO" cards.
 * The period keys never move the draft list (AC29).
 */
export const PurchaseOrderListSearchSchema = QueryPurchaseOrderSchema.extend({
    wo_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
    wo_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
}).strict();
export type PurchaseOrderListSearchDTO = z.infer<typeof PurchaseOrderListSearchSchema>;

/** Keys of the removed "WO Siap Dibeli" section. Old bookmarks still carry them, so the route drops them before the strict parse. */
const REMOVED_SEARCH_KEYS = ["wo_search", "wo_page"] as const;

export function parsePurchaseOrderListSearch(search: unknown): PurchaseOrderListSearchDTO {
    if (typeof search !== "object" || search === null) return PurchaseOrderListSearchSchema.parse(search);
    const kept = Object.fromEntries(Object.entries(search).filter(([key]) => !(REMOVED_SEARCH_KEYS as readonly string[]).includes(key)));
    return PurchaseOrderListSearchSchema.parse(kept);
}
