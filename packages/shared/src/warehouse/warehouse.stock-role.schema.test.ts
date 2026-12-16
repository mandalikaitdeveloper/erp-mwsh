import { describe, expect, test } from "bun:test";
import {
    QueryWarehouseSchema,
    RequestWarehouseSchema,
    ResponseWarehouseSchema,
    validateWarehouseStockRole,
} from "./warehouse.schema.js";
import { WarehouseStockRole } from "../enums.js";

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const CreateWarehouse = RequestWarehouseSchema.superRefine(validateWarehouseStockRole);
const UpdateWarehouse = RequestWarehouseSchema.partial().superRefine(validateWarehouseStockRole);

describe("warehouse stock_role request", () => {
    test("accepts STANDARD, QC_INCOMING with RAW_MATERIAL, and an omitted role", () => {
        expect(CreateWarehouse.parse({ name: "Gudang QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }).stock_role)
            .toBe("QC_INCOMING");
        expect(CreateWarehouse.parse({ name: "Gudang FG", type: ["FINISH_GOODS"], stock_role: "STANDARD" }).stock_role)
            .toBe("STANDARD");
        expect(CreateWarehouse.parse({ name: "Gudang FG", type: ["FINISH_GOODS"] }).stock_role).toBeUndefined();
    });

    test("rejects QC_INCOMING without RAW_MATERIAL and an unknown role", () => {
        const result = CreateWarehouse.safeParse({ name: "Gudang QC", type: ["FINISH_GOODS"], stock_role: "QC_INCOMING" });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.path).toEqual(["stock_role"]);
        expect(ok(CreateWarehouse, { name: "Gudang QC", type: ["RAW_MATERIAL"], stock_role: "QUARANTINE" })).toBe(false);
    });

    test("a partial update keeps the base schema usable and applies the rule when both fields are sent", () => {
        expect(ok(UpdateWarehouse, { stock_role: "QC_INCOMING" })).toBe(true);
        expect(ok(UpdateWarehouse, { stock_role: "QC_INCOMING", type: ["FINISH_GOODS"] })).toBe(false);
        expect(ok(UpdateWarehouse, { stock_role: "QC_INCOMING", type: ["FINISH_GOODS", "RAW_MATERIAL"] })).toBe(true);
    });
});

describe("warehouse stock_role response and query", () => {
    const row = {
        slug: "gudang-qc",
        name: "Gudang QC",
        type: ["RAW_MATERIAL"],
        stock_role: "QC_INCOMING",
        opname_tolerance_pct: 0,
        address: null,
        latitude: null,
        longitude: null,
        updated_by: null,
        created_at: "2026-10-16T04:00:00.000Z",
        updated_at: "2026-10-16T04:00:00.000Z",
        deleted_at: null,
        main_kind: null,
    };

    test("response requires stock_role", () => {
        expect(ResponseWarehouseSchema.parse(row).stock_role).toBe("QC_INCOMING");
        const { stock_role: _role, ...withoutRole } = row;
        expect(ok(ResponseWarehouseSchema, withoutRole)).toBe(false);
    });

    test("response carries opname_tolerance_pct between 0 and 100 (BR24)", () => {
        expect(ResponseWarehouseSchema.parse({ ...row, opname_tolerance_pct: 2.5 }).opname_tolerance_pct).toBe(2.5);
        expect(ok(ResponseWarehouseSchema, { ...row, opname_tolerance_pct: 100.01 })).toBe(false);
        const { opname_tolerance_pct: _pct, ...withoutPct } = row;
        expect(ok(ResponseWarehouseSchema, withoutPct)).toBe(false);
    });

    test("the request does not take opname_tolerance_pct: only the tolerance endpoint changes it (AB9)", () => {
        expect("opname_tolerance_pct" in RequestWarehouseSchema.shape).toBe(false);
    });

    test("query filters by stock_role", () => {
        expect(QueryWarehouseSchema.parse({ stock_role: "STANDARD" }).stock_role).toBe("STANDARD");
        expect(ok(QueryWarehouseSchema, { stock_role: "QC" })).toBe(false);
    });
});

// Plan note N1: IN_TRANSIT is a system role. The query filter cannot select it; the request and
// response schemas keep the shared enum, and the service refuses IN_TRANSIT at runtime (T8).
describe("warehouse IN_TRANSIT role", () => {
    test("the query filter accepts STANDARD and QC_INCOMING only", () => {
        expect(QueryWarehouseSchema.parse({ stock_role: "QC_INCOMING" }).stock_role).toBe("QC_INCOMING");
        expect(ok(QueryWarehouseSchema, { stock_role: "IN_TRANSIT" })).toBe(false);
    });

    test("the shared enum holds IN_TRANSIT, so request and response schemas parse it", () => {
        expect([...WarehouseStockRole]).toEqual(["STANDARD", "QC_INCOMING", "IN_TRANSIT"]);
        expect(RequestWarehouseSchema.safeParse({ name: "Dalam Perjalanan", type: ["RAW_MATERIAL"], stock_role: "IN_TRANSIT" }).success).toBe(true);
        expect(ResponseWarehouseSchema.parse({
            slug: "dalam-perjalanan",
            name: "Dalam Perjalanan",
            type: [],
            stock_role: "IN_TRANSIT",
            opname_tolerance_pct: 0,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: null,
            created_at: "2026-11-21T04:00:00.000Z",
            updated_at: "2026-11-21T04:00:00.000Z",
            deleted_at: null,
            main_kind: null,
        }).stock_role).toBe("IN_TRANSIT");
    });
});
