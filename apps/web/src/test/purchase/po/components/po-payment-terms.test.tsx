// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { POPaymentTermsEditor } from "@/features/purchase/po/components/form/po-payment-terms-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";
import { AmendPaymentTerms } from "@/features/purchase/po/components/actions/amend-payment-terms";
import type { AmendFormValues } from "@/features/purchase/po/components/actions/amend-form";
import type { AmendTermRow } from "@/features/purchase/po/po-amend-calc";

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

describe("AmendPaymentTerms locked terms (AC15)", () => {
    const Amend = ({ terms }: { terms: AmendTermRow[] }) => {
        const form = useForm<AmendFormValues>({ defaultValues: { terms } as AmendFormValues });
        return <FormProvider {...form}><AmendPaymentTerms terms={terms} percentages={terms.map(() => 50)} currency="IDR" error={null} onChange={() => undefined} onAdd={() => undefined} onRemove={() => undefined} /></FormProvider>;
    };

    test("a closed term and a term paid in part show their lock; an untouched term can be removed", () => {
        render(<Amend terms={[
            { slug: "a", amount: 1000, due_date: "2027-03-01", locked: true },
            { slug: "b", amount: 1000, due_date: "2027-04-01", locked: true, partlyPaid: true },
            { slug: "c", amount: 1000, due_date: "2027-05-01", locked: false },
        ]} />);
        expect(screen.getByText("Lunas · Terkunci")).toBeDefined();
        expect(screen.getByText("Dibayar Sebagian · Terkunci")).toBeDefined();
        expect((screen.getByLabelText("Nominal termin 2") as HTMLInputElement).readOnly).toBe(true);
        expect(screen.queryByRole("button", { name: "Hapus termin 2" })).toBeNull();
        expect(screen.getByRole("button", { name: "Hapus termin 3" })).toBeDefined();
    });
});
