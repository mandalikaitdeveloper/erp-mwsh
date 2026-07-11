import type { Supplier } from "@prisma/client";
import { SUPPLIER_IMPORT_HEADERS } from "../import/import.schema.js";

// SSOT header — urutan object as-const: SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS
export const EXPECTED_HEADERS: string[] = Object.values(SUPPLIER_IMPORT_HEADERS);

export const HEADER_RANGE  = "A1:H1";
export const DATA_RANGE    = "A2:H";
export const APPEND_ANCHOR = "A:H";
export const rowDataRange = (n: number): string => `A${n}:H${n}`;

// 8 sel A-H; nullable → "", enum verbatim
export const supplierToRow = (s: Supplier): string[] => [
    s.slug,               // A: SLUG
    s.code,               // B: CODE
    s.name,               // C: NAME
    s.country   ?? "",    // D: COUNTRY
    s.phone     ?? "",    // E: PHONE
    s.currency,           // F: CURRENCY
    s.source,             // G: SOURCE
    s.addresses ?? "",    // H: ADDRESS
];

export type SupplierSheetKeys = {
    slug:   string;
    code?:  string | null;
    phone?: string | null;
};

// rows = isi DATA_RANGE (A2:H) → index 0 = sheet row 2.
// Chain SLUG → CODE → PHONE (skip cell kosong). Return nomor row sheet 1-based, atau null.
export const findSupplierRow = (rows: string[][], keys: SupplierSheetKeys): number | null => {
    if (keys.slug !== "") {
        const bySlug = rows.findIndex((r) => (r[0] ?? "") !== "" && r[0] === keys.slug);
        if (bySlug !== -1) return bySlug + 2;
    }
    if (keys.code) {
        const byCode = rows.findIndex((r) => (r[1] ?? "") !== "" && r[1] === keys.code);
        if (byCode !== -1) return byCode + 2;
    }
    if (keys.phone) {
        const byPhone = rows.findIndex((r) => (r[4] ?? "") !== "" && r[4] === keys.phone);
        if (byPhone !== -1) return byPhone + 2;
    }
    return null;
};
