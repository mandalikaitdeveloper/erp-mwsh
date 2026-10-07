import { describe, expect, it } from "vitest";
import { formatProductSize } from "@/lib/utils/product-size";
import { formatFGSize } from "@/features/inventory/fg/format";

describe("product size labels", () => {
    it.each(["PARFUM", "EDP", "BOTOL", "BOX", "OTHER", null, undefined])("uses ml for category %s", (category) => {
        expect(formatFGSize(100, category)).toBe("100 ml");
    });
    it("normalizes preview and already formatted labels without double suffixes", () => {
        expect(formatProductSize("50")).toBe("50 ml");
        expect(formatProductSize("50 ML")).toBe("50 ml");
        expect(formatProductSize("50 ml")).toBe("50 ml");
        expect(formatProductSize("50 ML ")).toBe("50 ml");
        expect(formatProductSize(" 50 ml ")).toBe("50 ml");
        expect(formatProductSize("   ")).toBe("—");
        expect(formatProductSize("")).toBe("—");
        expect(formatProductSize("—")).toBe("—");
    });
    it("preserves zero and missing sizes", () => {
        expect(formatFGSize(0, "BOX")).toBe("0 ml");
        expect(formatFGSize(null, "PARFUM")).toBe("—");
        expect(formatFGSize(undefined, "BOX")).toBe("—");
    });
});
