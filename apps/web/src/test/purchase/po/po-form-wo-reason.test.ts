import { describe, expect, it } from "vitest";
import { PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { ITEM_SHR10, UNIT_PCS } from "./fixtures";

// wo-single-approval BR6: a WO line whose quantity differs from the open WO quantity needs one reason,
// `manual_reason`, which the server gate checks. The server asks `override_reason` only for a price
// override (po.service.ts), so the form must not ask it for a quantity difference (UIT 2026-11-02).
const line = (overrides: Record<string, unknown> = {}) => ({
    item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "80", manual_qty: "10", unit_price: "1000", master_unit_price: "1000",
    allocations: [{ work_order_id: 1, allocated_qty: "70" }], sync_master_price: false,
    manual_reason: "Sisa stok gudang kurang", override_reason: "", ...overrides,
});
const form = (item: ReturnType<typeof line>) => ({
    supplier_slug: "sup", po_date: "2026-11-02",
    currency: "IDR" as const, supplier_currency: "IDR" as const, items: [item],
});
const overrideIssue = (item: ReturnType<typeof line>) =>
    PurchaseOrderFormSchema.safeParse(form(item)).error?.issues.find((issue) => issue.path.join(".") === "items.0.override_reason");

describe("WO line reasons (BR6)", () => {
    it("a quantity above the allocation with the master price needs no override reason", () => {
        // The whole form parses: no other rule (for example on ordered_qty) rejects it in place of the old one.
        const result = PurchaseOrderFormSchema.safeParse(form(line()));
        expect(result.error?.issues ?? []).toEqual([]);
        expect(result.success).toBe(true);
    });

    // Hotfix 2026-11-04 (user decision): override_reason and the destination warehouse are temporarily optional.
    it("a price override no longer needs the override reason", () => {
        expect(overrideIssue(line({ unit_price: "1200" }))).toBeUndefined();
    });
});
