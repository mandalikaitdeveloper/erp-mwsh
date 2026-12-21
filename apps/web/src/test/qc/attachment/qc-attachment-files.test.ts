import { describe, expect, it } from "vitest";
import { QCAttachmentDocumentType } from "@erp/shared/enums";
import { defaultQCAttachmentTitle, formatFileSize, validateQCAttachmentFile } from "@/features/qc/attachment/qc-attachment-files";
import { QC_DOCUMENT_TYPE, QC_INCOMING_DOCUMENT_TYPE_OPTIONS } from "@/features/qc/components/qc-labels";

const fileOf = (size: number, type: string) => {
    const file = new File(["x"], "bukti.pdf", { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};

describe("validateQCAttachmentFile", () => {
    it("accepts a supported file up to 50 MiB", () => {
        expect(validateQCAttachmentFile(fileOf(50 * 1024 * 1024, "application/pdf"))).toBeNull();
        expect(validateQCAttachmentFile(fileOf(10, "image/webp"))).toBeNull();
    });

    it("rejects an empty file, a file above 50 MiB, and an unsupported type", () => {
        expect(validateQCAttachmentFile(fileOf(0, "application/pdf"))).toBe("File kosong");
        expect(validateQCAttachmentFile(fileOf(50 * 1024 * 1024 + 1, "application/pdf"))).toBe("Ukuran maksimal 50 MB");
        expect(validateQCAttachmentFile(fileOf(10, "text/html"))).toBe("Format harus PDF, JPEG, PNG, atau WebP");
    });
});

describe("QC_DOCUMENT_TYPE labels", () => {
    it("labels every document type in Indonesian, in the order of the contract enum", () => {
        expect(QCAttachmentDocumentType.map((type) => QC_DOCUMENT_TYPE[type])).toEqual(["Surat Jalan", "Packing List", "Lainnya", "Berita Acara"]);
    });

    it("offers the types of an Incoming, without the Berita Acara of a HOLD (lot-inspection BR52)", () => {
        expect(QC_INCOMING_DOCUMENT_TYPE_OPTIONS).toEqual([
            { value: "DELIVERY_NOTE", label: "Surat Jalan" },
            { value: "PACKING_LIST", label: "Packing List" },
            { value: "OTHER", label: "Lainnya" },
        ]);
    });
});

describe("defaultQCAttachmentTitle", () => {
    it("drops the extension and keeps a dot file name", () => {
        expect(defaultQCAttachmentTitle("Surat Jalan 01.pdf")).toBe("Surat Jalan 01");
        expect(defaultQCAttachmentTitle(".env")).toBe(".env");
    });

    it("cuts the title to the contract maximum of 120 characters", () => {
        expect(defaultQCAttachmentTitle(`${"B".repeat(130)}.jpg`)).toBe("B".repeat(120));
    });
});

describe("formatFileSize", () => {
    it("formats bytes, KB, and MB with the Indonesian decimal comma", () => {
        expect(formatFileSize(512)).toBe("512 B");
        expect(formatFileSize(1536)).toBe("1,5 KB");
        expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
    });
});
