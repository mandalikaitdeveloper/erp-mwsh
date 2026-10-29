// @vitest-environment jsdom
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import { POChargesEditor } from "@/features/purchase/po/components/form/po-charges-editor";
import { PoChargeFlagSwitches } from "@/features/purchase/po/components/charge-flag-switches";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const noCharges = { noAdditionalCharges: false, vatExempt: false };

describe("PoChargeFlagSwitches (BR11)", () => {
    test("both switches work without charges and report the changed pair", () => {
        const onChange = vi.fn();
        render(<PoChargeFlagSwitches flags={noCharges} charges={[]} onChange={onChange} />);
        fireEvent.click(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }));
        expect(onChange).toHaveBeenLastCalledWith({ noAdditionalCharges: true, vatExempt: false });
        fireEvent.click(screen.getByRole("switch", { name: "Non-PPN" }));
        expect(onChange).toHaveBeenLastCalledWith({ noAdditionalCharges: false, vatExempt: true });
    });

    test("a charge row disables 'Tanpa biaya tambahan' and says why", () => {
        render(<PoChargeFlagSwitches flags={noCharges} charges={[{ treatment: "LANDED_COST" }]} onChange={vi.fn()} />);
        expect(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("switch", { name: "Non-PPN" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByText("Hapus semua biaya untuk mengaktifkan.")).toBeDefined();
    });

    test("an INPUT_VAT charge disables 'Non-PPN' too", () => {
        render(<PoChargeFlagSwitches flags={noCharges} charges={[{ treatment: "INPUT_VAT" }]} onChange={vi.fn()} />);
        expect(screen.getByRole("switch", { name: "Non-PPN" }).hasAttribute("disabled")).toBe(true);
    });
});

// FQ03 (CODE fe r2 F4): mock the feature hook, not the service below it.
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});

function Editor({ values }: { values: Partial<PurchaseOrderFormValues> }) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { charges: [], no_additional_charges: false, vat_exempt: false, ...values } });
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
    return <QueryClientProvider client={client}><FormProvider {...form}><POChargesEditor subtotal={1000} currency="IDR" /></FormProvider></QueryClientProvider>;
}

describe("POChargesEditor switches", () => {
    test("adding a charge turns 'Tanpa biaya tambahan' off (the switch turns off on a conflicting charge)", () => {
        render(<Editor values={{ no_additional_charges: true }} />);
        const noCharges = screen.getByRole("switch", { name: "Tanpa biaya tambahan" });
        expect(noCharges.getAttribute("aria-checked")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }).getAttribute("aria-checked")).toBe("false");
        expect(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }).hasAttribute("disabled")).toBe(true);
    });

    test("adding a charge keeps 'Non-PPN' while the charge is not VAT", () => {
        render(<Editor values={{ vat_exempt: true }} />);
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getByRole("switch", { name: "Non-PPN" }).getAttribute("aria-checked")).toBe("true");
    });

    test("a loaded INPUT_VAT charge shows 'Non-PPN' disabled", () => {
        render(<Editor values={{ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "", category_slug: "ppn", treatment: "INPUT_VAT" }] }} />);
        expect(screen.getByRole("switch", { name: "Non-PPN" }).hasAttribute("disabled")).toBe(true);
    });
});
