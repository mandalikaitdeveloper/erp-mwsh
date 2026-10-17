import { describe, it, expect } from "vitest";
import {
    getSafeDownloadUrl,
    validateRejectAttachment,
    MAX_REJECT_ATTACHMENT_SIZE_BYTES,
    isRejectReversable,
    getConditionBalanceLabels,
} from "@/features/inventory/fg/stock/reject/components/reject-guards";


describe("reject-guards", () => {
    describe("getSafeDownloadUrl (F1 URL guard)", () => {
        it("accepts valid https URL", () => {
            const result = getSafeDownloadUrl("https://storage.flamboyan.id/attachments/reject-1.pdf");
            expect(result).not.toBeNull();
            expect(result?.protocol).toBe("https:");
            expect(result?.href).toBe("https://storage.flamboyan.id/attachments/reject-1.pdf");
        });

        it("accepts valid http URL", () => {
            const result = getSafeDownloadUrl("http://localhost:9000/bucket/reject-1.png");
            expect(result).not.toBeNull();
            expect(result?.protocol).toBe("http:");
        });

        it("rejects javascript: scheme URL", () => {
            const result = getSafeDownloadUrl("javascript:alert(document.domain)");
            expect(result).toBeNull();
        });

        it("rejects data: URI scheme", () => {
            const result = getSafeDownloadUrl("data:text/html,<script>alert(1)</script>");
            expect(result).toBeNull();
        });

        it("rejects invalid URL string", () => {
            expect(getSafeDownloadUrl("not-a-url")).toBeNull();
            expect(getSafeDownloadUrl("")).toBeNull();
        });
    });

    describe("validateRejectAttachment (F2 size/type guard)", () => {
        it("accepts valid PDF within 50 MiB limit", () => {
            const file = {
                name: "surat-jalan.pdf",
                size: 10 * 1024 * 1024,
                type: "application/pdf",
            };
            const result = validateRejectAttachment(file);
            expect(result.valid).toBe(true);
        });

        it("accepts valid image within 50 MiB limit", () => {
            const file = {
                name: "foto-rusak.png",
                size: 2 * 1024 * 1024,
                type: "image/png",
            };
            const result = validateRejectAttachment(file);
            expect(result.valid).toBe(true);
        });

        it("accepts boundary size exactly 50 MiB", () => {
            const file = {
                name: "evidence.webp",
                size: MAX_REJECT_ATTACHMENT_SIZE_BYTES,
                type: "image/webp",
            };
            const result = validateRejectAttachment(file);
            expect(result.valid).toBe(true);
        });

        it("rejects file larger than 50 MiB", () => {
            const file = {
                name: "huge-dump.pdf",
                size: MAX_REJECT_ATTACHMENT_SIZE_BYTES + 1,
                type: "application/pdf",
            };
            const result = validateRejectAttachment(file);
            expect(result.valid).toBe(false);
            if (!result.valid) {
                expect(result.error).toContain("50 MB");
            }
        });

        it("rejects unsupported file type/extension", () => {
            const file = {
                name: "malicious.exe",
                size: 1024,
                type: "application/x-msdownload",
            };
            const result = validateRejectAttachment(file);
            expect(result.valid).toBe(false);
            if (!result.valid) {
                expect(result.error).toContain("tidak didukung");
            }
        });
    });

    describe("isRejectReversable (F12)", () => {
        it("returns true only for POSTED RECLASSIFY with no reversal relations", () => {
            expect(
                isRejectReversable({
                    status: "POSTED",
                    operation: "RECLASSIFY",
                    reversed_by: null,
                    reversal_of: null,
                }),
            ).toBe(true);
        });

        it("returns false when operation is REVERSAL", () => {
            expect(
                isRejectReversable({
                    status: "POSTED",
                    operation: "REVERSAL",
                    reversed_by: null,
                    reversal_of: null,
                }),
            ).toBe(false);
        });

        it("returns false when status is not POSTED", () => {
            expect(
                isRejectReversable({
                    status: "REVERSED",
                    operation: "RECLASSIFY",
                    reversed_by: null,
                    reversal_of: null,
                }),
            ).toBe(false);
        });

        it("returns false when reversed_by is present", () => {
            expect(
                isRejectReversable({
                    status: "POSTED",
                    operation: "RECLASSIFY",
                    reversed_by: { slug: "rev-1", document_number: "REV-001" },
                    reversal_of: null,
                }),
            ).toBe(false);
        });

        it("returns false when reversal_of is present", () => {
            expect(
                isRejectReversable({
                    status: "POSTED",
                    operation: "RECLASSIFY",
                    reversed_by: null,
                    reversal_of: { slug: "orig-1", document_number: "REJ-001" },
                }),
            ).toBe(false);
        });

        it("returns false for null or undefined", () => {
            expect(isRejectReversable(null)).toBe(false);
            expect(isRejectReversable(undefined)).toBe(false);
        });
    });

    describe("getConditionBalanceLabels (F14 balance labels)", () => {
        it("returns GOOD (Berkurang) and REJECT (Bertambah) for standard reject reclassification", () => {
            const labels = getConditionBalanceLabels(
                {
                    good: { before: 100, after: 90 },
                    reject: { before: 0, after: 10 },
                },
                "RECLASSIFY",
            );
            expect(labels.goodLabel).toBe("GOOD (Berkurang)");
            expect(labels.rejectLabel).toBe("REJECT (Bertambah)");
        });

        it("returns GOOD (Bertambah) and REJECT (Berkurang) for reversal document", () => {
            const labels = getConditionBalanceLabels(
                {
                    good: { before: 90, after: 100 },
                    reject: { before: 10, after: 0 },
                },
                "REVERSAL",
            );
            expect(labels.goodLabel).toBe("GOOD (Bertambah)");
            expect(labels.rejectLabel).toBe("REJECT (Berkurang)");
        });

        it("handles unchanged balances gracefully", () => {
            const labels = getConditionBalanceLabels(
                {
                    good: { before: 50, after: 50 },
                    reject: { before: 5, after: 5 },
                },
                "OTHER",
            );
            expect(labels.goodLabel).toBe("GOOD (Tetap)");
            expect(labels.rejectLabel).toBe("REJECT (Tetap)");
        });
    });
});


