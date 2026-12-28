import { describe, expect, it } from "vitest";
import { PurchaseOrderFormItemSchema, PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";

const issueMessage = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }, path: string) =>
    result.error?.issues.find((entry) => entry.path.join(".") === path)?.message;

// The shared wire schema has `.min(1)` with no text, so Zod's English default would show. The form schema owns the UI text.
describe("PO form required field messages (Indonesian)", () => {
    // BR8 (T41) supersedes the old client messages: a draft save needs a supplier and an item, but the server answers 400 on that
    // field and the page keeps every typed value (AC10, AC26 in po-form-page.test.tsx). The form schema no longer blocks the save.
    it("an empty supplier is not a client issue; the server answers 400 on supplier_slug (BR8)", () => {
        const result = PurchaseOrderFormSchema.safeParse({ supplier_slug: "", po_date: "2026-11-23", items: [], supplier_currency: "IDR" });
        expect(result.success).toBe(true);
        expect(issueMessage(result, "supplier_slug")).toBeUndefined();
    });

    it("an empty item or unit is not a client issue; the server answers 400 on that row (BR8)", () => {
        const result = PurchaseOrderFormItemSchema.safeParse({ item_id: "", unit_id: 0, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] });
        expect(result.success).toBe(true);
    });

    it("keeps the 255 character limit and trims", () => {
        const base = { unit_id: 11, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] };
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, item_id: "a".repeat(256) }).success).toBe(false);
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, item_id: "   " }).data?.item_id).toBe("");
    });

    it("BR8: an empty quantity and an empty price pass; a given text keeps its decimal bound", () => {
        const base = { item_id: "00000000-0000-4000-8000-0000000000a1", unit_id: 11, manual_qty: "", master_unit_price: null, allocations: [] };
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, ordered_qty: "", unit_price: "" }).success).toBe(true);
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, ordered_qty: "1.234", unit_price: "" }).success).toBe(false);
    });

    it("BR7: one item twice in the same unit is a field error on the unit; in two units it passes", () => {
        const item = (unit_id: number) => ({ item_id: "00000000-0000-4000-8000-0000000000a1", unit_id, ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] });
        const header = { supplier_slug: "sup", po_date: "2026-11-23", currency: "IDR" as const, supplier_currency: "IDR" as const };
        const duplicate = PurchaseOrderFormSchema.safeParse({ ...header, items: [item(11), item(11)] });
        expect(issueMessage(duplicate, "items.1.unit_id")).toBe("Item dengan satuan yang sama tidak boleh duplikat dalam satu PO");
        expect(PurchaseOrderFormSchema.safeParse({ ...header, items: [item(11), item(12)] }).success).toBe(true);
    });
});
