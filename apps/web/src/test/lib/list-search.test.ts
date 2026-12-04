import { describe, expect, test } from "vitest";
import { z } from "zod";
import { QueryQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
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

    test("keeps incoming status when take is invalid", () => {
        expect(parseListSearch(QueryQCIncomingSchema, { status: "QUANTITY_CHECK", take: "900" })).toMatchObject({ status: "QUANTITY_CHECK", take: 25 });
    });

    test("keeps sort after successive invalid take and page", () => {
        expect(parseListSearch(QueryWarehouseStockSchema, { take: "900", page: "500", sortBy: "name" })).toMatchObject({ take: 25, page: 1, sortBy: "name" });
    });

    test("retries when a later parse reveals another invalid key", () => {
        const schema = z.object({ take: z.number().default(25), page: z.number().default(1), sortBy: z.string().default("date") })
            .refine((value) => value.page < 100, { path: ["page"] });
        expect(parseListSearch(schema, { take: "bad", page: 500, sortBy: "name" })).toEqual({ take: 25, page: 1, sortBy: "name" });
    });

    test("falls back to empty input when an issue has no path", () => {
        const schema = z.object({ value: z.string().default("default") }).refine((value) => value.value !== "invalid");
        expect(parseListSearch(schema, { value: "invalid" })).toEqual({ value: "default" });
    });
});
