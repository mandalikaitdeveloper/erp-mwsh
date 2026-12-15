import { describe, test, expect } from "bun:test";
import {
    RequestWarehouseSchema,
    QueryWarehouseSchema,
    ResponseWarehouseSchema,
} from "../../modules/application/warehouse/warehouse.schema.js";

describe("warehouse.schema", () => {
    test("Request accepts valid payload with type array", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang Jakarta",
            type: ["RAW_MATERIAL"],
        });
        expect(parsed.type).toEqual(["RAW_MATERIAL"]);
        expect(parsed.address).toBeUndefined();
    });

    test("Request rejects empty type array", () => {
        expect(() => RequestWarehouseSchema.parse({ name: "X ok", type: [] })).toThrow();
    });

    test("Request rejects name shorter than 2 chars", () => {
        expect(() => RequestWarehouseSchema.parse({ name: "a", type: ["FINISH_GOODS"] })).toThrow();
    });

    test("Request rejects latitude out of range", () => {
        expect(() =>
            RequestWarehouseSchema.parse({ name: "Ok name", type: ["FINISH_GOODS"], latitude: 200 }),
        ).toThrow();
    });

    test("Query coerces page/take and defaults sort", () => {
        const q = QueryWarehouseSchema.parse({ page: "2", take: "50" });
        expect(q.page).toBe(2);
        expect(q.take).toBe(50);
        expect(q.sortBy).toBe("updated_at");
        expect(q.sortOrder).toBe("desc");
    });

    test("Response parses a full row", () => {
        const ok = ResponseWarehouseSchema.safeParse({
            slug: "gudang-jakarta",
            name: "Gudang Jakarta",
            type: ["RAW_MATERIAL", "FINISH_GOODS"],
            stock_role: "STANDARD",
            main_kind: null,
            opname_tolerance_pct: 0,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: "a@b.c",
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            outlets: [],
        });
        expect(ok.success).toBe(true);
    });

    test("Response carries the main mark: null or a Warehouse type (N5)", () => {
        const row = {
            slug: "gudang-jakarta", name: "Gudang Jakarta", type: ["RAW_MATERIAL"], stock_role: "STANDARD", opname_tolerance_pct: 0,
            address: null, latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
        };
        expect(ResponseWarehouseSchema.parse({ ...row, main_kind: "RAW_MATERIAL" }).main_kind).toBe("RAW_MATERIAL");
        expect(ResponseWarehouseSchema.parse({ ...row, main_kind: null }).main_kind).toBeNull();
        expect(ResponseWarehouseSchema.safeParse({ ...row, main_kind: "SEMI_FINISH" }).success).toBe(false);
    });

    test("Response does not require outlets field (optional)", () => {
        const missing = ResponseWarehouseSchema.safeParse({
            slug: "gudang-x",
            name: "Gudang X",
            type: ["FINISH_GOODS"],
            stock_role: "STANDARD",
            main_kind: null,
            opname_tolerance_pct: 0,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: null,
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
        });
        expect(missing.success).toBe(true);
        expect(missing.data!.outlets).toBeUndefined();
    });

    test("Response rejects a row without opname_tolerance_pct", () => {
        const missing = ResponseWarehouseSchema.safeParse({
            slug: "gudang-x", name: "Gudang X", type: ["FINISH_GOODS"], stock_role: "STANDARD", address: null, latitude: null,
            longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
        });
        expect(missing.success).toBe(false);
    });

    test("Response rejects a row without stock_role", () => {
        const row = {
            slug: "gudang-x", name: "Gudang X", type: ["FINISH_GOODS"], address: null, latitude: null,
            longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
        };
        expect(ResponseWarehouseSchema.safeParse(row).success).toBe(false);
    });
});

