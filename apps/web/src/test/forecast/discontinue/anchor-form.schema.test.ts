import { describe, expect, it } from "vitest";
import { AnchorFormSchema, formatAnchorQuantity, parseAnchorQuantity, toAnchorRequest, type AnchorFormValues } from "@/features/forecast/discontinue/anchor-form.schema";

const FG_ITEM_ID = "0b5f6a7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
const ANCHOR_ITEM_ID = "1c6a7b8f-2d3e-4f40-9b0c-1d2e3f4a5b6c";
const values: AnchorFormValues = { fg_item_id: FG_ITEM_ID, month: 11, year: 2026, anchor_item_id: ANCHOR_ITEM_ID, quantity: "12,5" };

const messages = (input: AnchorFormValues): string[] => {
    const result = AnchorFormSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("parseAnchorQuantity", () => {
    it("reads a decimal comma and a decimal point", () => {
        expect(parseAnchorQuantity("12,5")).toBe(12.5);
        expect(parseAnchorQuantity(" 12.5 ")).toBe(12.5);
    });

    it("turns text that is not a number into NaN", () => {
        expect(parseAnchorQuantity("")).toBeNaN();
        expect(parseAnchorQuantity("abc")).toBeNaN();
    });
});

describe("AnchorFormSchema", () => {
    it("accepts a valid anchor", () => {
        expect(messages(values)).toEqual([]);
    });

    it("requires a material item", () => {
        expect(messages({ ...values, anchor_item_id: "" })).toContain("Material tidak valid");
    });

    it("requires a quantity", () => {
        expect(messages({ ...values, quantity: "" })).toContain("Kuantitas wajib diisi");
    });

    it("refuses 0, a negative number, and text with the shared message", () => {
        expect(messages({ ...values, quantity: "0" })).toContain("Kuantitas harus lebih dari 0");
        expect(messages({ ...values, quantity: "-1" })).toContain("Kuantitas harus lebih dari 0");
        expect(messages({ ...values, quantity: "abc" })).toContain("Kuantitas harus berupa angka");
    });

    it("accepts the bounds 999.999.999 and 0,000001", () => {
        expect(messages({ ...values, quantity: "999999999" })).toEqual([]);
        expect(messages({ ...values, quantity: "0,000001" })).toEqual([]);
    });

    it("refuses more than 6 decimals and more than 999.999.999 with the shared message", () => {
        expect(messages({ ...values, quantity: "0,0000001" })).toContain("Kuantitas maksimal 6 angka desimal");
        expect(messages({ ...values, quantity: "1000000000" })).toContain("Kuantitas maksimal 999.999.999");
    });
});

describe("formatAnchorQuantity", () => {
    it("writes a plain decimal without an exponent or trailing zeros", () => {
        expect(formatAnchorQuantity(12.5)).toBe("12.5");
        expect(formatAnchorQuantity(10)).toBe("10");
        expect(formatAnchorQuantity(0.000001)).toBe("0.000001");
    });

    it("keeps at most 6 decimals, the shared bound", () => {
        expect(formatAnchorQuantity(1.1234567)).toBe("1.123457");
    });

    it("round-trips through the parser", () => {
        expect(parseAnchorQuantity(formatAnchorQuantity(123456.123456))).toBe(123456.123456);
    });
});

describe("toAnchorRequest", () => {
    it("builds the wire body of fg_item_id, anchor_item_id, month, year, and a number quantity", () => {
        expect(toAnchorRequest(values)).toEqual({ fg_item_id: FG_ITEM_ID, month: 11, year: 2026, anchor_item_id: ANCHOR_ITEM_ID, quantity: 12.5 });
    });
});
