import { describe, expect, it } from "vitest";
import { FG_IMPORT_HEADERS as SHARED_FG_IMPORT_HEADERS, type FGImportPreviewRow as SharedPreviewRow } from "@erp/shared/inventory/fg/import/import.schema";
import { FG_IMPORT_HEADERS, type FGImportPreviewRow } from "@/features/inventory/fg/import/import.schema";

describe("FG import schema (IM1b)", () => {
    it("reuses the shared header map: the identity column is SKU and CODE is gone", () => {
        expect(FG_IMPORT_HEADERS).toBe(SHARED_FG_IMPORT_HEADERS);
        expect(FG_IMPORT_HEADERS.sku).toBe("SKU");
        expect(Object.values(FG_IMPORT_HEADERS)).not.toContain("CODE");
        expect("code" in FG_IMPORT_HEADERS).toBe(false);
    });

    it("types a preview row with sku, the shared preview row shape", () => {
        const row: FGImportPreviewRow = {
            sku: "FG-001", name: "Parfum", gender: "UNISEX", size: 30, category: null, uom: null,
            distribution_percentage: 0, safety_percentage: 0, is_others: undefined, z_value: null, lead_time: null,
            slug: null, errors: [], warnings: [],
        };
        const shared: SharedPreviewRow = row;

        expect(shared.sku).toBe("FG-001");
        expect("code" in row).toBe(false);
    });
});
