import { describe, expect, it } from "vitest";
import { ConditionFormSchema, toConditionCommand, isConditionDateDisabled } from "@/features/warehouse/item-stock/condition/condition-form.schema";

describe("condition form", () => {
    const values = { item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", move: "GOOD_RETURN" as const, qty: "2", reason: "Rusak", notes: "", file: null };
    it("converts a whole quantity and the move, and omits the file and key", () => {
        expect(ConditionFormSchema.safeParse(values).success).toBe(true);
        expect(toConditionCommand(values)).toEqual({ item_id: "item-1", location_slug: "warehouse", occurred_on: "2026-12-02", qty: 2, reason: "Rusak", notes: "", from_condition: "GOOD", to_condition: "RETURN" });
    });
    it("trims quantity and gives the location message", () => {
        expect(ConditionFormSchema.safeParse({ ...values, qty: " 2 " }).success).toBe(true);
        const result = ConditionFormSchema.safeParse({ ...values, location_slug: "" });
        expect(result.success ? null : result.error.issues[0].message).toBe("Pilih lokasi.");
    });
    it.each([
        ["abc", "Jumlah harus berupa angka"],
        ["1.5", "Jumlah harus bilangan bulat"],
        ["0", "Jumlah harus lebih dari 0"],
    ])("reports the quantity error for %s", (qty, message) => {
        const result = ConditionFormSchema.safeParse({ ...values, qty });
        expect(result.success ? null : result.error.issues[0].message).toBe(message);
    });
});

describe("condition date bounds", () => {
    it.each([
        [new Date(2026, 5, 1), false],
        [new Date(2026, 11, 2), false],
        [new Date(2026, 4, 31), true],
        [new Date(2026, 11, 3), true],
    ])("checks %s against the six-month window", (date, disabled) => {
        expect(isConditionDateDisabled(date, "2026-12-02")).toBe(disabled);
    });
});
