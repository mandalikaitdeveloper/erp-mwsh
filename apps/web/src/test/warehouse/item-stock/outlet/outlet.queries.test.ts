import { expect, it } from "vitest";
import { OUTLET_ITEM_STOCK_QUERY_ROOT, outletItemStockQueries } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { QueryItemStockOutletCardSchema, QueryItemStockOutletOptionSchema, QueryItemStockOutletSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { ITEM_ID } from "./outlet-fixtures";

it("keys every read under one root with the account scope and the query, and keeps the S7e stale time", () => {
    const query = QueryItemStockOutletSchema.parse({});
    expect(query.take).toBe(25);
    const card = QueryItemStockOutletCardSchema.parse({ outlet: "otl-tp" });
    const options = QueryItemStockOutletOptionSchema.parse({});
    expect(outletItemStockQueries.list("user", query).queryKey).toEqual([OUTLET_ITEM_STOCK_QUERY_ROOT, "user", "list", query]);
    expect(outletItemStockQueries.options("user", options).queryKey).toEqual([OUTLET_ITEM_STOCK_QUERY_ROOT, "user", "options", options]);
    expect(outletItemStockQueries.card("user", ITEM_ID, card).queryKey).toEqual([OUTLET_ITEM_STOCK_QUERY_ROOT, "user", "card", ITEM_ID, card]);
    expect(outletItemStockQueries.condition("user", "irj-1").queryKey).toEqual([OUTLET_ITEM_STOCK_QUERY_ROOT, "user", "condition", "irj-1"]);
    expect(outletItemStockQueries.list("other", query).queryKey).not.toEqual(outletItemStockQueries.list("user", query).queryKey);
    expect(outletItemStockQueries.list("user", { ...query, page: 2 }).queryKey).not.toEqual(outletItemStockQueries.list("user", query).queryKey);
    // The S7e Daftar query sets no staleTime: the global default of src/lib/query.ts applies.
    expect(outletItemStockQueries.list("user", query).staleTime).toBeUndefined();
});

it("does not collide with the root of the Warehouse item stock screens", () => {
    expect(OUTLET_ITEM_STOCK_QUERY_ROOT).toBe("warehouse.item-stock.outlet");
});
