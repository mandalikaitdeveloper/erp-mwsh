import { describe, expect, it } from "vitest";
import { deriveVisibleColumns } from "@/features/inventory/rm/components/rm-export-button";
import {
    RM_EXPORT_COLUMN_KEYS,
    type RMExportColumnKey,
} from "@/features/inventory/rm/rm.schema";

describe("deriveVisibleColumns", () => {
    it("returns undefined when every column is selected (BE exports all)", () => {
        const all = new Set<RMExportColumnKey>(RM_EXPORT_COLUMN_KEYS);
        expect(deriveVisibleColumns(all)).toBeUndefined();
    });

    it("joins a subset in the BE canonical header order, not click order", () => {
        // Insertion order deliberately scrambled — output must still follow
        // RM_EXPORT_COLUMN_KEYS order (slug, name, price).
        const selected = new Set<RMExportColumnKey>(["price", "slug", "name"]);
        expect(deriveVisibleColumns(selected)).toBe("slug,name,price");
    });

    it("keeps the two new export-only columns (currency, priceIdr) in place", () => {
        const selected = new Set<RMExportColumnKey>([
            "slug",
            "price",
            "currency",
            "priceIdr",
        ]);
        expect(deriveVisibleColumns(selected)).toBe("slug,price,currency,priceIdr");
    });

    it("returns an empty string when nothing is selected", () => {
        // The UI disables Export in this state; the derivation stays total.
        expect(deriveVisibleColumns(new Set())).toBe("");
    });
});
