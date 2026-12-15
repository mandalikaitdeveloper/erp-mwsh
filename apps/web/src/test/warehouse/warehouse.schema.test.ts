import { describe, expect, it } from "vitest";
import {
    RequestWarehouseSchema,
    QueryWarehouseSchema,
    ResponseWarehouseSchema,
} from "@erp/shared/warehouse/warehouse.schema";
import { WarehouseSupplyFormSchema } from "@/features/warehouse/warehouse.schema";

describe("RequestWarehouseSchema", () => {
    it("accepts a minimal valid warehouse (name + one type)", () => {
        const parsed = RequestWarehouseSchema.parse({ name: "Gudang A", type: ["FINISH_GOODS"] });
        expect(parsed.type).toEqual(["FINISH_GOODS"]);
    });

    it("accepts both types (a warehouse can serve FG and RM)", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang Multi",
            type: ["FINISH_GOODS", "RAW_MATERIAL"],
        });
        expect(parsed.type).toHaveLength(2);
    });

    it("rejects an empty type array", () => {
        expect(() => RequestWarehouseSchema.parse({ name: "Gudang A", type: [] })).toThrow();
    });

    it("rejects a name shorter than 2 characters", () => {
        expect(() => RequestWarehouseSchema.parse({ name: "A", type: ["RAW_MATERIAL"] })).toThrow();
    });

    it("normalizes a blank address to null (never persists an empty string)", () => {
        const parsed = RequestWarehouseSchema.parse({ name: "Gudang A", type: ["RAW_MATERIAL"], address: "   " });
        expect(parsed.address).toBeNull();
    });

    it("accepts null latitude/longitude for blank optional form fields", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang A",
            type: ["RAW_MATERIAL"],
            latitude: null,
            longitude: null,
        });
        expect(parsed.latitude).toBeNull();
        expect(parsed.longitude).toBeNull();
    });

    it("keeps an explicit 0 latitude as 0 (does not treat it as blank)", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang A",
            type: ["RAW_MATERIAL"],
            latitude: 0,
        });
        expect(parsed.latitude).toBe(0);
    });

    it("rejects numeric-string latitude at the Request JSON boundary", () => {
        const parsed = RequestWarehouseSchema.safeParse({
            name: "Gudang A",
            type: ["RAW_MATERIAL"],
            latitude: "-6.2088",
        });
        expect(parsed.success).toBe(false);
    });

    it("rejects out-of-range coordinates", () => {
        expect(() =>
            RequestWarehouseSchema.parse({ name: "Gudang A", type: ["RAW_MATERIAL"], latitude: 91 }),
        ).toThrow();
        expect(() =>
            RequestWarehouseSchema.parse({ name: "Gudang A", type: ["RAW_MATERIAL"], longitude: 181 }),
        ).toThrow();
    });
});

describe("QueryWarehouseSchema", () => {
    it("parses the trash string 'true' as a boolean", () => {
        expect(QueryWarehouseSchema.parse({ trash: "true" }).trash).toBe(true);
        expect(QueryWarehouseSchema.parse({ trash: "false" }).trash).toBe(false);
    });

    it("parses numeric page/take strings", () => {
        const parsed = QueryWarehouseSchema.parse({ page: "2", take: "50" });
        expect(parsed.page).toBe(2);
        expect(parsed.take).toBe(50);
    });

    it("rejects an unknown sortBy key (BE supports name|created_at|updated_at)", () => {
        expect(() => QueryWarehouseSchema.parse({ sortBy: "code" })).toThrow();
    });

    it("accepts a single-value type filter", () => {
        expect(QueryWarehouseSchema.parse({ type: "FINISH_GOODS" }).type).toBe("FINISH_GOODS");
    });
});

describe("ResponseWarehouseSchema", () => {
    it("parses a full BE row and converts ISO date strings", () => {
        const parsed = ResponseWarehouseSchema.parse({
            slug: "gudang-pusat",
            name: "Gudang Pusat",
            type: ["FINISH_GOODS", "RAW_MATERIAL"],
            stock_role: "STANDARD",
            opname_tolerance_pct: 0,
            address: null,
            latitude: -6.2,
            longitude: 106.8,
            updated_by: "dev@test.com",
            created_at: "2026-07-07T00:00:00.000Z",
            updated_at: "2026-07-07T00:00:00.000Z",
            deleted_at: null,
            main_kind: null,
        });
        expect(parsed.created_at).toBeInstanceOf(Date);
        expect(parsed.type).toEqual(["FINISH_GOODS", "RAW_MATERIAL"]);
        expect(parsed.opname_tolerance_pct).toBe(0);
    });
});

describe("WarehouseSupplyFormSchema", () => {
    it("keeps only the supplies_to direction; supplied_from is read only (BR7)", () => {
        const parsed = WarehouseSupplyFormSchema.parse({ supplied_from_warehouse_slugs: ["warehouse-a"], supplies_to_warehouse_slugs: ["warehouse-b"] });
        expect(parsed).toEqual({ supplies_to_warehouse_slugs: ["warehouse-b"] });
    });

    it("keeps the shared unique and maximum slug rules for the Gudang yang Dipasok field", () => {
        expect(WarehouseSupplyFormSchema.safeParse({ supplies_to_warehouse_slugs: ["  warehouse-a  "] }).success).toBe(true);
        expect(WarehouseSupplyFormSchema.safeParse({ supplies_to_warehouse_slugs: ["warehouse-a", "warehouse-a"] }).success).toBe(false);
        expect(WarehouseSupplyFormSchema.safeParse({ supplies_to_warehouse_slugs: Array.from({ length: 51 }, (_, index) => `warehouse-${index}`) }).success).toBe(false);
    });
});
