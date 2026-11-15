import { describe, expect, it } from "vitest";
import {
    ResponseRMSchema,
    QueryRMSchema,
    RequestRMSchema,
    RequestSupplierMaterialSchema,
    ResponseSupplierMaterialSchema,
} from "@erp/shared/inventory/rm/rm.schema";
import {
    RMFormSchema,
    RM_EXPORT_COLUMN_KEYS,
    RM_EXPORT_COLUMN_LABELS,
    supplierLimitText,
    supplierRowLimit,
    toRMRequest,
    toRMSupplierFormRow,
} from "@/features/inventory/rm/rm.schema";

describe("ResponseRMSchema (slug-based flamboyan shape)", () => {
    const base = {
        slug: "fo-rose",
        sku: "RM-0001",
        status: "ACTIVE",
        roles: ["RM"],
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

    it("carries sku, the item status, and the active roles (IM1b, IM2, IM3)", () => {
        const parsed = ResponseRMSchema.parse({ ...base, status: "DISCONTINUE", roles: ["RM", "FG"] });
        expect(parsed.sku).toBe("RM-0001");
        expect(parsed.status).toBe("DISCONTINUE");
        expect(parsed.roles).toEqual(["RM", "FG"]);
        expect(ResponseRMSchema.safeParse({ ...base, status: "FAVOURITE" }).success).toBe(false);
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

    it("sorts by sku, filters by status and an exact sku, and drops barcode and paired (IM1b)", () => {
        expect(QueryRMSchema.parse({ sortBy: "sku", status: "DISCONTINUE", sku: "RM-1" })).toMatchObject({ sortBy: "sku", status: "DISCONTINUE", sku: "RM-1" });
        expect(QueryRMSchema.safeParse({ sortBy: "barcode" }).success).toBe(false);
    });
});

describe("RequestRMSchema", () => {
    it("requires a non-empty unit", () => {
        expect(() => RequestRMSchema.parse({ sku: "RM-X", name: "X", unit: "" })).toThrow();
        expect(RequestRMSchema.parse({ sku: "RM-X", name: "X", unit: "Kg" }).unit).toBe("Kg");
    });

    it("requires a sku (items.sku is NOT NULL, H06)", () => {
        const missing = RequestRMSchema.safeParse({ name: "X", unit: "Kg" });
        const blank = RequestRMSchema.safeParse({ sku: " ", name: "X", unit: "Kg" });

        expect(missing.success).toBe(false);
        expect(!blank.success && blank.error.issues[0]?.message).toBe("SKU wajib diisi");
    });
});

describe("RM export columns (IM1b)", () => {
    it("names the identity column sku with the label SKU", () => {
        expect(RM_EXPORT_COLUMN_KEYS).toContain("sku");
        expect(RM_EXPORT_COLUMN_KEYS).not.toContain("barcode");
        expect(RM_EXPORT_COLUMN_LABELS.sku).toBe("SKU");
    });
});

describe("RequestSupplierMaterialSchema", () => {
    it("requires either supplier_slug or an inline supplier object", () => {
        expect(() => RequestSupplierMaterialSchema.parse({ unit_price: 10, currency: "IDR" })).toThrow();
        expect(
            RequestSupplierMaterialSchema.parse({ supplier_slug: "pt-a", unit_price: 10, currency: "IDR" }),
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

describe("ResponseSupplierMaterialSchema link currency (BR10, plan N6 removed)", () => {
    const link = {
        supplier_slug: "pt-aroma",
        supplier_name: "PT Aroma",
        supplier_country: null,
        supplier_source: "LOCAL" as const,
        supplier_currency: "IDR" as const,
        currency: "USD" as const,
        unit_price: 12.5,
        min_buy: null,
        lead_time: null,
        is_preferred: false,
    };

    it("keeps the link currency apart from the supplier default", () => {
        const parsed = ResponseSupplierMaterialSchema.parse(link);
        expect(parsed.currency).toBe("USD");
        expect(parsed.supplier_currency).toBe("IDR");
    });

    it("refuses a response link without currency, with no fallback to the supplier default", () => {
        const { currency: _currency, ...withoutCurrency } = link;
        expect(() => ResponseSupplierMaterialSchema.parse(withoutCurrency)).toThrow();
    });
});

describe("toRMRequest (BR3, H06)", () => {
    const base = { sku: "RM-KAIN", name: "Kain Katun", unit: "Meter", is_others: false };

    it("refuses a row without currency with a field error on that row", () => {
        const result = toRMRequest({
            ...base,
            suppliers: [
                { supplier_slug: "pt-a", currency: "USD", unit_price: 10, is_preferred: true },
                { supplier_slug: "pt-b", unit_price: 5, is_preferred: false },
            ],
        });
        expect(result).toEqual({ ok: false, issues: [{ path: "suppliers.1.currency", message: "Mata uang wajib diisi" }] });
    });

    it("refuses a row with an empty currency", () => {
        const result = toRMRequest({ ...base, suppliers: [{ supplier_slug: "pt-a", currency: "", unit_price: 10, is_preferred: false }] });
        expect(result).toEqual({ ok: false, issues: [{ path: "suppliers.0.currency", message: "Mata uang wajib diisi" }] });
    });

    it("passes rows with currency and the request carries it", () => {
        const result = toRMRequest({
            ...base,
            suppliers: [
                { supplier_slug: "pt-a", currency: "USD", unit_price: 10, is_preferred: true },
                { supplier_slug: "pt-b", currency: "IDR", unit_price: 185000, is_preferred: false },
            ],
        });
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.body.suppliers?.map((row) => row.currency)).toEqual(["USD", "IDR"]);
    });

    it("passes an RM without supplier rows", () => {
        expect(toRMRequest(base)).toEqual({ ok: true, body: base });
    });
});

describe("RMFormSchema (FF02)", () => {
    it("lets a new row stay without currency until a supplier is picked", () => {
        const parsed = RMFormSchema.safeParse({
            sku: "RM-KAIN", name: "Kain", unit: "Meter",
            suppliers: [{ supplier_slug: undefined, supplier: { name: "Baru", country: "Indonesia", source: "LOCAL", currency: "IDR" }, currency: "", unit_price: 0, is_preferred: false }],
        });
        expect(parsed.success).toBe(true);
    });

    it("still refuses a currency outside the enum", () => {
        expect(RMFormSchema.safeParse({
            sku: "RM-KAIN", name: "Kain", unit: "Meter",
            suppliers: [{ supplier_slug: "pt-a", currency: "GBP", unit_price: 1, is_preferred: false }],
        }).success).toBe(false);
    });

    it("still needs a supplier on every row", () => {
        expect(RMFormSchema.safeParse({
            sku: "RM-KAIN", name: "Kain", unit: "Meter",
            suppliers: [{ currency: "USD", unit_price: 1, is_preferred: false }],
        }).success).toBe(false);
    });

    it("needs a sku in the form, and shows the Indonesian message on that field", () => {
        const result = RMFormSchema.safeParse({ name: "Kain", unit: "Meter" });

        expect(result.success).toBe(false);
        expect(!result.success && result.error.issues.find((issue) => issue.path[0] === "sku")?.message).toBeTruthy();
    });
});

describe("toRMSupplierFormRow (BR11, AC12)", () => {
    const link = {
        supplier_slug: "pt-aroma",
        supplier_name: "PT Aroma",
        supplier_country: "Indonesia",
        supplier_source: "LOCAL" as const,
        supplier_currency: "IDR" as const,
        currency: "IDR" as const,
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

    it("keeps the link currency when it equals the supplier default and when it differs", () => {
        expect(toRMSupplierFormRow(link).currency).toBe("IDR");
        expect(toRMSupplierFormRow({ ...link, supplier_currency: "EUR" }).currency).toBe("IDR");
        expect(toRMSupplierFormRow({ ...link, min_buy: null, lead_time: null })).toMatchObject({
            currency: "IDR",
            min_buy: null,
            lead_time: null,
        });
    });
});

describe("supplier row limit (rm-supplier-limit BR5, BR6)", () => {
    it("is 5 for a new RM and for an RM that loads with 5 links or fewer", () => {
        expect(supplierRowLimit(0)).toBe(5);
        expect(supplierRowLimit(3)).toBe(5);
        expect(supplierRowLimit(5)).toBe(5);
    });

    it("AC9: is the loaded link count for an RM that loads with more than 5 links", () => {
        expect(supplierRowLimit(7)).toBe(7);
    });

    it("names the limit, and the loaded count when the RM is above it", () => {
        expect(supplierLimitText(0)).toBe("Maksimal 5 supplier per bahan baku.");
        expect(supplierLimitText(5)).toBe("Maksimal 5 supplier per bahan baku.");
        expect(supplierLimitText(7)).toBe("Bahan baku ini punya 7 supplier. Maksimal 5: hapus supplier untuk menambah yang lain.");
    });
});
