import { describe, expect, test } from "bun:test";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { readsEveryPurchaseCategory } from "../../modules/application/qc/internal/qc.shared.js";

describe("readsEveryPurchaseCategory (ADR 0026 §3, Q1)", () => {
    test("is true only when the readable categories hold all three values", () => {
        expect(readsEveryPurchaseCategory(["LOCAL", "IMPORT", "FRAGRANCE"])).toBe(true);
        expect(readsEveryPurchaseCategory(["FRAGRANCE", "IMPORT", "LOCAL"])).toBe(true);
        expect(readsEveryPurchaseCategory([...PurchaseOrderCategory])).toBe(true);
        expect(readsEveryPurchaseCategory(["LOCAL", "IMPORT"])).toBe(false);
        expect(readsEveryPurchaseCategory(["LOCAL", "FRAGRANCE"])).toBe(false);
        expect(readsEveryPurchaseCategory(["IMPORT", "FRAGRANCE"])).toBe(false);
        expect(readsEveryPurchaseCategory(["LOCAL"])).toBe(false);
        expect(readsEveryPurchaseCategory(["IMPORT"])).toBe(false);
        expect(readsEveryPurchaseCategory(["FRAGRANCE"])).toBe(false);
        expect(readsEveryPurchaseCategory([])).toBe(false);
    });
});
