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

    it("an empty RM says Bahan baku wajib dipilih", () => {
        const result = PurchaseOrderFormItemSchema.safeParse({ rm_slug: "", ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] });
        expect(issueMessage(result, "rm_slug")).toBe("Bahan baku wajib dipilih");
    });

    it("keeps the 255 character limit and trims", () => {
        const base = { ordered_qty: "10", manual_qty: "0", unit_price: "1", master_unit_price: null, allocations: [] };
        expect(PurchaseOrderFormItemSchema.safeParse({ ...base, rm_slug: "a".repeat(256) }).success).toBe(false);
        expect(issueMessage(PurchaseOrderFormItemSchema.safeParse({ ...base, rm_slug: "   " }), "rm_slug")).toBe("Bahan baku wajib dipilih");
    });
});
