import { describe, expect, it } from "vitest";
import { RM_IMPORT_HEADERS } from "@erp/shared/inventory/rm/import/import.schema";
import { RM_IMPORT_HEADERS as FEATURE_RM_IMPORT_HEADERS, type RMImportPreviewRow } from "@/features/inventory/rm/import/import.schema";

describe("RM import schema (IM1b)", () => {
    it("reuses the shared header map: the identity column is SKU and BARCODE is gone", () => {
        expect(FEATURE_RM_IMPORT_HEADERS).toBe(RM_IMPORT_HEADERS);
        expect(FEATURE_RM_IMPORT_HEADERS.sku).toBe("SKU");
        expect(Object.values(FEATURE_RM_IMPORT_HEADERS)).not.toContain("BARCODE");
        expect("barcode" in FEATURE_RM_IMPORT_HEADERS).toBe(false);
    });

    it("types a preview row with sku", () => {
        const row: RMImportPreviewRow = {
            slug: null, sku: "RM-001", name: "FO Rose", category: "Fragrance", unit: "Kg", min_buy: 1, min_stock: 0,
            lead_time: 0, supplier: null, price: 0, is_others: undefined, z_value: undefined, errors: [], warnings: [],
        };

        expect(row.sku).toBe("RM-001");
        expect("barcode" in row).toBe(false);
    });
});
