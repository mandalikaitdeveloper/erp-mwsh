import { expect, it } from "vitest";
import { disposalQueries, DISPOSAL_QUERY_ROOT } from "@/features/warehouse/item-stock/disposal/disposal.queries";
import { QueryItemStockDisposalSchema } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
it("keys list and detail by scope and defaults list take to 25", () => {
 const query = QueryItemStockDisposalSchema.parse({});
 expect(query.take).toBe(25);
 expect(disposalQueries.list("user", query).queryKey).toEqual([DISPOSAL_QUERY_ROOT, "user", "list", query]);
 expect(disposalQueries.detail("user", "doc").queryKey).toEqual([DISPOSAL_QUERY_ROOT, "user", "detail", "doc"]);
 expect(disposalQueries.list("other", query).queryKey).not.toEqual(disposalQueries.list("user", query).queryKey);
});
