import { describe, expect, it } from "vitest";
import {
    RequestSupplierSchema,
    ResponseSupplierSchema,
    QuerySupplierSchema,
} from "@/features/suppliers/supplier.schema";

describe("RequestSupplierSchema", () => {
    it("accepts a minimal supplier and applies source/currency defaults", () => {
        const parsed = RequestSupplierSchema.parse({ name: "PT Kimia" });
        expect(parsed).toMatchObject({ name: "PT Kimia", source: "LOCAL", currency: "IDR" });
    });

    it("coerces blank free-text optionals to null (no empty getOrCreate)", () => {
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

    it("rejects JPY currency (dropped from the mandalika enum)", () => {
        expect(() =>
            RequestSupplierSchema.parse({ name: "PT Kimia", currency: "JPY" }),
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
    it("coerces ISO date strings to Date and keeps nullable fields", () => {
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
    it("coerces the trash string flag to a boolean", () => {
        expect(QuerySupplierSchema.parse({ trash: "true" }).trash).toBe(true);
        expect(QuerySupplierSchema.parse({ trash: "false" }).trash).toBe(false);
    });

    it("caps take at 100", () => {
        expect(() => QuerySupplierSchema.parse({ take: 500 })).toThrow();
    });

    it("rejects an unknown sortBy / sortOrder", () => {
        expect(() => QuerySupplierSchema.parse({ sortBy: "foo" })).toThrow();
        expect(() => QuerySupplierSchema.parse({ sortOrder: "sideways" })).toThrow();
    });
});
