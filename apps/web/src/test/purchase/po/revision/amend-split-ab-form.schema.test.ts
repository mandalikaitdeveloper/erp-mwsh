import { describe, expect, it } from "vitest";
import { AmendSplitAbFormSchema, toAmendSplitAbRequest } from "@/features/purchase/po/revision/amend-split-ab-form.schema";

const valid = {
    expected_version: 4,
    reason: "Pecah pengiriman",
    split_lines: [{ item_slug: "poi-1", quantity: "4000" }],
    split_charges: [{ charge_slug: "poc-1", mode: "KEEP_ON_A" as const }],
    terms_b: { mode: "COPY_PATTERN" as const },
};

// BR24, BR28 (L397): the form schema extends the base of the contract; the quantity stays text until the converter.
describe("AmendSplitAbFormSchema", () => {
    it("accepts a valid form", () => {
        expect(AmendSplitAbFormSchema.safeParse(valid).success).toBe(true);
    });
    it("needs a reason", () => {
        const result = AmendSplitAbFormSchema.safeParse({ ...valid, reason: "  " });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Catatan amend wajib diisi");
    });
    it("needs one line for PO B", () => {
        const result = AmendSplitAbFormSchema.safeParse({ ...valid, split_lines: [] });
        expect(result.error?.issues[0]?.message).toBe("Pilih minimal 1 baris untuk PO B");
    });
    it("refuses a repeated item with a message at the repeated row", () => {
        const result = AmendSplitAbFormSchema.safeParse({ ...valid, split_lines: [{ item_slug: "poi-1", quantity: "1" }, { item_slug: "poi-2", quantity: "2" }, { item_slug: "poi-1", quantity: "3" }] });
        expect(result.success).toBe(false);
        const issue = result.error?.issues.find((entry) => entry.message === "Item tidak boleh dipilih dua kali");
        expect(issue?.path).toEqual(["split_lines", 2, "item_slug"]);
    });
    it("converter throws for a repeated item", () => {
        expect(() => toAmendSplitAbRequest({ ...valid, split_lines: [{ item_slug: "poi-1", quantity: "1" }, { item_slug: "poi-1", quantity: "2" }] })).toThrow();
    });
    it.each([["0"], ["-1"], ["abc"], [""]])("refuses the quantity %j", (quantity) => {
        expect(AmendSplitAbFormSchema.safeParse({ ...valid, split_lines: [{ item_slug: "poi-1", quantity }] }).success).toBe(false);
    });
    it("refuses a quantity with three decimals", () => {
        const result = AmendSplitAbFormSchema.safeParse({ ...valid, split_lines: [{ item_slug: "poi-1", quantity: "1.234" }] });
        expect(result.error?.issues[0]?.message).toBe("Maksimal 2 angka desimal");
    });
    it("refuses a repeated charge", () => {
        const charge = { charge_slug: "poc-1", mode: "DIVIDE" as const };
        expect(AmendSplitAbFormSchema.safeParse({ ...valid, split_charges: [charge, charge] }).success).toBe(false);
    });
    it("refuses an unknown charge mode", () => {
        expect(AmendSplitAbFormSchema.safeParse({ ...valid, split_charges: [{ charge_slug: "poc-1", mode: "SPLIT" }] }).success).toBe(false);
    });
    it("refuses a field outside the split form", () => {
        expect(AmendSplitAbFormSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    });
});

describe("toAmendSplitAbRequest", () => {
    it("converts the quantity text to a number and keeps the other fields", () => {
        expect(toAmendSplitAbRequest({ ...valid, reason: " Pecah ", split_lines: [{ item_slug: "poi-1", quantity: "12,5" }] })).toEqual({
            expected_version: 4, reason: "Pecah",
            split_lines: [{ item_slug: "poi-1", quantity: 12.5 }],
            split_charges: [{ charge_slug: "poc-1", mode: "KEEP_ON_A" }],
            terms_b: { mode: "COPY_PATTERN" },
        });
    });
    it("omits split_charges when the list is empty", () => {
        expect(toAmendSplitAbRequest({ ...valid, split_charges: [] })).not.toHaveProperty("split_charges");
    });
});
