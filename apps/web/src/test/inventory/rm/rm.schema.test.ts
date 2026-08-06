import { describe, expect, it } from "vitest";
import {
    ResponseRMSchema,
    QueryRMSchema,
    RequestRMSchema,
    RequestSupplierMaterialSchema,
} from "@erp/shared/inventory/rm/rm.schema";

describe("ResponseRMSchema (slug-based flamboyan shape)", () => {
    const base = {
        slug: "fo-rose",
        barcode: "RM-0001",
        name: "Fragrance Oil Rose",
        min_stock: 10,
        unit: "Kilogram",
        is_can_forecast: false,
        z_value: 1.65,
        raw_mat_category: { slug: "fragrance", name: "Fragrance" },
        suppliers: [
            {
                supplier_slug: "pt-aroma",
                supplier_name: "PT Aroma",
                supplier_country: "Indonesia",
                supplier_source: "LOCAL",
                supplier_currency: "IDR",
                unit_price: 1500,
                min_buy: 5,
                lead_time: 7,
                is_preferred: true,
            },
        ],
        updated_by: "dev@test.com",
        created_at: "2026-06-30T00:00:00.000Z",
        updated_at: "2026-06-30T00:00:00.000Z",
        deleted_at: null,
    };

    it("parses a full nested RM row", () => {
        const parsed = ResponseRMSchema.parse(base);
        expect(parsed.slug).toBe("fo-rose");
        expect(parsed.raw_mat_category?.slug).toBe("fragrance");
        expect(parsed.suppliers[0].supplier_slug).toBe("pt-aroma");
        expect(parsed.created_at).toBeInstanceOf(Date);
    });

    it("accepts null category, unit, min_stock, and an empty suppliers array", () => {
        const parsed = ResponseRMSchema.parse({
            ...base,
            raw_mat_category: null,
            unit: null,
            min_stock: null,
            suppliers: [],
        });
        expect(parsed.raw_mat_category).toBeNull();
        expect(parsed.unit).toBeNull();
        expect(parsed.suppliers).toEqual([]);
    });
});

describe("QueryRMSchema", () => {
    it("coerces string trash to boolean and caps take at 500", () => {
        expect(QueryRMSchema.parse({ trash: "true" }).trash).toBe(true);
        expect(() => QueryRMSchema.parse({ take: 501 })).toThrow();
    });

    it("rejects an unknown sortBy", () => {
        expect(() => QueryRMSchema.parse({ sortBy: "bogus" })).toThrow();
    });
});

describe("RequestRMSchema", () => {
    it("requires a non-empty unit", () => {
        expect(() => RequestRMSchema.parse({ name: "X", unit: "" })).toThrow();
        expect(RequestRMSchema.parse({ name: "X", unit: "Kg" }).unit).toBe("Kg");
    });
});

describe("RequestSupplierMaterialSchema", () => {
    it("requires either supplier_slug or an inline supplier object", () => {
        expect(() => RequestSupplierMaterialSchema.parse({ unit_price: 10 })).toThrow();
        expect(
            RequestSupplierMaterialSchema.parse({ supplier_slug: "pt-a", unit_price: 10 }),
        ).toMatchObject({ supplier_slug: "pt-a" });
    });
});
