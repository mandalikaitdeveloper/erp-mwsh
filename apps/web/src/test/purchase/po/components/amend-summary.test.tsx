// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { AmendSummary } from "@/features/purchase/po/components/actions/amend-summary";

describe("AmendSummary", () => {
    test("formats the Total IDR row in rupiah even for a USD PO (Codex F4)", () => {
        render(<AmendSummary
            before={{ subtotal: 1.35, chargeTotal: 0, total: 1.35, totalIdr: 21600, supplierPayable: 1.35, supplierPayableIdr: 21600, thirdParty: 0, thirdPartyIdr: 0, discount: 0, discountIdr: 0, netGoods: 1.35, discountExceedsSubtotal: false }}
            after={{ subtotal: 1.5, chargeTotal: 0, total: 1.5, totalIdr: 24000, supplierPayable: 1.5, supplierPayableIdr: 24000, thirdParty: 0, thirdPartyIdr: 0, discount: 0, discountIdr: 0, netGoods: 1.5, discountExceedsSubtotal: false }}
            beforeCurrency="USD" afterCurrency="USD" />);
        expect(screen.getByText("Rp21.600 →")).toBeDefined();
        expect(screen.getByText("Rp24.000")).toBeDefined();
        expect(screen.queryByText(/\$21\.600/)).toBeNull();
    });
});
