import { describe, expect, it } from "vitest";
import { PurchaseOrderFormItemSchema, PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";

const issueMessage = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }, path: string) =>
    result.error?.issues.find((entry) => entry.path.join(".") === path)?.message;

// The shared wire schema has `.min(1)` with no text, so Zod's English default would show. The form schema owns the UI text.
describe("PO form required field messages (Indonesian)", () => {
    it("an empty supplier says Supplier wajib dipilih", () => {
        const result = PurchaseOrderFormSchema.safeParse({ supplier_slug: "", po_date: "2026-11-23", items: [], supplier_currency: "IDR" });
        expect(issueMessage(result, "supplier_slug")).toBe("Supplier wajib dipilih");
    });

    it("an empty item says Item wajib dipilih, and no unit says Satuan wajib dipilih", () => {
        const result = PurchaseOrderFormItemSchema.safeParse({ item_id: "", unit_id: 0, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] });
        expect(issueMessage(result, "item_id")).toBe("Item wajib dipilih");
        expect(issueMessage(result, "unit_id")).toBe("Satuan wajib dipilih");
    });

    it("keeps the 255 character limit and trims", () => {
        const base = { unit_id: 11, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] };
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, item_id: "a".repeat(256) }).success).toBe(false);
        expect(issueMessage(PurchaseOrderFormItemSchema.safeParse({ ...base, item_id: "   " }), "item_id")).toBe("Item wajib dipilih");
    });

    it("BR7: one item twice in the same unit is a field error on the unit; in two units it passes", () => {
        const item = (unit_id: number) => ({ item_id: "00000000-0000-4000-8000-0000000000a1", unit_id, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] });
        const header = { supplier_slug: "sup", po_date: "2026-11-23", currency: "IDR" as const, supplier_currency: "IDR" as const };
        const duplicate = PurchaseOrderFormSchema.safeParse({ ...header, items: [item(11), item(11)] });
        expect(issueMessage(duplicate, "items.1.unit_id")).toBe("Item dengan satuan yang sama tidak boleh duplikat dalam satu PO");
        expect(PurchaseOrderFormSchema.safeParse({ ...header, items: [item(11), item(12)] }).success).toBe(true);
    });
});
