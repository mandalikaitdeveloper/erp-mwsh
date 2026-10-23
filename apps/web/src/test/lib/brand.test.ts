import { describe, expect, it } from "vitest";
import { DEFAULT_BRAND_NAME, resolveBrand } from "@/lib/brand";

describe("resolveBrand", () => {
    it("uses the name and initial from the env", () => {
        expect(resolveBrand({ VITE_BRAND_NAME: "Mandalika", VITE_BRAND_INITIAL: "MD" })).toEqual({
            name: "Mandalika",
            initial: "MD",
        });
    });

    it("trims the env values", () => {
        expect(resolveBrand({ VITE_BRAND_NAME: "  Flamboyan ", VITE_BRAND_INITIAL: " F " })).toEqual({
            name: "Flamboyan",
            initial: "F",
        });
    });

    it("derives the initial from the name when the initial is empty", () => {
        expect(resolveBrand({ VITE_BRAND_NAME: "flamboyan", VITE_BRAND_INITIAL: "  " })).toEqual({
            name: "flamboyan",
            initial: "F",
        });
    });

    it("falls back to a neutral brand when the env is empty or blank", () => {
        expect(DEFAULT_BRAND_NAME).toBe("ERP");
        expect(resolveBrand({})).toEqual({ name: "ERP", initial: "E" });
        expect(resolveBrand({ VITE_BRAND_NAME: "   ", VITE_BRAND_INITIAL: "" })).toEqual({ name: "ERP", initial: "E" });
    });

    it("returns a frozen object", () => {
        expect(Object.isFrozen(resolveBrand({ VITE_BRAND_NAME: "Mandalika" }))).toBe(true);
    });
});
