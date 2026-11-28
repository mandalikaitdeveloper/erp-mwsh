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

// BR25 / AC33: "Jadikan utama" sends primary_outlet_slugs, a subset of outlet_slugs.
describe("RequestWarehouseOutletSupplySchema primary_outlet_slugs", () => {
    test("AC33: accepts a primary Outlet that is in outlet_slugs and trims it", () => {
        const parsed: RequestWarehouseOutletSupplyDTO = RequestWarehouseOutletSupplySchema.parse({
            outlet_slugs: ["o1", "o2"],
            primary_outlet_slugs: [" o2 "],
        });
        expect(parsed.primary_outlet_slugs).toEqual(["o2"]);
    });

    test("AC33: refuses a primary Outlet that is not in outlet_slugs with the Indonesian message", () => {
        const result = RequestWarehouseOutletSupplySchema.safeParse({ outlet_slugs: ["o1"], primary_outlet_slugs: ["o2"] });
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => issue.message)).toContain("Outlet utama harus termasuk outlet yang dipilih");
    });

    test("refuses a duplicate primary Outlet", () => {
        expect(ok({ outlet_slugs: ["o1"], primary_outlet_slugs: ["o1", "o1"] })).toBe(false);
    });

    test("stays optional: a body without it still parses", () => {
        expect(RequestWarehouseOutletSupplySchema.parse({ outlet_slugs: ["o1"] }).primary_outlet_slugs).toBeUndefined();
        expect(ok({ outlet_slugs: ["o1"], primary_outlet_slugs: [] })).toBe(true);
    });
});
