import { describe, expect, it } from "vitest";
import {
    GeneralItemFormSchema,
    toGeneralItemFormValues,
    toGeneralItemRequest,
} from "@/features/purchase/general-item/general-item-form.schema";

const valid = { sku: "GEN-1", name: "Kertas A4", unit: "RIM", category: "", status: "ACTIVE" as const };

describe("general item form schema (FF02)", () => {
    it("accepts a full form and converts an empty category to null", () => {
        expect(GeneralItemFormSchema.safeParse(valid).success).toBe(true);
        expect(toGeneralItemRequest(valid)).toEqual({ sku: "GEN-1", name: "Kertas A4", unit: "RIM", category: null, status: "ACTIVE" });
    });

    it("trims text and keeps a typed category", () => {
        expect(toGeneralItemRequest({ ...valid, name: "  Kertas A4 ", category: " ATK " })).toMatchObject({ name: "Kertas A4", category: "ATK" });
    });

    it("refuses an empty SKU, name, and unit with Indonesian messages", () => {
        const result = GeneralItemFormSchema.safeParse({ ...valid, sku: "", name: "", unit: "" });
        expect(result.success).toBe(false);
        const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
        expect(messages).toEqual(expect.arrayContaining(["SKU wajib diisi", "Nama wajib diisi", "Satuan wajib diisi"]));
    });

    it("refuses NEW_LAUNCHING (IM27)", () => {
        expect(GeneralItemFormSchema.safeParse({ ...valid, status: "NEW_LAUNCHING" }).success).toBe(false);
    });

    it("opens the edit form from a response row", () => {
        expect(toGeneralItemFormValues({
            slug: "kertas-a4", sku: "GEN-1", name: "Kertas A4", status: "DISCONTINUE", unit: null,
            category: { slug: "atk", name: "ATK" }, updated_by: null,
            created_at: new Date("2026-11-01T00:00:00Z"), updated_at: new Date("2026-11-01T00:00:00Z"), deleted_at: null,
        })).toEqual({ sku: "GEN-1", name: "Kertas A4", unit: "", category: "ATK", status: "DISCONTINUE" });
    });
});
