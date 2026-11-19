import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";

/**
 * URL search of the main PO list: the wire list query plus the keys of the "WO Siap Dibeli" section.
 * The WO section keeps its own search, period and page so it never moves the draft list (AC29).
 */
export const PurchaseOrderListSearchSchema = QueryPurchaseOrderSchema.extend({
    wo_search: z.string().trim().max(100).optional(),
    wo_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
    wo_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
    wo_page: zQueryNumber.pipe(z.number().int().min(1).max(10_000)).optional(),
}).strict();
export type PurchaseOrderListSearchDTO = z.infer<typeof PurchaseOrderListSearchSchema>;
