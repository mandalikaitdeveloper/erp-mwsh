import { describe, expect, test } from "vitest";
import { QueryWarehouseStockSchema } from "@erp/shared/warehouse/stock/stock.schema";
import { parseListSearch } from "@/lib/list-search";

describe("parseListSearch", () => {
    test("keeps valid keys", () => {
        expect(parseListSearch(QueryWarehouseStockSchema, { take: "500", sortBy: "name" })).toMatchObject({ take: 500, sortBy: "name" });
    });

    test("defaults a bad key and keeps valid keys", () => {
        expect(parseListSearch(QueryWarehouseStockSchema, { take: "900", sortBy: "name" })).toMatchObject({ take: 25, sortBy: "name" });
    });

    test("drops page when the list window is exceeded", () => {
        expect(parseListSearch(QueryWarehouseStockSchema, { page: "21", take: "500" })).toMatchObject({ page: 1, take: 500 });
    });
});
