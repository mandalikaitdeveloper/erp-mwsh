import { expect, it } from "vitest";
import { rejectQueries } from "@/features/warehouse/item-stock/reject/reject.queries";
import { QueryItemStockRejectSchema } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
it("keeps pages separate without overriding stale time", () => {
 const a = rejectQueries.list("user", QueryItemStockRejectSchema.parse({}));
 const b = rejectQueries.list("user", QueryItemStockRejectSchema.parse({ page: 2 }));
 expect(a.queryKey).not.toEqual(b.queryKey);
 expect(a.staleTime).toBeUndefined();
});
