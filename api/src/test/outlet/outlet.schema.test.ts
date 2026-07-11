import { describe, test, expect } from "bun:test";
import {
    RequestOutletSchema,
    QueryOutletSchema,
    ResponseOutletSchema,
} from "../../modules/application/outlet/outlet.schema.js";

describe("outlet.schema", () => {
    test("Request accepts valid payload; code/phone optional; type defaults RETAIL", () => {
        const parsed = RequestOutletSchema.parse({
            name: "Pakuwon Mall Surabaya",
            supply_warehouse_slugs: ["wh-fg-jakarta"],
        });
        expect(parsed.type).toBe("RETAIL");
        expect(parsed.code).toBeUndefined();
        expect(parsed.supply_warehouse_slugs).toEqual(["wh-fg-jakarta"]);
    });

    test("Request rejects code containing spaces", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                code: "OUT PMS",
                supply_warehouse_slugs: ["wh-a"],
            }),
        ).toThrow();
    });

    test("Request rejects empty supply array", () => {
        expect(() =>
            RequestOutletSchema.parse({ name: "Outlet X", supply_warehouse_slugs: [] }),
        ).toThrow("minimal 1 warehouse FG");
    });

    test("Request rejects duplicate supply slugs", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                supply_warehouse_slugs: ["wh-a", "wh-a"],
            }),
        ).toThrow("duplikat");
    });

    test("Request rejects more than 20 supply slugs", () => {
        const slugs = Array.from({ length: 21 }, (_, i) => `wh-${i}`);
        expect(() =>
            RequestOutletSchema.parse({ name: "Outlet X", supply_warehouse_slugs: slugs }),
        ).toThrow("Maksimal 20");
    });

    test("Request rejects latitude out of range", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                latitude: 200,
                supply_warehouse_slugs: ["wh-a"],
            }),
        ).toThrow();
    });

    test("Query coerces page/take, defaults sort, accepts type filter", () => {
        const q = QueryOutletSchema.parse({ page: "2", take: "50", type: "ONLINE" });
        expect(q.page).toBe(2);
        expect(q.take).toBe(50);
        expect(q.sortBy).toBe("updated_at");
        expect(q.sortOrder).toBe("desc");
        expect(q.type).toBe("ONLINE");
    });

    test("Response parses a full row with supplies", () => {
        const ok = ResponseOutletSchema.safeParse({
            slug: "pakuwon-mall-surabaya",
            code: "OUT-PMS",
            name: "Pakuwon Mall Surabaya",
            type: "RETAIL",
            phone: null,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: "a@b.c",
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            supplies: [{ warehouse_slug: "wh-fg-jakarta", name: "WH FG Jakarta", priority: 1 }],
        });
        expect(ok.success).toBe(true);
    });
});
