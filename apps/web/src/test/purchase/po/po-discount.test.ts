import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { DISCOUNT_EXCEEDS_MESSAGE, formatDeduction, isDiscountExceedsError } from "@/features/purchase/po/po-discount";

describe("formatDeduction", () => {
    it("puts a minus sign before the positive amount, in the currency of the PO", () => {
        expect(formatDeduction(100_000, "IDR")).toBe("− Rp100.000");
        expect(formatDeduction(12.5, "USD")).toBe("− $12,50");
    });
});

describe("isDiscountExceedsError", () => {
    it("matches only the 422 with the code PO_DISCOUNT_EXCEEDS_SUBTOTAL", () => {
        expect(isDiscountExceedsError(new ApiClientError(422, "x", { code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" }))).toBe(true);
        expect(isDiscountExceedsError(new ApiClientError(422, "x", { code: "PO_CHARGE_CHOICE_CONFLICT" }))).toBe(false);
        expect(isDiscountExceedsError(new ApiClientError(500, "x", { code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" }))).toBe(false);
        expect(isDiscountExceedsError(new Error("PO_DISCOUNT_EXCEEDS_SUBTOTAL"))).toBe(false);
    });
    it("has the Indonesian message of ui.md", () => {
        expect(DISCOUNT_EXCEEDS_MESSAGE).toBe("Diskon melebihi nilai barang");
    });
});
