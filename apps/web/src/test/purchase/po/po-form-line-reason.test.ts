import { describe, expect, it } from "vitest";
import { PurchaseOrderFormItemSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";
import { buildDefaultValues, defaultLine } from "@/features/purchase/po/components/form/po-editor-defaults";
import { ITEM_SHR10, UNIT_PCS } from "./fixtures";

const line = (manual_reason: string | null | undefined) => ({
    item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [], manual_reason,
});

// A cleared textarea holds "", and the payload already sends it as null; the form schema must not block that save.
describe("PO form line reason", () => {
    it.each([["empty text", ""], ["only spaces", "   "], ["null", null], ["missing", undefined]])("accepts %s as no reason", (_name, value) => {
        expect(PurchaseOrderFormItemSchema.safeParse(line(value)).success).toBe(true);
    });

    it("keeps the 500 character limit", () => {
        expect(PurchaseOrderFormItemSchema.safeParse(line("a".repeat(501))).success).toBe(false);
        expect(PurchaseOrderFormItemSchema.safeParse(line("a".repeat(500))).success).toBe(true);
    });

    it("sends a cleared reason as null", () => {
        const values = { ...buildDefaultValues(), supplier_slug: "sup-a", currency: "IDR" as const };
        values.items = [{ ...defaultLine(), item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", unit_price: "1", manual_reason: "" }];
        expect(toPurchaseOrderRequest(values, 1).items?.[0]?.manual_reason).toBeNull();
    });
});
