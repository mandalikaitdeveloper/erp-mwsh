import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { validateOutletSalesImportSearch } from "@/features/warehouse/stock/outlet-sales/outlet-sales-state";
import {
    outletSalesExecuteErrorMessage,
    outletSalesFailedReasonText,
    outletSalesPreviewNotice,
    outletSalesPreviewSummary,
    outletSalesResultMessage,
    outletSalesUploadErrorMessage,
} from "@/features/warehouse/stock/outlet-sales/outlet-sales-wizard";
import { IMPORT_ID } from "./outlet-sales-fixtures";

const apiError = (status: number, message: string, code?: string) => new ApiClientError(status, message, code ? { code } : undefined);

describe("validateOutletSalesImportSearch (AC174)", () => {
    it("keeps an import_id that is a UUID", () => {
        expect(validateOutletSalesImportSearch({ import_id: IMPORT_ID })).toEqual({ import_id: IMPORT_ID });
    });

    it.each(["abc", "", 7, null])("drops an import_id of %j but keeps the key", (value) => {
        expect(validateOutletSalesImportSearch({ import_id: value })).toStrictEqual({ import_id: undefined });
    });

    it("drops a key that the route does not know", () => {
        expect(validateOutletSalesImportSearch({ import_id: IMPORT_ID, foo: "bar" })).not.toHaveProperty("foo");
    });
});

describe("outletSalesPreviewSummary (ui.md S7g, step 2)", () => {
    it("names the three counts", () => {
        expect(outletSalesPreviewSummary({ valid: 2, skipped: 1, error: 0 })).toBe("2 baris valid, 1 dilewati (QTY 0), 0 error");
    });
});

describe("outletSalesPreviewNotice (BR89, BR91, A43)", () => {
    it("is null for a file that can run", () => {
        expect(outletSalesPreviewNotice({ valid: 2, skipped: 0, error: 0 })).toBeNull();
        expect(outletSalesPreviewNotice({ valid: 1, skipped: 3, error: 0 })).toBeNull();
    });

    it("is the error text with the count for any error row (AC166, AC168)", () => {
        expect(outletSalesPreviewNotice({ valid: 0, skipped: 0, error: 5 })).toEqual({
            variant: "destructive",
            text: "File tidak bisa diimpor: perbaiki 5 baris error lalu unggah lagi.",
        });
        expect(outletSalesPreviewNotice({ valid: 3, skipped: 0, error: 1 })?.variant).toBe("destructive");
    });

    it("is the warning when no row is left to post (A43)", () => {
        expect(outletSalesPreviewNotice({ valid: 0, skipped: 1, error: 0 })).toEqual({
            variant: "warning",
            text: "Tidak ada baris untuk diposting: semua jumlah 0.",
        });
    });
});

describe("outletSalesResultMessage (AC164)", () => {
    it("names the document, the lines, and the outlets", () => {
        expect(outletSalesResultMessage({ document_number: "IPO-202612-00001", line_count: 2, outlet_count: 2 })).toBe("Impor IPO-202612-00001 diposting: 2 baris, 2 outlet.");
    });
});

describe("outletSalesFailedReasonText (AC169, E04)", () => {
    it.each([
        ["STOCK_INSUFFICIENT", "Stok Good outlet tidak cukup untuk baris di bawah."],
        ["SALES_IMPORT_DUPLICATE", "Outlet di file ini sudah diimpor untuk tanggal yang sama."],
        ["STOCK_LOCATION_INVALID", "Outlet tidak ditemukan atau sudah ada di Trash."],
        ["ITEM_INVALID", "SKU tidak ditemukan, bukan item FG, atau sudah ada di Trash."],
        ["STOCK_LOCATION_INTEGRATION_MANAGED", "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client."],
    ])("maps %s to a fixed Indonesian text", (code, text) => {
        expect(outletSalesFailedReasonText(code)).toBe(text);
    });

    it("never shows an unknown code", () => {
        expect(outletSalesFailedReasonText("SOMETHING_NEW")).toBe("Impor gagal diproses.");
    });

    it("keeps a server text that is already a sentence", () => {
        expect(outletSalesFailedReasonText("Impor dibatalkan oleh sistem.")).toBe("Impor dibatalkan oleh sistem.");
    });
});

describe("outletSalesUploadErrorMessage (AC165)", () => {
    it("maps STOCK_DATE_INVALID to the date text", () => {
        expect(outletSalesUploadErrorMessage(apiError(400, "Tanggal tidak valid", "STOCK_DATE_INVALID"))).toBe("Tanggal penjualan tidak boleh setelah hari ini");
    });

    it("keeps the server text of a refused file (the missing column is named)", () => {
        expect(outletSalesUploadErrorMessage(apiError(400, "Kolom QTY tidak ada", "IMPORT_HEADER_MISSING"))).toBe("Kolom QTY tidak ada");
    });

    it("uses a fixed text for a 5xx and for an unknown error", () => {
        expect(outletSalesUploadErrorMessage(apiError(500, "boom"))).toBe("File gagal diunggah. Coba lagi.");
        expect(outletSalesUploadErrorMessage(new Error("x"))).toBe("File gagal diunggah. Coba lagi.");
    });
});

describe("outletSalesExecuteErrorMessage (BR89, A43)", () => {
    it.each([
        ["SALES_IMPORT_HAS_ERRORS", 400, "File tidak bisa diimpor: perbaiki baris error lalu unggah lagi."],
        ["SALES_IMPORT_EMPTY", 400, "Tidak ada baris untuk diposting: semua jumlah 0."],
    ])("maps %s", (code, status, text) => {
        expect(outletSalesExecuteErrorMessage(apiError(status, "x", code))).toBe(text);
    });

    it("maps a missing preview (404) to a new upload", () => {
        expect(outletSalesExecuteErrorMessage(apiError(404, "x"))).toBe("Pratinjau tidak ditemukan. Unggah file lagi.");
    });

    it("uses a fixed text for anything else", () => {
        expect(outletSalesExecuteErrorMessage(apiError(500, "x"))).toBe("Impor gagal dijalankan. Coba lagi.");
    });
});
