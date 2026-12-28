import type { z } from "zod";
import { parseListSearch } from "@/lib/list-search";
import { QueryPurchaseOrderFieldsSchema } from "@erp/shared/purchase/po/po.schema";

/**
 * URL search of the main PO list: the wire list query (the `tab` key included, default "Draft"). The list is infinite
 * (FD04 mode 2): `page` and `take` are not search keys, because the router writes validated defaults into the URL.
 * The old `scope` and `status` keys stay so an old link still opens its matching tab; the WO period keys are removed (BR1).
 */
export const PurchaseOrderListSearchSchema = QueryPurchaseOrderFieldsSchema.omit({ page: true, take: true }).strict();
export type PurchaseOrderListSearchDTO = z.infer<typeof PurchaseOrderListSearchSchema>;

export function parsePurchaseOrderListSearch(search: unknown): PurchaseOrderListSearchDTO {
    // Old bookmarks still carry removed keys (`wo_search`, `wo_page`, `wo_month`, `wo_year`, paging keys); the helper drops every key the schema does not name.
    return parseListSearch(PurchaseOrderListSearchSchema, typeof search === "object" && search !== null ? Object.fromEntries(Object.entries(search)) : {});
}
