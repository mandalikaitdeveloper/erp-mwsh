import { describe, test, expect } from "bun:test";
import {
    RequestOutletSchema,
    QueryOutletSchema,
    ResponseOutletSchema,
} from "../../modules/application/outlet/outlet.schema.js";

describe("outlet.schema", () => {
    test("Request accepts valid payload with primary_warehouse_slug; code/phone optional; type defaults RETAIL", () => {
        const parsed = RequestOutletSchema.parse({
            name: "Pakuwon Mall Surabaya",
            primary_warehouse_slug: "wh-fg-jakarta",
        });
        expect(parsed.type).toBe("RETAIL");
        expect(parsed.code).toBeUndefined();
        expect(parsed.primary_warehouse_slug).toBe("wh-fg-jakarta");
    });

    test("Request rejects code containing spaces", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                code: "OUT PMS",
                primary_warehouse_slug: "wh-a",
            }),
        ).toThrow();
    });

    test("Request rejects a body with no primary_warehouse_slug", () => {
        expect(() => RequestOutletSchema.parse({ name: "Outlet X" })).toThrow("Gudang Pemasok Utama wajib diisi");
    });

    test("Request rejects a body that carries only the removed supply_warehouse_slugs", () => {
        expect(() =>
            RequestOutletSchema.parse({ name: "Outlet X", supply_warehouse_slugs: ["wh-a"] }),
        ).toThrow();
    });

    test("Request rejects latitude out of range", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                latitude: 200,
                primary_warehouse_slug: "wh-a",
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
