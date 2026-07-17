import { describe, expect, it } from "vitest";
import { deriveVisibleColumns } from "@/features/suppliers/components/supplier-export-button";
import {
    SUPPLIER_EXPORT_COLUMN_KEYS,
    type SupplierExportColumnKey,
} from "@/features/suppliers/supplier.schema";

describe("deriveVisibleColumns", () => {
    it("returns undefined when every column is selected (BE exports all)", () => {
        const all = new Set<SupplierExportColumnKey>(SUPPLIER_EXPORT_COLUMN_KEYS);
        expect(deriveVisibleColumns(all)).toBeUndefined();
    });

    it("joins a subset in the BE canonical header order, not click order", () => {
        // Insertion order deliberately scrambled — output must still follow
        // SUPPLIER_EXPORT_COLUMN_KEYS order (slug, name, phone).
        const selected = new Set<SupplierExportColumnKey>(["phone", "slug", "name"]);
        expect(deriveVisibleColumns(selected)).toBe("slug,name,phone");
    });

    it("keeps display-only columns (updated_by, created_at, updated_at) in place", () => {
        const selected = new Set<SupplierExportColumnKey>([
            "updated_at",
            "code",
            "source",
        ]);
        expect(deriveVisibleColumns(selected)).toBe("code,source,updated_at");
    });

    it("returns an empty string when nothing is selected", () => {
        // The UI disables Export in this state; the derivation stays total.
        expect(deriveVisibleColumns(new Set())).toBe("");
    });
});
