import { describe, expect, it } from "vitest";
import { validateConditionFile } from "@/features/warehouse/item-stock/condition/condition-files";

describe("condition attachment", () => {
    it("accepts PDF and rejects unsupported files", () => {
        expect(validateConditionFile(new File(["a"], "a.pdf", { type: "application/pdf" }))).toBeNull();
        expect(validateConditionFile(new File(["a"], "a.txt", { type: "text/plain" }))).toBe("File harus PDF, JPEG, PNG, atau WebP.");
    });
    it("enforces the shared size and all accepted MIME types", () => {
        for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) expect(validateConditionFile(new File(["a"], "x", { type }))).toBeNull();
        const oversized = new File([new Uint8Array(50 * 1024 * 1024 + 1)], "x.pdf", { type: "application/pdf" });
        expect(validateConditionFile(oversized)).toBe("File terlalu besar. Maksimal 50 MB.");
    });
    it("rejects an empty file", () => {
        expect(validateConditionFile(new File([], "a.pdf", { type: "application/pdf" }))).toBe("File kosong.");
    });
});
