import { describe, expect, it } from "vitest";
import { TERM_DOCUMENT_ACCEPT, defaultTermDocumentTitle, defaultTermDocumentType, formatFileSize, validateTermDocumentFile } from "@/features/purchase/po/term-document-files";

const file = (name: string, type: string, size: number) => {
    const f = new File(["x"], name, { type });
    Object.defineProperty(f, "size", { value: size });
    return f;
};

describe("validateTermDocumentFile", () => {
    it("accepts the four supported types up to 50 MB", () => {
        for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) expect(validateTermDocumentFile(file("a", type, 10))).toBeNull();
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 50 * 1024 * 1024))).toBeNull();
    });
    it("rejects empty, oversize and unsupported files", () => {
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 0))).toBe("File kosong");
        expect(validateTermDocumentFile(file("a.pdf", "application/pdf", 50 * 1024 * 1024 + 1))).toBe("Ukuran maksimal 50 MB");
        expect(validateTermDocumentFile(file("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 10))).toBe("Format harus PDF, JPEG, PNG, atau WebP");
    });
});

describe("defaults", () => {
    it("title is the file name without extension, trimmed to 120 chars", () => {
        expect(defaultTermDocumentTitle("Invoice INV-001.pdf")).toBe("Invoice INV-001");
        expect(defaultTermDocumentTitle(`${"x".repeat(130)}.png`)).toHaveLength(120);
        expect(defaultTermDocumentTitle(".pdf")).toBe(".pdf");
    });
    it("type is payment proof for a paid term, supplier invoice otherwise", () => {
        expect(defaultTermDocumentType("PAID")).toBe("PAYMENT_PROOF");
        expect(defaultTermDocumentType("UNPAID")).toBe("SUPPLIER_INVOICE");
    });
    it("accept attribute and size formatting", () => {
        expect(TERM_DOCUMENT_ACCEPT).toBe("application/pdf,image/jpeg,image/png,image/webp");
        expect(formatFileSize(1536)).toBe("1,5 KB");
        expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
    });
});
