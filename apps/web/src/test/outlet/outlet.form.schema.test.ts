import { describe, expect, it } from "vitest";
import {
    OutletCreateFormSchema,
    OutletUpdateFormSchema,
} from "@/features/outlet/outlet.schema";

const createBase = {
    code: "",
    name: "Outlet O9",
    type: "RETAIL",
    phone: "",
    address: "",
    latitude: null,
    longitude: null,
};

describe("OutletCreateFormSchema — Tambah Outlet (BR23)", () => {
    it("AC30: accepts one primary_warehouse_slug and returns no supply list", () => {
        const parsed = OutletCreateFormSchema.parse({ ...createBase, primary_warehouse_slug: "gfg-sby" });

        expect(parsed.primary_warehouse_slug).toBe("gfg-sby");
        expect(parsed).not.toHaveProperty("supply_warehouse_slugs");
    });

    it("AC30: strips a supply list that a caller still passes", () => {
        const parsed = OutletCreateFormSchema.parse({
            ...createBase,
            primary_warehouse_slug: "gfg-sby",
            supply_warehouse_slugs: ["gfg-bdg"],
        });

        expect(parsed).not.toHaveProperty("supply_warehouse_slugs");
    });

    it("AC30: requires the Gudang Pemasok Utama with the Indonesian message", () => {
        const result = OutletCreateFormSchema.safeParse({ ...createBase, primary_warehouse_slug: "" });

        expect(result.success).toBe(false);
        expect(result.error?.issues.find((issue) => issue.path[0] === "primary_warehouse_slug")?.message)
            .toBe("Gudang Pemasok Utama wajib diisi");
    });
});

describe("OutletUpdateFormSchema — Ubah Outlet (BR23)", () => {
    it("AC31: has no supplier field and drops supplier keys from the body", () => {
        const parsed = OutletUpdateFormSchema.parse({
            name: "Outlet O2 Baru",
            supply_warehouse_slugs: ["gfg-bdg"],
            primary_warehouse_slug: "gfg-bali",
        });

        expect(parsed).toEqual({ name: "Outlet O2 Baru" });
    });

    it("AC31: keeps the outlet name required on save", () => {
        const result = OutletUpdateFormSchema.safeParse({ name: "" });

        expect(result.success).toBe(false);
    });
});
