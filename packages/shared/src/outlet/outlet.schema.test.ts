import { describe, expect, test } from "bun:test";
import {
    RequestOutletSchema,
    UpdateOutletSchema,
    type RequestOutletDTO,
    type UpdateOutletDTO,
} from "./outlet.schema.js";

// Warehouse ux-flow slice 1 (BR23, BR8): "Tambah Outlet" names one primary Warehouse;
// "Ubah Outlet" has no supplier field. After N8 the create takes primary_warehouse_slug only.
const create = (value: unknown) => RequestOutletSchema.safeParse(value);

describe("RequestOutletSchema create (AC30)", () => {
    test("AC30: accepts primary_warehouse_slug alone and trims it", () => {
        const parsed: RequestOutletDTO = RequestOutletSchema.parse({ name: "Outlet O9", primary_warehouse_slug: " gfg-sby " });
        expect(parsed.primary_warehouse_slug).toBe("gfg-sby");
    });

    test("AC30: refuses a request with no Warehouse field with 422-level issues", () => {
        const result = create({ name: "Outlet O9" });
        expect(result.success).toBe(false);
        expect(result.error?.issues.length).toBeGreaterThan(0);
    });

    test("AC30: refuses a blank primary_warehouse_slug", () => {
        expect(create({ name: "Outlet O9", primary_warehouse_slug: "   " }).success).toBe(false);
    });

    test("AC30: refuses the removed supply_warehouse_slugs alone (N8, 422 at the route)", () => {
        expect(create({ name: "Outlet O9", supply_warehouse_slugs: ["gfg-sby"] }).success).toBe(false);
    });

    test("AC30: the removed supply_warehouse_slugs is stripped when primary_warehouse_slug is also sent", () => {
        const parsed: RequestOutletDTO = RequestOutletSchema.parse({
            name: "Outlet O9",
            primary_warehouse_slug: "gfg-sby",
            supply_warehouse_slugs: ["gfg-bdg"],
        });
        expect(parsed).not.toHaveProperty("supply_warehouse_slugs");
        expect(parsed.primary_warehouse_slug).toBe("gfg-sby");
    });

    test("SEC-9: refuses a primary slug of 256 characters", () => {
        expect(create({ name: "Outlet O9", primary_warehouse_slug: "a".repeat(256) }).success).toBe(false);
    });

    test("SEC-9: accepts a primary slug of 255 characters", () => {
        expect(create({ name: "Outlet O9", primary_warehouse_slug: "a".repeat(255) }).success).toBe(true);
    });
});

describe("RequestOutletSchema (additive lock)", () => {
    test("still requires primary_warehouse_slug and keeps .partial() usable", () => {
        expect(RequestOutletSchema.safeParse({ name: "Outlet O9" }).success).toBe(false);
        expect(RequestOutletSchema.partial().safeParse({ name: "Outlet O9" }).success).toBe(true);
    });
});

describe("UpdateOutletSchema (AC31)", () => {
    test("AC31: strips supply_warehouse_slugs and primary_warehouse_slug from an update", () => {
        const parsed: UpdateOutletDTO = UpdateOutletSchema.parse({
            name: "Outlet O2 baru",
            supply_warehouse_slugs: ["gfg-bdg"],
            primary_warehouse_slug: "gfg-bdg",
        });
        expect(parsed).toEqual({ name: "Outlet O2 baru" });
        expect("supply_warehouse_slugs" in parsed).toBe(false);
        expect("primary_warehouse_slug" in parsed).toBe(false);
    });

    test("AC31: every field is optional but a given field keeps its rule", () => {
        expect(UpdateOutletSchema.safeParse({}).success).toBe(true);
        expect(UpdateOutletSchema.safeParse({ name: "x" }).success).toBe(false);
        expect(UpdateOutletSchema.safeParse({ longitude: "106.8" }).success).toBe(false);
    });
});
