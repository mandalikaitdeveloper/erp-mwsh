import { expect, it } from "vitest";
import { disposalQueries, DISPOSAL_QUERY_ROOT } from "@/features/warehouse/stock/disposal/disposal.queries";
import { QueryItemStockDisposalSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
it("keys list and detail by scope and type and defaults list take to 25", () => {
 const query = QueryItemStockDisposalSchema.parse({});
 expect(query.take).toBe(25);
 expect(disposalQueries.list("user", "fg", query).queryKey).toEqual([DISPOSAL_QUERY_ROOT, "user", "fg", "list", query]);
 expect(disposalQueries.detail("user", "fg", "doc").queryKey).toEqual([DISPOSAL_QUERY_ROOT, "user", "fg", "detail", "doc"]);
 expect(disposalQueries.list("other", "fg", query).queryKey).not.toEqual(disposalQueries.list("user", "fg", query).queryKey);
});
it("never shares a key between the FG and the RM document of one slug", () => {
 const query = QueryItemStockDisposalSchema.parse({});
 expect(disposalQueries.list("user", "rm", query).queryKey).not.toEqual(disposalQueries.list("user", "fg", query).queryKey);
 expect(disposalQueries.detail("user", "rm", "doc").queryKey).not.toEqual(disposalQueries.detail("user", "fg", "doc").queryKey);
 expect(disposalQueries.itemOptions("user", "rm", { location_slug: "gudang-qc", take: 25 }).queryKey).toEqual([DISPOSAL_QUERY_ROOT, "user", "rm", "item-options", { location_slug: "gudang-qc", take: 25 }]);
});
// L396, ui.md → List loading mode: /warehouse/stock/rm/disposal takes the mode, the page size, and the staleTime of the FG list.
it("gives the RM list the loading mode, the page size, and the staleTime of the FG list", () => {
 const query = QueryItemStockDisposalSchema.parse({});
 const fg = disposalQueries.list("user", "fg", query);
 const rm = disposalQueries.list("user", "rm", query);
 expect(rm.staleTime).toBe(fg.staleTime);
 expect(rm.staleTime).toBeUndefined();
 expect("getNextPageParam" in rm).toBe(false);
 expect(query.take).toBe(25);
});
