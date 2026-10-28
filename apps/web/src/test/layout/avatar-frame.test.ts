import { describe, expect, it } from "vitest";
import { hasSparkleFrame } from "@/components/layout/avatar-frame";

describe("hasSparkleFrame", () => {
    it("matches the listed account, ignoring case and spaces", () => {
        expect(hasSparkleFrame("pian.purchaseexim@mandalika.web.id")).toBe(true);
        expect(hasSparkleFrame("  Pian.PurchaseExim@Mandalika.web.id ")).toBe(true);
    });
    it("rejects other accounts, look-alike emails, and missing emails", () => {
        expect(hasSparkleFrame("someone@mandalika.web.id")).toBe(false);
        expect(hasSparkleFrame("xpian.purchaseexim@mandalika.web.id")).toBe(false);
        expect(hasSparkleFrame("pian.purchaseexim@mandalika.web.id.evil.com")).toBe(false);
        expect(hasSparkleFrame("pian.purchaseexim@mandalika.com")).toBe(false);
        expect(hasSparkleFrame("pian@mandalika.web.id")).toBe(false);
        expect(hasSparkleFrame(null)).toBe(false);
        expect(hasSparkleFrame(undefined)).toBe(false);
        expect(hasSparkleFrame("")).toBe(false);
    });
});
