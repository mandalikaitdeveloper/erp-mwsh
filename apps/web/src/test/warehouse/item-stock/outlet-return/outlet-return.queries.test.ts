import { expect, it } from "vitest";
import { outletReturnQueries, OUTLET_RETURN_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet-return/outlet-return.queries";
import { QueryItemStockOutletReturnSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
it("keys list and detail by scope and defaults list take to 25", () => {
 const query = QueryItemStockOutletReturnSchema.parse({});
 expect(query.take).toBe(25);
 expect(outletReturnQueries.list("user", query).queryKey).toEqual([OUTLET_RETURN_QUERY_ROOT, "user", "list", query]);
 expect(outletReturnQueries.detail("user", "doc").queryKey).toEqual([OUTLET_RETURN_QUERY_ROOT, "user", "detail", "doc"]);
 expect(outletReturnQueries.list("other", query).queryKey).not.toEqual(outletReturnQueries.list("user", query).queryKey);
});
it("keys the outlet options by scope and Gudang", async () => {
 const { outletReturnQueries: queries } = await import("@/features/warehouse/item-stock/outlet-return/outlet-return.queries");
 expect(queries.outletOptions("user", "gfg-sby").queryKey).toEqual([OUTLET_RETURN_QUERY_ROOT, "user", "outlet-options", "gfg-sby"]);
 expect(queries.outletOptions("user", "gfg-jkt").queryKey).not.toEqual(queries.outletOptions("user", "gfg-sby").queryKey);
});
