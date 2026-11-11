// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { POPaymentTermsEditor } from "@/features/purchase/po/components/form/po-payment-terms-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function Harness({ terms = [] }: { terms?: PurchaseOrderFormValues["payment_terms"] }) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { payment_terms: terms } });
    return <FormProvider {...form}><POPaymentTermsEditor payableTotal={10000} currency="IDR" /></FormProvider>;
}

describe("POPaymentTermsEditor", () => {
    test("previews terms and warns when they are unbalanced", async () => {
        render(<Harness terms={[{ percent_of_total: "30", due_date: "2026-10-01" }]} />);
        expect(screen.getByText(/3\.000/)).toBeDefined();
        expect(screen.getByText(/harus tepat 100/i)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /tambah termin/i }));
        expect(screen.getAllByLabelText(/jatuh tempo termin/i)).toHaveLength(2);
    });
});
