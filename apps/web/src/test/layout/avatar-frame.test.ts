import { describe, expect, it } from "vitest";
import { hasZeusFrame } from "@/components/layout/avatar-frame";

describe("hasZeusFrame", () => {
    it("matches the listed account, ignoring case and spaces", () => {
        expect(hasZeusFrame("pian.purchaseexim@mandalika.web.id")).toBe(true);
        expect(hasZeusFrame("  Pian.PurchaseExim@Mandalika.web.id ")).toBe(true);
    });
    it("rejects other accounts, look-alike emails, and missing emails", () => {
        expect(hasZeusFrame("someone@mandalika.web.id")).toBe(false);
        expect(hasZeusFrame("xpian.purchaseexim@mandalika.web.id")).toBe(false);
        expect(hasZeusFrame("pian.purchaseexim@mandalika.web.id.evil.com")).toBe(false);
        expect(hasZeusFrame("pian.purchaseexim@mandalika.com")).toBe(false);
        expect(hasZeusFrame("pian@mandalika.web.id")).toBe(false);
        expect(hasZeusFrame(null)).toBe(false);
        expect(hasZeusFrame(undefined)).toBe(false);
        expect(hasZeusFrame("")).toBe(false);
    });
});
