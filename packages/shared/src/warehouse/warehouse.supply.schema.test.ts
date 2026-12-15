import { describe, expect, test } from "bun:test";
import {
    RequestWarehouseSchema,
    ResponseWarehouseSchema,
    UpdateWarehouseSchema,
    validateWarehouseStockRole,
} from "./warehouse.schema.js";

// Warehouse supply (docs/modules/warehouse/supply/api.md): the relation "Dipasok dari" is set on
// PUT only. The create schema stays unchanged (A7).
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const slugs = (count: number): string[] => Array.from({ length: count }, (_, index) => `gudang-${index}`);

const response: Record<string, unknown> = {
    slug: "gudang-b",
    name: "Gudang B",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: "2026-11-22T04:00:00.000Z",
    updated_at: "2026-11-22T04:00:00.000Z",
    deleted_at: null,
    main_kind: null,
};

describe("UpdateWarehouseSchema", () => {
    test("accepts an empty body and every Warehouse field alone", () => {
        expect(ok(UpdateWarehouseSchema, {})).toBe(true);
        expect(ok(UpdateWarehouseSchema, { name: "Gudang Baru" })).toBe(true);
    });

    test("accepts supplies_to_warehouse_slugs, 0 to 50 slugs", () => {
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: [] })).toBe(true);
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: slugs(50) })).toBe(true);
    });

    test("drops supplied_from_warehouse_slugs and keeps supplies_to_warehouse_slugs (AC9, ux-flow C2)", () => {
        const parsed = UpdateWarehouseSchema.parse({ supplied_from_warehouse_slugs: ["a"], supplies_to_warehouse_slugs: ["b"] });
        expect("supplied_from_warehouse_slugs" in parsed).toBe(false);
        expect(parsed.supplies_to_warehouse_slugs).toEqual(["b"]);
    });

    test("refuses more than 50 slugs, a duplicate, and a blank slug", () => {
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: slugs(51) })).toBe(false);
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: ["a", "a"] })).toBe(false);
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: ["  "] })).toBe(false);
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: [""] })).toBe(false);
    });

    test("trims a slug before the duplicate check", () => {
        expect(ok(UpdateWarehouseSchema, { supplies_to_warehouse_slugs: ["a", " a "] })).toBe(false);
        expect(UpdateWarehouseSchema.parse({ supplies_to_warehouse_slugs: [" a "] }).supplies_to_warehouse_slugs).toEqual(["a"]);
    });

    test("keeps the stock role rule when the route applies it", () => {
        const update = UpdateWarehouseSchema.superRefine(validateWarehouseStockRole);
        expect(ok(update, { type: ["FINISH_GOODS"], stock_role: "QC_INCOMING" })).toBe(false);
        expect(ok(update, { stock_role: "STANDARD", supplies_to_warehouse_slugs: ["a"] })).toBe(true);
    });
});

describe("RequestWarehouseSchema (create)", () => {
    test("has no relation field: a create body with them drops them (A7)", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang Baru",
            type: ["FINISH_GOODS"],
            supplied_from_warehouse_slugs: ["a"],
            supplies_to_warehouse_slugs: ["b"],
        });
        expect("supplied_from_warehouse_slugs" in parsed).toBe(false);
        expect("supplies_to_warehouse_slugs" in parsed).toBe(false);
    });
});

describe("ResponseWarehouseSchema relation fields", () => {
    test("stay optional: an old response parses", () => {
        expect(ok(ResponseWarehouseSchema, response)).toBe(true);
    });

    test("carry slug, name, and type per related Warehouse", () => {
        const related = { slug: "gudang-a", name: "Gudang A", type: ["FINISH_GOODS" as const] };
        const parsed = ResponseWarehouseSchema.parse({ ...response, supplied_from: [related], supplies_to: [] });
        expect(parsed.supplied_from).toEqual([related]);
        expect(parsed.supplies_to).toEqual([]);
        expect(ok(ResponseWarehouseSchema, { ...response, supplied_from: [{ slug: "gudang-a", name: "Gudang A" }] })).toBe(false);
    });
});
