import { describe, expect, it } from "vitest";
import { RejectFormSchema, toRejectCommand } from "@/features/warehouse/item-stock/reject/reject-form.schema";

describe("reject form", () => {
    const values = { item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", qty: "2", reason: "Rusak", notes: "", file: null };
    it("converts a whole quantity and omits the file and key", () => {
        expect(RejectFormSchema.safeParse(values).success).toBe(true);
        expect(toRejectCommand(values)).toEqual({ item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", qty: 2, reason: "Rusak", notes: "" });
    });
    it("rejects fractional or invalid quantities", () => {
        expect(RejectFormSchema.safeParse({ ...values, qty: "1.5" }).success).toBe(false);
        expect(RejectFormSchema.safeParse({ ...values, qty: "0" }).success).toBe(false);
    });
});
