import { describe, expect, test } from "bun:test";
import {
    RequestWarehouseMainSchema,
    ResponseWarehouseSchema,
    WAREHOUSE_ERROR_CODE,
} from "./warehouse.schema.js";

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const warehouse = {
    slug: "gudang-rm",
    name: "Gudang RM",
    type: ["RAW_MATERIAL"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: "2026-12-15T00:00:00.000Z",
    updated_at: "2026-12-15T00:00:00.000Z",
    deleted_at: null,
};

describe("RequestWarehouseMainSchema (supply api.md, Main mark, BR10)", () => {
    test("accepts each Warehouse type", () => {
        expect(RequestWarehouseMainSchema.parse({ main_kind: "RAW_MATERIAL" })).toEqual({ main_kind: "RAW_MATERIAL" });
        expect(RequestWarehouseMainSchema.parse({ main_kind: "FINISH_GOODS" })).toEqual({ main_kind: "FINISH_GOODS" });
    });

    test("refuses null, a missing value, another value, and an unknown key", () => {
        expect(ok(RequestWarehouseMainSchema, { main_kind: null })).toBe(false);
        expect(ok(RequestWarehouseMainSchema, {})).toBe(false);
        expect(ok(RequestWarehouseMainSchema, { main_kind: "RM" })).toBe(false);
        expect(ok(RequestWarehouseMainSchema, { main_kind: "RAW_MATERIAL", slug: "gudang-fg" })).toBe(false);
    });
});

describe("ResponseWarehouseSchema main_kind (required and nullable after T20, N5)", () => {
    test("refuses a response without main_kind", () => {
        expect(ok(ResponseWarehouseSchema, warehouse)).toBe(false);
    });

    test("parses null and a type", () => {
        expect(ResponseWarehouseSchema.parse({ ...warehouse, main_kind: null }).main_kind).toBeNull();
        expect(ResponseWarehouseSchema.parse({ ...warehouse, main_kind: "RAW_MATERIAL" }).main_kind).toBe("RAW_MATERIAL");
    });

    test("refuses another value", () => {
        expect(ok(ResponseWarehouseSchema, { ...warehouse, main_kind: "RM" })).toBe(false);
    });
});

describe("WAREHOUSE_ERROR_CODE (N6)", () => {
    test("lists the warehouse error codes", () => {
        expect(WAREHOUSE_ERROR_CODE).toEqual({
            WAREHOUSE_MAIN_INVALID: "WAREHOUSE_MAIN_INVALID",
            WAREHOUSE_MAIN_LOCKED: "WAREHOUSE_MAIN_LOCKED",
            WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
            WAREHOUSE_QC_INCOMING_EXISTS: "WAREHOUSE_QC_INCOMING_EXISTS",
            WAREHOUSE_HAS_SUPPLY: "WAREHOUSE_HAS_SUPPLY",
            WAREHOUSE_SUPPLY_INVALID: "WAREHOUSE_SUPPLY_INVALID",
        });
    });
});
