// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { AmendSummary } from "@/features/purchase/po/components/actions/amend-summary";
import type { AmendTotals } from "@/features/purchase/po/po-amend-calc";

const totals = (patch: Partial<AmendTotals> = {}): AmendTotals => ({
    subtotal: 0, chargeTotal: 0, total: 0, totalIdr: 0, supplierPayable: 0, supplierPayableIdr: 0, thirdParty: 0, thirdPartyIdr: 0,
    discount: 0, discountIdr: 0, netGoods: 0, discountExceedsSubtotal: false, ...patch,
});

describe("AmendSummary", () => {
    test("formats the Total IDR row in rupiah even for a USD PO (Codex F4)", () => {
        render(<AmendSummary
            before={totals({ subtotal: 1.35, total: 1.35, totalIdr: 21600, supplierPayable: 1.35, supplierPayableIdr: 21600, netGoods: 1.35 })}
            after={totals({ subtotal: 1.5, total: 1.5, totalIdr: 24000, supplierPayable: 1.5, supplierPayableIdr: 24000, netGoods: 1.5 })}
            beforeCurrency="USD" afterCurrency="USD" />);
        expect(screen.getByText("Rp21.600 →")).toBeDefined();
        expect(screen.getByText("Rp24.000")).toBeDefined();
        expect(screen.queryByText(/\$21\.600/)).toBeNull();
    });

    // po-discount AC15, ui.md: the summary shows the discount as a deduction under the subtotal.
    test("shows the Diskon row with a minus sign, before and after", () => {
        render(<AmendSummary
            before={totals({ subtotal: 1_000_000, total: 1_000_000, supplierPayable: 1_000_000, netGoods: 1_000_000 })}
            after={totals({ subtotal: 1_000_000, discount: 100_000, netGoods: 900_000, total: 900_000, supplierPayable: 900_000 })}
            beforeCurrency="IDR" afterCurrency="IDR" />);
        const field = screen.getByText("Diskon").parentElement;
        expect(field?.textContent).toContain("Rp0 →");
        expect(field?.textContent).toContain("− Rp100.000");
    });

    test("hides the Diskon row when neither side has a discount", () => {
        render(<AmendSummary before={totals({ subtotal: 10 })} after={totals({ subtotal: 10 })} beforeCurrency="IDR" afterCurrency="IDR" />);
        expect(screen.queryByText("Diskon")).toBeNull();
    });

    test("shows the minus on the before side when the amend removes the discount", () => {
        render(<AmendSummary
            before={totals({ subtotal: 1000, discount: 100, netGoods: 900, total: 900, supplierPayable: 900 })}
            after={totals({ subtotal: 1000, netGoods: 1000, total: 1000, supplierPayable: 1000 })}
            beforeCurrency="IDR" afterCurrency="IDR" />);
        expect(screen.getByText("Diskon").parentElement?.textContent).toContain("− Rp100 →");
    });

    test("the Biaya row holds the charges that are not discounts", () => {
        render(<AmendSummary
            before={totals({ subtotal: 1000, netGoods: 1000, total: 1000, supplierPayable: 1000 })}
            after={totals({ subtotal: 1000, discount: 100, netGoods: 900, chargeTotal: 99, total: 999, supplierPayable: 999 })}
            beforeCurrency="IDR" afterCurrency="IDR" />);
        expect(screen.getByText("Biaya").parentElement?.textContent).toContain("Rp99");
    });
});
