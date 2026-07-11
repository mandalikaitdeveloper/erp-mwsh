import { describe, test, expect } from "bun:test";
import type { Supplier } from "@prisma/client";
import {
    EXPECTED_HEADERS,
    supplierToRow,
    findSupplierRow,
} from "../../../modules/application/suppliers/sheet/sheet.utils.js";
import { SUPPLIER_IMPORT_HEADERS } from "../../../modules/application/suppliers/import/import.schema.js";

const BASE: Supplier = {
    id:           1,
    code:         "SUP-TESTX-0001",
    name:         "Test Supplier",
    slug:         "test-supplier",
    addresses:    "Jl. Test No. 1",
    country:      "Indonesia",
    phone:        "+628123456789",
    source:       "LOCAL",
    currency:     "IDR",
    is_fragrance: false,
    updated_by:   "test@test.local",
    deleted_at:   null,
    created_at:   new Date(),
    updated_at:   new Date(),
};

describe("EXPECTED_HEADERS", () => {
    test("identik dengan SUPPLIER_IMPORT_HEADERS (urutan + spelling)", () => {
        expect(EXPECTED_HEADERS).toEqual(Object.values(SUPPLIER_IMPORT_HEADERS));
        expect(EXPECTED_HEADERS).toEqual([
            "SLUG", "CODE", "NAME", "COUNTRY", "PHONE", "CURRENCY", "SOURCE", "ADDRESS",
        ]);
    });
});

describe("supplierToRow", () => {
    test("8 sel urut A-H", () => {
        expect(supplierToRow(BASE)).toEqual([
            "test-supplier", "SUP-TESTX-0001", "Test Supplier", "Indonesia",
            "+628123456789", "IDR", "LOCAL", "Jl. Test No. 1",
        ]);
    });

    test("nullable → empty string", () => {
        const row = supplierToRow({ ...BASE, addresses: null, country: null, phone: null });
        expect(row[3]).toBe("");
        expect(row[4]).toBe("");
        expect(row[7]).toBe("");
    });

    test("enum verbatim", () => {
        const row = supplierToRow({ ...BASE, source: "IMPORT", currency: "USD" });
        expect(row[5]).toBe("USD");
        expect(row[6]).toBe("IMPORT");
    });
});

describe("findSupplierRow", () => {
    // rows = isi A2:H → index 0 = sheet row 2
    const rows: string[][] = [
        ["other-slug", "SUP-OTHER-0001", "Other", "", "+62800000001", "IDR", "LOCAL", ""],
        ["", "SUP-TESTX-0001", "Test Supplier", "", "", "IDR", "LOCAL", ""],
        ["", "", "No Keys Import Row", "", "+628123456789", "IDR", "LOCAL", ""],
    ];

    test("match by SLUG (primary)", () => {
        expect(findSupplierRow(rows, { slug: "other-slug", code: "X", phone: "Y" })).toBe(2);
    });

    test("fallback CODE saat slug tidak ketemu", () => {
        expect(findSupplierRow(rows, { slug: "test-supplier", code: "SUP-TESTX-0001", phone: null })).toBe(3);
    });

    test("fallback PHONE saat slug+code tidak ketemu", () => {
        expect(findSupplierRow(rows, { slug: "no-keys", code: "SUP-NOKEY-0001", phone: "+628123456789" })).toBe(4);
    });

    test("phone null → tidak fallback ke phone", () => {
        expect(findSupplierRow(rows, { slug: "no-keys", code: "SUP-NOKEY-0001", phone: null })).toBeNull();
    });

    test("cell kosong di-skip (slug kosong tidak match slug kosong)", () => {
        expect(findSupplierRow(rows, { slug: "", code: null, phone: null })).toBeNull();
    });

    test("no match → null", () => {
        expect(findSupplierRow(rows, { slug: "zzz", code: "ZZZ", phone: "+62999" })).toBeNull();
    });

    test("match ganda → row pertama", () => {
        const dup = [
            ["dup-slug", "C1", "A", "", "", "IDR", "LOCAL", ""],
            ["dup-slug", "C2", "B", "", "", "IDR", "LOCAL", ""],
        ];
        expect(findSupplierRow(dup, { slug: "dup-slug", code: null, phone: null })).toBe(2);
    });
});
