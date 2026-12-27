import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { TermDocumentFormSchema, toTermDocumentRequest } from "@/features/purchase/po/term-document-form.schema";
import { TERM_DOCUMENT_TYPE_OPTIONS } from "@/features/purchase/po/term-document-files";

// 2027-03-05 20:30 UTC is already 2027-03-06 in Asia/Jakarta.
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2027-03-05T20:30:00.000Z")); });
afterEach(() => vi.useRealTimers());

const invoice = { document_type: "SUPPLIER_INVOICE", title: "INV", invoice_number: "INV-001", invoice_date: "2027-03-06" } as const;
const issuePaths = (values: unknown): string[] => {
    const result = TermDocumentFormSchema.safeParse(values);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
};

describe("TermDocumentFormSchema (BR11)", () => {
    test("accepts a complete supplier invoice, with today in Asia/Jakarta as the last day", () => {
        expect(TermDocumentFormSchema.safeParse(invoice).success).toBe(true);
    });

    test("requires the invoice number for SUPPLIER_INVOICE", () => {
        expect(issuePaths({ ...invoice, invoice_number: "  " })).toEqual(["invoice_number"]);
    });

    test("requires the invoice date for SUPPLIER_INVOICE", () => {
        expect(issuePaths({ ...invoice, invoice_date: "" })).toEqual(["invoice_date"]);
    });

    test("refuses an invoice date after today in Asia/Jakarta", () => {
        expect(issuePaths({ ...invoice, invoice_date: "2027-03-07" })).toEqual(["invoice_date"]);
    });

    test("refuses a title that is empty or longer than 120", () => {
        expect(issuePaths({ ...invoice, title: " " })).toEqual(["title"]);
        expect(issuePaths({ ...invoice, title: "x".repeat(121) })).toEqual(["title"]);
    });

    test.each(["PAYMENT_PROOF", "OTHER"] as const)("%s needs no invoice fields", (documentType) => {
        expect(TermDocumentFormSchema.safeParse({ document_type: documentType, title: "x", invoice_number: "", invoice_date: "" }).success).toBe(true);
    });
});

describe("toTermDocumentRequest", () => {
    test("keeps the trimmed invoice fields for SUPPLIER_INVOICE", () => {
        expect(toTermDocumentRequest({ ...invoice, title: " INV ", invoice_number: " INV-001 " })).toEqual({
            document_type: "SUPPLIER_INVOICE", title: "INV", invoice_number: "INV-001", invoice_date: "2027-03-06",
        });
    });

    test("drops the invoice fields for another type, even when the user typed them before switching", () => {
        expect(toTermDocumentRequest({ ...invoice, document_type: "PAYMENT_PROOF" })).toEqual({ document_type: "PAYMENT_PROOF", title: "INV" });
    });

    test("never builds the idempotency_key: the dialog owns it", () => {
        expect(Object.keys(toTermDocumentRequest(invoice))).not.toContain("idempotency_key");
    });
});

describe("TERM_DOCUMENT_TYPE_OPTIONS", () => {
    test("lists the three types with Indonesian labels", () => {
        expect(TERM_DOCUMENT_TYPE_OPTIONS).toEqual([
            { value: "SUPPLIER_INVOICE", label: "Invoice Supplier" },
            { value: "PAYMENT_PROOF", label: "Bukti Pembayaran" },
            { value: "OTHER", label: "Lainnya" },
        ]);
    });
});
