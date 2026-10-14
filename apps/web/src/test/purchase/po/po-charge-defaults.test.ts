import { describe, expect, it } from "vitest";
import { applyChargeCategoryDefaults } from "@/features/purchase/po/po-charge-defaults";

const freight = { name: "Freight", default_charge_type: "FIXED" as const, default_percent_value: null };
const ppn = { name: "PPN Lokal 11%", default_charge_type: "PERCENT" as const, default_percent_value: 11 };
const plain = { name: "Lain-lain", default_charge_type: null, default_percent_value: null };

describe("applyChargeCategoryDefaults", () => {
    it("keeps a typed amount when the category default keeps the same type", () => {
        expect(applyChargeCategoryDefaults({ label: "Ongkir", charge_type: "FIXED", value: "250" }, freight)).toEqual({ label: "Ongkir", charge_type: "FIXED", value: "250" });
    });
    it("clears the value when the default switches the type", () => {
        expect(applyChargeCategoryDefaults({ label: "", charge_type: "PERCENT", value: "5" }, freight)).toEqual({ label: "Freight", charge_type: "FIXED", value: "" });
    });
    it("fills the default percent for a PERCENT category", () => {
        expect(applyChargeCategoryDefaults({ label: "", charge_type: "FIXED", value: "250" }, ppn)).toEqual({ label: "PPN Lokal 11%", charge_type: "PERCENT", value: "11" });
    });
    it("leaves type and value alone when the category has no default", () => {
        expect(applyChargeCategoryDefaults({ label: "  ", charge_type: "PERCENT", value: "3" }, plain)).toEqual({ label: "Lain-lain", charge_type: "PERCENT", value: "3" });
    });
});
