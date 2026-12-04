import { describe, expect, it } from "vitest";
import { RejectFormSchema, toRejectCommand, isRejectDateDisabled } from "@/features/warehouse/item-stock/reject/reject-form.schema";

describe("reject form", () => {
    const values = { item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", qty: "2", reason: "Rusak", notes: "", file: null };
    it("converts a whole quantity and omits the file and key", () => {
        expect(RejectFormSchema.safeParse(values).success).toBe(true);
        expect(toRejectCommand(values)).toEqual({ item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", qty: 2, reason: "Rusak", notes: "" });
    });
    it("trims quantity and gives the location message", () => {
        expect(RejectFormSchema.safeParse({ ...values, qty: " 2 " }).success).toBe(true);
        const result = RejectFormSchema.safeParse({ ...values, location_slug: "" });
        expect(result.success ? null : result.error.issues[0].message).toBe("Pilih lokasi.");
    });
    it.each([
        ["abc", "Jumlah harus berupa angka"],
        ["1.5", "Jumlah harus bilangan bulat"],
        ["0", "Jumlah harus lebih dari 0"],
        ["1000000001", "Too big: expected number to be <=1000000000"],
    ])("reports the quantity error for %s", (qty, message) => {
        const result = RejectFormSchema.safeParse({ ...values, qty });
        expect(result.success ? null : result.error.issues[0].message).toBe(message);
    });
});

describe("reject date bounds", () => {
    it.each([
        [new Date(2026, 5, 1), false],
        [new Date(2026, 11, 2), false],
        [new Date(2026, 4, 31), true],
        [new Date(2026, 11, 3), true],
    ])("checks %s against the six-month window", (date, disabled) => {
        expect(isRejectDateDisabled(date, "2026-12-02")).toBe(disabled);
    });
});
