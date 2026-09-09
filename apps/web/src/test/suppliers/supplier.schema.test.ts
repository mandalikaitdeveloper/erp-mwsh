import { describe, expect, it } from "vitest";
import {
    RequestSupplierSchema,
    ResponseSupplierSchema,
    QuerySupplierSchema,
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_COLUMN_LABELS,
} from "@/features/suppliers/supplier.schema";

describe("RequestSupplierSchema", () => {
    it("accepts a minimal supplier and applies source/currency defaults", () => {
        const parsed = RequestSupplierSchema.parse({ name: "PT Kimia" });
        expect(parsed).toMatchObject({ name: "PT Kimia", source: "LOCAL", currency: "IDR" });
    });

    it("normalizes blank free-text optionals to null (no empty getOrCreate)", () => {
        const parsed = RequestSupplierSchema.parse({
            name: "PT Kimia",
            addresses: "   ",
            country: "",
            phone: "",
        });
        expect(parsed.addresses).toBeNull();
        expect(parsed.country).toBeNull();
        expect(parsed.phone).toBeNull();
    });

    it("rejects an empty name", () => {
        expect(() => RequestSupplierSchema.parse({ name: "" })).toThrow();
    });

    it("accepts JPY currency (supported since rm-suppliers JPY work)", () => {
        expect(
            RequestSupplierSchema.parse({ name: "PT Kimia", currency: "JPY" }).currency,
        ).toBe("JPY");
    });

    it("rejects an unsupported currency", () => {
        expect(() =>
            RequestSupplierSchema.parse({ name: "PT Kimia", currency: "AUD" }),
        ).toThrow();
    });

    it("treats a blank code as omitted (BE auto-generates)", () => {
        expect(RequestSupplierSchema.parse({ name: "PT Kimia", code: "   " }).code).toBeUndefined();
        expect(RequestSupplierSchema.parse({ name: "PT Kimia" }).code).toBeUndefined();
    });

    it("accepts a valid code but rejects illegal characters / overflow", () => {
        expect(RequestSupplierSchema.parse({ name: "PT Kimia", code: "SUP-01" }).code).toBe("SUP-01");
        expect(() => RequestSupplierSchema.parse({ name: "PT Kimia", code: "bad code!" })).toThrow();
        expect(() =>
            RequestSupplierSchema.parse({ name: "PT Kimia", code: "TOOLONGCODE12345X" }),
        ).toThrow();
    });
});

describe("ResponseSupplierSchema", () => {
    it("converts ISO date strings to Date and keeps nullable fields", () => {
        const parsed = ResponseSupplierSchema.parse({
            code: "SUP-01",
            name: "PT Kimia",
            slug: "pt-kimia",
            addresses: null,
            country: null,
            phone: null,
            source: "IMPORT",
            currency: "USD",
            updated_by: null,
            deleted_at: null,
            created_at: "2026-06-30T00:00:00.000Z",
            updated_at: "2026-06-30T00:00:00.000Z",
        });
        expect(parsed.created_at).toBeInstanceOf(Date);
        expect(parsed.deleted_at).toBeNull();
    });
});

describe("QuerySupplierSchema", () => {
    it("parses the trash string flag as a boolean", () => {
        expect(QuerySupplierSchema.parse({ trash: "true" }).trash).toBe(true);
        expect(QuerySupplierSchema.parse({ trash: "false" }).trash).toBe(false);
    });

    it("caps take at 500", () => {
        expect(() => QuerySupplierSchema.parse({ take: 501 })).toThrow();
    });

    it("rejects an unknown sortBy / sortOrder", () => {
        expect(() => QuerySupplierSchema.parse({ sortBy: "foo" })).toThrow();
        expect(() => QuerySupplierSchema.parse({ sortOrder: "sideways" })).toThrow();
    });

    it("accepts visibleColumns as a comma-separated string", () => {
        expect(
            QuerySupplierSchema.parse({ visibleColumns: "slug,name,phone" }).visibleColumns,
        ).toBe("slug,name,phone");
    });
});

describe("SUPPLIER_EXPORT_COLUMN_KEYS / SUPPLIER_EXPORT_COLUMN_LABELS", () => {
    it("has exactly the 11 BE canonical columns in BE order", () => {
        expect(SUPPLIER_EXPORT_COLUMN_KEYS).toEqual([
            "slug", "code", "name", "country", "phone", "currency", "source",
            "addresses", "updated_by", "created_at", "updated_at",
        ]);
    });

    it("has a label for every key", () => {
        for (const key of SUPPLIER_EXPORT_COLUMN_KEYS) {
            expect(SUPPLIER_EXPORT_COLUMN_LABELS[key]).toBeTruthy();
        }
    });
});
