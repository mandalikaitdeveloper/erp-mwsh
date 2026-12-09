import { z } from "zod";
import { parseListSearch } from "@/lib/list-search";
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

export function parsePurchaseOrderListSearch(search: unknown): PurchaseOrderListSearchDTO {
    // Old bookmarks still carry removed keys (`wo_search`, `wo_page`, paging keys); the helper drops every key the schema does not name.
    return parseListSearch(PurchaseOrderListSearchSchema, typeof search === "object" && search !== null ? Object.fromEntries(Object.entries(search)) : {});
}
