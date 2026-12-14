import { describe, expect, it } from "vitest";
import { PurchaseOrderFormItemSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { ITEM_SHR10, UNIT_PCS } from "./fixtures";

const line = (overrides: Record<string, string | null>) => ({
    item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", manual_qty: "10", unit_price: "1", master_unit_price: null, allocations: [], ...overrides,
});
const issue = (overrides: Record<string, string | null>, path: string) =>
    PurchaseOrderFormItemSchema.safeParse(line(overrides)).error?.issues.find((entry) => entry.path.join(".") === path)?.message;

describe("PO form line precision", () => {
    it("accepts a 4-decimal unit price and master price", () => {
        expect(PurchaseOrderFormItemSchema.safeParse(line({ unit_price: "0.0035", master_unit_price: "0.0035" })).success).toBe(true);
    });
    it("rejects a 5th price decimal", () => {
        expect(issue({ unit_price: "0.00351" }, "unit_price")).toBe("Maksimal 4 angka desimal");
        expect(issue({ master_unit_price: "0.00351" }, "master_unit_price")).toBe("Maksimal 4 angka desimal");
    });
    it("keeps quantities at 2 decimals", () => {
        expect(issue({ ordered_qty: "1.234" }, "ordered_qty")).toBe("Maksimal 2 angka desimal");
    });
});
