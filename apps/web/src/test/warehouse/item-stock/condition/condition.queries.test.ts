import { expect, it } from "vitest";
import { conditionQueries, CONDITION_QUERY_ROOT } from "@/features/warehouse/item-stock/condition/condition.queries";
import { QueryItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
it("keys list and detail by scope and defaults list take to 25", () => {
 const query = QueryItemStockConditionSchema.parse({});
 expect(query.take).toBe(25);
 expect(conditionQueries.list("user", query).queryKey).toEqual([CONDITION_QUERY_ROOT, "user", "list", query]);
 expect(conditionQueries.detail("user", "doc").queryKey).toEqual([CONDITION_QUERY_ROOT, "user", "detail", "doc"]);
 expect(conditionQueries.list("other", query).queryKey).not.toEqual(conditionQueries.list("user", query).queryKey);
});
