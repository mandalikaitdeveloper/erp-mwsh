// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form/main";
import { PoFormSummary } from "@/features/purchase/po/components/form/po-form-summary";
import { summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

afterEach(cleanup);

function Harness({ showReason, discount = 0 }: { showReason: boolean; discount?: number }) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { items: [] } });
    const scopes = summarizeChargeScopes(10000, discount > 0 ? [{ charge_type: "FIXED", fixed_amount: discount, treatment: "DISCOUNT" }, { charge_type: "FIXED", fixed_amount: 1100, treatment: "INPUT_VAT" }] : [{ charge_type: "FIXED", fixed_amount: 1100, treatment: "INPUT_VAT" }], 1);
    return <Form methods={form}><PoFormSummary currency="IDR" scopes={scopes} vat={1100} showReason={showReason} /></Form>;
}

// Replaces the wizard summary step of N10 (the section "Ringkasan" of BR7).
describe("PoFormSummary", () => {
    test("shows subtotal, charges, VAT, total, and the supplier payable", () => {
        render(<Harness showReason={false} />);
        expect(screen.getByText("Subtotal")).toBeDefined();
        expect(screen.getByText("Biaya")).toBeDefined();
        expect(screen.getByText("PPN")).toBeDefined();
        expect(screen.getByText("Total")).toBeDefined();
        expect(screen.getByText("Tagihan supplier")).toBeDefined();
        // Subtotal 10,000, charges 0, VAT 1,100; the total and the supplier payable are both 11,100.
        expect(screen.getByText("Rp10.000")).toBeDefined();
        expect(screen.getByText("Rp1.100")).toBeDefined();
        expect(screen.getAllByText("Rp11.100")).toHaveLength(2);
    });

    test("shows a discount row with a minus sign", () => {
        render(<Harness showReason={false} discount={500} />);
        expect(screen.getByText("Diskon")).toBeDefined();
        expect(screen.getByText("- Rp500")).toBeDefined();
    });

    test("the change reason shows in edit mode only (BR13)", () => {
        const { unmount } = render(<Harness showReason={false} />);
        expect(screen.queryByLabelText(/alasan perubahan/i)).toBeNull();
        unmount();
        render(<Harness showReason />);
        expect(screen.getByLabelText(/alasan perubahan/i)).toBeDefined();
    });
});
