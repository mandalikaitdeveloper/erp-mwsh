import { describe, expect, it } from "vitest";
import { PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";

const base = {
    supplier_slug: "sup", destination_warehouse_slug: "wh", po_date: "2026-10-13",
    currency: "USD" as const, supplier_currency: "IDR" as const, exchange_rate: "16000", exchange_rate_date: "2026-10-13",
    items: [{ rm_slug: "rm-1", ordered_qty: "1", manual_qty: "1", unit_price: "0.07", master_unit_price: "1000", allocations: [], sync_master_price: false, override_reason: "" }],
};

describe("draft currency rules", () => {
    // Hotfix 2026-11-04 (user decision): override_reason and the destination warehouse are temporarily optional.
    it("accepts a line without override_reason when the PO currency differs from the supplier", () => {
        const result = PurchaseOrderFormSchema.safeParse({ ...base, items: [{ ...base.items[0], master_unit_price: null }] });
        expect(result.error?.issues.find((i) => i.path.join(".") === "items.0.override_reason")).toBeUndefined();
    });
    it("rejects sync_master_price when currencies differ", () => {
        const result = PurchaseOrderFormSchema.safeParse({ ...base, items: [{ ...base.items[0], override_reason: "USD", sync_master_price: true }] });
        expect(result.error?.issues.map((i) => i.path.join("."))).toContain("items.0.sync_master_price");
    });
    it("passes with reasons and no sync", () => {
        expect(PurchaseOrderFormSchema.safeParse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }] }).success).toBe(true);
    });
    it("never sends supplier_currency on the wire", () => {
        const parsed = PurchaseOrderFormSchema.parse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }] });
        expect(toPurchaseOrderRequest(parsed)).not.toHaveProperty("supplier_currency");
        expect(toPurchaseOrderRequest(parsed)).toMatchObject({ currency: "USD" });
    });
    it("sends category_slug on every charge", () => {
        const parsed = PurchaseOrderFormSchema.parse({ ...base, items: [{ ...base.items[0], override_reason: "Harga USD" }], charges: [{ label: "Freight", charge_type: "FIXED", percent_value: "", fixed_amount: "10", category_slug: "freight" }] });
        expect(toPurchaseOrderRequest(parsed).charges).toEqual([{ label: "Freight", charge_type: "FIXED", fixed_amount: 10, category_slug: "freight" }]);
    });
});
