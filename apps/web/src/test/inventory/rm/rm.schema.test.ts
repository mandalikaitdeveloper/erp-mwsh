import { describe, expect, it } from "vitest";
import {
    ResponseRMSchema,
    QueryRMSchema,
    RequestRMSchema,
    RequestSupplierMaterialSchema,
} from "@erp/shared/inventory/rm/rm.schema";
import { supplierLinkCurrency, toRMSupplierFormRow } from "@/features/inventory/rm/rm.schema";

describe("ResponseRMSchema (slug-based flamboyan shape)", () => {
    const base = {
        slug: "fo-rose",
        barcode: "RM-0001",
        name: "Fragrance Oil Rose",
        min_stock: 10,
        unit: "Kilogram",
        is_others: false,
        z_value: 1.65,
        raw_mat_category: { slug: "fragrance", name: "Fragrance" },
        suppliers: [
            {
                supplier_slug: "pt-aroma",
                supplier_name: "PT Aroma",
                supplier_country: "Indonesia",
                supplier_source: "LOCAL",
                supplier_currency: "IDR",
                currency: "USD",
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
        expect(parsed.suppliers[0].currency).toBe("USD");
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
    it("parses string trash as boolean and caps take at 500", () => {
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

    it("keeps the row currency and refuses a currency outside the enum (AB1)", () => {
        expect(
            RequestSupplierMaterialSchema.parse({ supplier_slug: "pt-a", unit_price: 10, currency: "USD" }),
        ).toMatchObject({ currency: "USD" });
        expect(() =>
            RequestSupplierMaterialSchema.parse({ supplier_slug: "pt-a", unit_price: 10, currency: "GBP" }),
        ).toThrow();
    });
});

describe("supplierLinkCurrency (BR10)", () => {
    it("returns the link currency when the link has its own", () => {
        expect(supplierLinkCurrency({ currency: "USD", supplier_currency: "IDR" })).toBe("USD");
    });

    it("falls back to the supplier currency while the response has no link currency (plan N6)", () => {
        expect(supplierLinkCurrency({ supplier_currency: "EUR" })).toBe("EUR");
        expect(supplierLinkCurrency({ currency: undefined, supplier_currency: "IDR" })).toBe("IDR");
    });
});

describe("toRMSupplierFormRow (BR11, AC12)", () => {
    const link = {
        supplier_slug: "pt-aroma",
        supplier_name: "PT Aroma",
        supplier_country: "Indonesia",
        supplier_source: "LOCAL" as const,
        supplier_currency: "IDR" as const,
        unit_price: 12.5,
        min_buy: 25,
        lead_time: 14,
        is_preferred: true,
    };

    it("opens an existing link with its own currency, not the supplier default", () => {
        expect(toRMSupplierFormRow({ ...link, currency: "USD" })).toEqual({
            supplier_slug: "pt-aroma",
            currency: "USD",
            unit_price: 12.5,
            min_buy: 25,
            lead_time: 14,
            is_preferred: true,
        });
    });

    it("sends a currency on every row, also for a response without link currency", () => {
        expect(toRMSupplierFormRow(link).currency).toBe("IDR");
        expect(toRMSupplierFormRow({ ...link, min_buy: null, lead_time: null })).toMatchObject({
            currency: "IDR",
            min_buy: null,
            lead_time: null,
        });
    });
});
