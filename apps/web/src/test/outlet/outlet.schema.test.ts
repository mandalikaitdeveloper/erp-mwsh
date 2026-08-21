import { describe, expect, it } from "vitest";
import {
    RequestOutletSchema,
    QueryOutletSchema,
    ResponseOutletSchema,
} from "@erp/shared/outlet/outlet.schema";

const base = { name: "Toko Kuta", supply_warehouse_slugs: ["gudang-fg"] };

describe("RequestOutletSchema — supply route (mandatory, ordered, unique)", () => {
    it("accepts a minimal valid outlet and defaults type to RETAIL", () => {
        const parsed = RequestOutletSchema.parse(base);
        expect(parsed.type).toBe("RETAIL");
        expect(parsed.supply_warehouse_slugs).toEqual(["gudang-fg"]);
    });

    it("rejects an empty supply list (outlet must have >= 1 FG warehouse)", () => {
        expect(() => RequestOutletSchema.parse({ ...base, supply_warehouse_slugs: [] })).toThrow();
    });

    it("rejects duplicate supply warehouses", () => {
        expect(() =>
            RequestOutletSchema.parse({ ...base, supply_warehouse_slugs: ["a", "a"] }),
        ).toThrow();
    });

    it("rejects more than 20 supply warehouses", () => {
        const many = Array.from({ length: 21 }, (_, i) => `gudang-${i}`);
        expect(() => RequestOutletSchema.parse({ ...base, supply_warehouse_slugs: many })).toThrow();
    });

    it("preserves supply order (order is the priority the BE persists)", () => {
        const parsed = RequestOutletSchema.parse({
            ...base,
            supply_warehouse_slugs: ["gudang-c", "gudang-a", "gudang-b"],
        });
        expect(parsed.supply_warehouse_slugs).toEqual(["gudang-c", "gudang-a", "gudang-b"]);
    });
});

describe("RequestOutletSchema — fields", () => {
    it("rejects a name shorter than 2 characters", () => {
        expect(() => RequestOutletSchema.parse({ ...base, name: "A" })).toThrow();
    });

    it("normalizes a blank code to null so the BE auto-generates OUT-XXX", () => {
        expect(RequestOutletSchema.parse({ ...base, code: "" }).code).toBeNull();
    });

    it("rejects a code containing whitespace", () => {
        expect(() => RequestOutletSchema.parse({ ...base, code: "OUT 01" })).toThrow();
    });

    it("normalizes blank phone/address to null", () => {
        const parsed = RequestOutletSchema.parse({ ...base, phone: "  ", address: "" });
        expect(parsed.phone).toBeNull();
        expect(parsed.address).toBeNull();
    });

    it("accepts null latitude/longitude for blank optional form fields", () => {
        const parsed = RequestOutletSchema.parse({ ...base, latitude: null, longitude: null });
        expect(parsed.latitude).toBeNull();
        expect(parsed.longitude).toBeNull();
    });

    it("keeps an explicit 0 latitude as 0", () => {
        expect(RequestOutletSchema.parse({ ...base, latitude: 0 }).latitude).toBe(0);
    });

    it("rejects numeric-string coordinates at the Request JSON boundary", () => {
        expect(RequestOutletSchema.safeParse({ ...base, latitude: "0" }).success).toBe(false);
    });

    it("rejects out-of-range coordinates", () => {
        expect(() => RequestOutletSchema.parse({ ...base, latitude: 91 })).toThrow();
        expect(() => RequestOutletSchema.parse({ ...base, longitude: 181 })).toThrow();
    });
});

describe("QueryOutletSchema", () => {
    it("parses the trash string 'true' as a boolean", () => {
        expect(QueryOutletSchema.parse({ trash: "true" }).trash).toBe(true);
        expect(QueryOutletSchema.parse({ trash: "false" }).trash).toBe(false);
    });

    it("parses numeric page/take strings", () => {
        const parsed = QueryOutletSchema.parse({ page: "3", take: "50" });
        expect(parsed.page).toBe(3);
        expect(parsed.take).toBe(50);
    });

    it("accepts the BE sort keys and rejects unknown ones", () => {
        expect(QueryOutletSchema.parse({ sortBy: "code" }).sortBy).toBe("code");
        expect(QueryOutletSchema.parse({ sortBy: "type" }).sortBy).toBe("type");
        expect(() => QueryOutletSchema.parse({ sortBy: "phone" })).toThrow();
    });

    it("accepts a type filter", () => {
        expect(QueryOutletSchema.parse({ type: "POPUP" }).type).toBe("POPUP");
    });
});

describe("ResponseOutletSchema", () => {
    it("parses a full BE row incl. the priority-sorted supplies", () => {
        const parsed = ResponseOutletSchema.parse({
            slug: "toko-kuta",
            code: "OUT-TK",
            name: "Toko Kuta",
            type: "RETAIL",
            phone: null,
            address: null,
            latitude: -8.7231,
            longitude: 115.1751,
            updated_by: "dev@test.com",
            created_at: "2026-07-08T00:00:00.000Z",
            updated_at: "2026-07-08T00:00:00.000Z",
            deleted_at: null,
            supplies: [
                { warehouse_slug: "gudang-a", name: "Gudang A", priority: 1 },
                { warehouse_slug: "gudang-b", name: "Gudang B", priority: 2 },
            ],
        });
        expect(parsed.created_at).toBeInstanceOf(Date);
        expect(parsed.supplies.map((s) => s.priority)).toEqual([1, 2]);
    });
});
