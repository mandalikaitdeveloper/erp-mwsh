// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PoChargeBreakdownCard } from "@/features/purchase/po/components/po-charge-breakdown-card";
import { buildPurchaseOrder } from "../fixtures";

const zero = { amount: 0, amount_idr: 0 };
const base = buildPurchaseOrder({ status: "ORDERED", payment_terms: [{ percent_of_total: 50, due_date: "2026-11-01" }, { percent_of_total: 50, due_date: "2026-12-01" }] });
const withTerms = (amounts: [number, number]) => ({
    ...base,
    supplier_payable_amount: 1110, supplier_payable_amount_idr: 1110, total_amount: 1160, total_amount_idr: 1160,
    charge_breakdown: { third_party: { amount: 50, amount_idr: 50 }, landed_cost: { amount: 1050, amount_idr: 1050 }, input_vat: { amount: 110, amount_idr: 110 }, prepaid_tax: zero, period_expense: zero },
    payment_terms: (base.payment_terms ?? []).map((term, index) => ({ ...term, amount: amounts[index]!, amount_idr: amounts[index]! })),
});

describe("PoChargeBreakdownCard", () => {
    test("no mismatch note when the terms add up to the supplier payable", () => {
        render(<PoChargeBreakdownCard po={withTerms([555, 555])} />);
        expect(screen.getByText("Rincian Akuntansi")).toBeDefined();
        expect(screen.queryByText(/berbeda dari tagihan supplier/)).toBeNull();
    });

    test("flags terms that no longer add up to the supplier payable (e.g. after a remainder cancel)", () => {
        render(<PoChargeBreakdownCard po={withTerms([555, 600])} />);
        expect(screen.getByText(/berbeda dari tagihan supplier/)).toBeDefined();
    });

    // po-discount BR7, ui.md: the card gets the line "Diskon" from `charge_discount`; its landed cost already has the deduction.
    describe("discount line (charge_discount)", () => {
        const withDiscount = (currency: "IDR" | "USD" = "IDR") => buildPurchaseOrder({
            status: "ORDERED", currency,
            charge_discount: { amount: 100, amount_idr: currency === "IDR" ? 100 : 1_600_000 },
            charge_breakdown: { third_party: zero, landed_cost: { amount: 900, amount_idr: currency === "IDR" ? 900 : 14_400_000 }, input_vat: zero, prepaid_tax: zero, period_expense: zero },
            supplier_payable_amount: 900,
        });

        test("shows the Diskon line with a minus sign, read from charge_discount", () => {
            render(<PoChargeBreakdownCard po={withDiscount()} />);
            fireEvent.click(screen.getByRole("button", { name: "Rincian Akuntansi" }));
            expect(screen.getByText("Diskon").nextSibling?.textContent).toBe("− Rp100");
        });

        test("shows the landed cost as the server sent it, with the deduction in it", () => {
            render(<PoChargeBreakdownCard po={withDiscount()} />);
            fireEvent.click(screen.getByRole("button", { name: "Rincian Akuntansi" }));
            expect(screen.getByText("Landed cost").nextSibling?.textContent).toBe("Rp900");
        });

        test("shows the IDR equivalent of the discount for a foreign currency", () => {
            render(<PoChargeBreakdownCard po={withDiscount("USD")} />);
            fireEvent.click(screen.getByRole("button", { name: "Rincian Akuntansi" }));
            expect(screen.getByText("Diskon").nextSibling?.textContent).toBe("− $100,00(− Rp1.600.000)");
        });

        test("shows no Diskon line when the PO has no discount (charge_discount is absent)", () => {
            render(<PoChargeBreakdownCard po={withTerms([555, 555])} />);
            fireEvent.click(screen.getByRole("button", { name: "Rincian Akuntansi" }));
            expect(screen.queryByText("Diskon")).toBeNull();
        });
    });
});
