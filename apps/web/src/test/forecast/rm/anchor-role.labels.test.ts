import { describe, expect, test } from "vitest";
import { anchorStockLabel, stockUnitLabel } from "@/features/forecast/rm/anchor-role.labels";

describe("anchor unit labels (audit #12, #15)", () => {
    test("a member row labels its stock as FG stock; other rows keep the physical stock label", () => {
        expect(anchorStockLabel("MEMBER")).toBe("Stok FG");
        expect(anchorStockLabel("ANCHOR")).toBe("Stok fisik");
        expect(anchorStockLabel(undefined)).toBe("Stok fisik");
    });

    test("the stock unit uses the RM uom and falls back to a neutral label", () => {
        expect(stockUnitLabel("KG")).toBe("KG");
        expect(stockUnitLabel(null)).toBe("satuan stok RM");
        expect(stockUnitLabel(undefined)).toBe("satuan stok RM");
        expect(stockUnitLabel("  ")).toBe("satuan stok RM");
    });
});
