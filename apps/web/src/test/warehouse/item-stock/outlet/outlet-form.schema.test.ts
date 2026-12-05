import { expect, it } from "vitest";
import { OutletAdjustFormSchema, OutletConditionFormSchema, toOutletAdjustCommand, toOutletConditionCommand } from "@/features/warehouse/item-stock/outlet/outlet-form.schema";
import { ITEM_ID } from "./outlet-fixtures";

const adjust = { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: "-2", reason: "Hitung ulang" };
const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues.map((issue) => issue.message) ?? [];

it("adjust form converts a signed whole number text to the wire body without a key", () => {
    const values = OutletAdjustFormSchema.parse(adjust);
    expect(toOutletAdjustCommand(values)).toEqual({ item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -2, reason: "Hitung ulang" });
    expect(toOutletAdjustCommand(OutletAdjustFormSchema.parse({ ...adjust, qty: "+5" }))).toEqual({ item_id: ITEM_ID, outlet_slug: "otl-tp", qty: 5, reason: "Hitung ulang" });
});

it("adjust form has no notes field: the strict wire body refuses notes (ARC fix 1)", () => {
    expect(Object.keys(OutletAdjustFormSchema.shape)).not.toContain("notes");
    expect(OutletAdjustFormSchema.safeParse({ ...adjust, notes: "x" }).success).toBe(false);
});

it("adjust form refuses 0, a decimal, text, and a quantity above the limit with Indonesian messages (AC157)", () => {
    expect(messages(OutletAdjustFormSchema.safeParse({ ...adjust, qty: "0" }))).toContain("Qty tidak boleh 0");
    expect(messages(OutletAdjustFormSchema.safeParse({ ...adjust, qty: "1,5" }))).toContain("Qty FG harus bilangan bulat");
    expect(messages(OutletAdjustFormSchema.safeParse({ ...adjust, qty: "abc" }))).toContain("Qty harus berupa angka");
    expect(messages(OutletAdjustFormSchema.safeParse({ ...adjust, qty: "1e2" }))).toContain("Qty harus berupa angka");
    expect(messages(OutletAdjustFormSchema.safeParse({ ...adjust, qty: "99999999999" }))).toContain("Qty melebihi batas maksimum");
});

it("adjust form needs the outlet and a reason", () => {
    expect(OutletAdjustFormSchema.safeParse({ ...adjust, outlet_slug: "" }).success).toBe(false);
    expect(OutletAdjustFormSchema.safeParse({ ...adjust, reason: "" }).success).toBe(false);
});

const condition = { item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-01", qty: "2", reason: "Retur pelanggan", notes: undefined };

it("condition form has no condition field: the route fixes Good to Return", () => {
    const values = OutletConditionFormSchema.parse(condition);
    expect(toOutletConditionCommand(values)).toEqual({ item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-01", qty: 2, reason: "Retur pelanggan" });
    expect(Object.keys(OutletConditionFormSchema.shape)).not.toContain("from_condition");
    expect(Object.keys(OutletConditionFormSchema.shape)).not.toContain("to_condition");
});

it("condition form refuses 0, a decimal, and text", () => {
    expect(messages(OutletConditionFormSchema.safeParse({ ...condition, qty: "0" }))).toContain("Jumlah harus lebih dari 0");
    expect(messages(OutletConditionFormSchema.safeParse({ ...condition, qty: "1,5" }))).toContain("Jumlah harus bilangan bulat");
    expect(messages(OutletConditionFormSchema.safeParse({ ...condition, qty: "x" }))).toContain("Jumlah harus berupa angka");
});
