import { describe, expect, test } from "bun:test";
import {
    RequestWarehouseOutletSupplySchema,
    type RequestWarehouseOutletSupplyDTO,
} from "./warehouse.schema.js";

// Warehouse ux-flow slice 1 (docs/modules/warehouse/ux-flow/api.md, C3): PUT /:slug/outlet-supplies
// takes the full next set of Outlet slugs of one Warehouse.
const ok = (value: unknown): boolean => RequestWarehouseOutletSupplySchema.safeParse(value).success;

const slugs = (count: number): string[] => Array.from({ length: count }, (_, index) => `outlet-${index}`);

describe("RequestWarehouseOutletSupplySchema", () => {
    test("accepts an empty list: it removes every Outlet", () => {
        expect(ok({ outlet_slugs: [] })).toBe(true);
    });

    test("accepts 500 slugs and refuses 501", () => {
        expect(ok({ outlet_slugs: slugs(500) })).toBe(true);
        expect(ok({ outlet_slugs: slugs(501) })).toBe(false);
    });

    test("refuses a duplicate slug with the Indonesian message", () => {
        const result = RequestWarehouseOutletSupplySchema.safeParse({ outlet_slugs: ["a", "a"] });
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => issue.message)).toContain("Outlet tidak boleh duplikat");
    });

    test("trims a slug before the duplicate check", () => {
        expect(ok({ outlet_slugs: ["a", " a "] })).toBe(false);
        const parsed: RequestWarehouseOutletSupplyDTO = RequestWarehouseOutletSupplySchema.parse({ outlet_slugs: [" a ", "b"] });
        expect(parsed.outlet_slugs).toEqual(["a", "b"]);
    });

    test("refuses an empty or blank slug", () => {
        expect(ok({ outlet_slugs: [""] })).toBe(false);
        expect(ok({ outlet_slugs: ["   "] })).toBe(false);
    });

    test("refuses a body without outlet_slugs or with a non-array", () => {
        expect(ok({})).toBe(false);
        expect(ok({ outlet_slugs: "a" })).toBe(false);
    });
});
