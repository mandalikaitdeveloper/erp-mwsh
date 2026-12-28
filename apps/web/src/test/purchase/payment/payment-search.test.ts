import { describe, expect, it } from "vitest";
import {
    PAYMENT_TABS,
    currentPaymentMonth,
    parsePaymentSearch,
    paymentSearchForTab,
} from "@/features/purchase/payment/payment-search";

// 2026-12-28 10:00 in Asia/Jakarta.
const NOW = new Date("2026-12-28T03:00:00Z");

describe("Purchase Payment search (ui.md → filter row)", () => {
    it("defaults: tab terms and set open", () => {
        expect(parsePaymentSearch({}, NOW)).toEqual({ tab: "terms", set: "open" });
        expect(PAYMENT_TABS).toEqual(["terms", "payments", "invoices", "forecast"]);
    });

    it("drops an unknown tab, set, and filter values instead of failing", () => {
        const parsed = parsePaymentSearch({ tab: "x", set: "later", category: "FOOD", currency: "GBP", status: "LOST" }, NOW);
        expect(parsed).toEqual({ tab: "terms", set: "open" });
    });

    it("keeps the shared filters on every tab", () => {
        const parsed = parsePaymentSearch({ tab: "payments", search: "PO-1", category: "IMPORT", supplier_slug: "abc", currency: "USD", set: "all" }, NOW);
        expect(parsed).toEqual({ tab: "payments", search: "PO-1", category: "IMPORT", supplier_slug: "abc", currency: "USD", set: "all" });
    });

    it("keeps status and the due range on the tab terms only", () => {
        const search = { status: "OVERDUE", due_from: "2026-12-01", due_to: "2026-12-31" };
        expect(parsePaymentSearch({ tab: "terms", ...search }, NOW)).toMatchObject(search);
        expect(parsePaymentSearch({ tab: "payments", ...search }, NOW)).toEqual({ tab: "payments", set: "open" });
    });

    it("drops a due range that is not a calendar day or is reversed", () => {
        expect(parsePaymentSearch({ due_from: "2026-02-30" }, NOW)).toEqual({ tab: "terms", set: "open" });
        expect(parsePaymentSearch({ due_from: "2026-12-31", due_to: "2026-12-01" }, NOW)).toEqual({ tab: "terms", set: "open" });
    });

    it("keeps the invoice filter on the tab invoices only; the default `all` is not written", () => {
        expect(parsePaymentSearch({ tab: "invoices", invoice: "missing" }, NOW)).toEqual({ tab: "invoices", set: "open", invoice: "missing" });
        expect(parsePaymentSearch({ tab: "invoices", invoice: "all" }, NOW)).toEqual({ tab: "invoices", set: "open" });
        expect(parsePaymentSearch({ tab: "terms", invoice: "missing" }, NOW)).toEqual({ tab: "terms", set: "open" });
    });

    it("tab forecast: no set, month defaults to the current month in Asia/Jakarta", () => {
        expect(parsePaymentSearch({ tab: "forecast", set: "all" }, NOW)).toEqual({ tab: "forecast", month: "2026-12" });
        expect(currentPaymentMonth(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01");
    });

    it("tab forecast: keeps a later month, falls back for a past or malformed month (D3)", () => {
        expect(parsePaymentSearch({ tab: "forecast", month: "2027-03" }, NOW)).toEqual({ tab: "forecast", month: "2027-03" });
        expect(parsePaymentSearch({ tab: "forecast", month: "2026-11" }, NOW)).toEqual({ tab: "forecast", month: "2026-12" });
        expect(parsePaymentSearch({ tab: "forecast", month: "2026-13" }, NOW)).toEqual({ tab: "forecast", month: "2026-12" });
        expect(parsePaymentSearch({ tab: "terms", month: "2027-03" }, NOW)).toEqual({ tab: "terms", set: "open" });
    });

    it("reads a numeric search text as text and drops one over 100 characters", () => {
        expect(parsePaymentSearch({ search: 123 }, NOW)).toMatchObject({ search: "123" });
        expect(parsePaymentSearch({ search: "x".repeat(101) }, NOW)).toEqual({ tab: "terms", set: "open" });
    });

    it("a bell link opens the tab terms with the PO number (D5)", () => {
        expect(parsePaymentSearch({ tab: "terms", set: "open", search: "PO-2026-001" }, NOW)).toEqual({ tab: "terms", set: "open", search: "PO-2026-001" });
    });

    it("switching a tab keeps the shared filters and drops the filters of the old tab", () => {
        const current = parsePaymentSearch({ tab: "terms", search: "PO", category: "LOCAL", status: "OVERDUE", due_from: "2026-12-01" }, NOW);
        expect(paymentSearchForTab(current, "payments", NOW)).toEqual({ tab: "payments", set: "open", search: "PO", category: "LOCAL" });
        expect(paymentSearchForTab(current, "forecast", NOW)).toEqual({ tab: "forecast", month: "2026-12", search: "PO", category: "LOCAL" });
    });
});
