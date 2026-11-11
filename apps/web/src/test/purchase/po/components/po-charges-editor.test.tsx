// @vitest-environment jsdom
import { useEffect } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

// FQ03 (CODE fe r2 F4): mock the feature hook, not the service below it.
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([
        { slug: "freight", name: "Ongkir", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
        { slug: "ppn-masukan", name: "PPN Masukan", treatment: "INPUT_VAT", billed_by: "SUPPLIER" },
        { slug: "diskon", name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER" },
    ]) };
});

import { POChargesEditor } from "@/features/purchase/po/components/form/po-charges-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

function Harness({ charges = [], flags = {}, categoryError = false, sectionError }: {
    charges?: PurchaseOrderFormValues["charges"];
    flags?: Partial<Pick<PurchaseOrderFormValues, "no_additional_charges" | "vat_exempt">>;
    categoryError?: boolean;
    sectionError?: string;
}) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { charges, ...flags } });
    useEffect(() => {
        if (categoryError) form.setError("charges.0.category_slug", { type: "server", message: "Jenis biaya wajib dipilih" });
        if (sectionError) form.setError("charges", { type: "server", message: sectionError });
    }, [categoryError, sectionError, form]);
    return <FormProvider {...form}><POChargesEditor subtotal={10000} currency="IDR" /></FormProvider>;
}

const row = (patch: Partial<NonNullable<PurchaseOrderFormValues["charges"]>[number]> = {}) =>
    ({ label: "Ongkir", charge_type: "PERCENT" as const, percent_value: "11", fixed_amount: "", category_slug: "freight", ...patch });

beforeEach(() => vi.clearAllMocks());

describe("POChargesEditor", () => {
    test("adds and previews a percentage charge", async () => {
        render(<Harness charges={[row({ category_slug: "legacy-other" })]} />, { wrapper });
        expect(screen.getByText(/1\.100/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getAllByPlaceholderText(/label biaya/i)).toHaveLength(2);
    });

    // s1-F1: the draft editor had no category picker, so a new charge could not get a category.
    test("every charge row has a category picker", () => {
        render(<Harness charges={[row()]} />, { wrapper });
        expect(screen.getByText("Jenis biaya 1")).toBeDefined();
    });

    test("a new row gets a picker too", () => {
        render(<Harness />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getByText("Jenis biaya 1")).toBeDefined();
    });

    test("the category error of a row is rendered", () => {
        render(<Harness charges={[row({ category_slug: "" })]} categoryError />, { wrapper });
        expect(screen.getByText("Jenis biaya wajib dipilih")).toBeDefined();
    });

    describe("discount row (po-discount AC15, ui.md)", () => {
        const discount = (patch: Partial<NonNullable<PurchaseOrderFormValues["charges"]>[number]> = {}) =>
            row({ label: "Diskon", charge_type: "FIXED", percent_value: "", fixed_amount: "1000", category_slug: "diskon", treatment: "DISCOUNT", ...patch });

        test("shows the row amount with a minus sign", () => {
            render(<Harness charges={[discount()]} />, { wrapper });
            expect(within(screen.getByRole("row", { name: "Biaya 1" })).getByText("− Rp1.000")).toBeDefined();
        });

        test("a percent charge beside a discount is computed from net goods; a plain amount keeps no sign", () => {
            render(<Harness charges={[discount(), row({ label: "PPN", category_slug: "ppn-masukan", treatment: "INPUT_VAT", percent_value: "11" })]} />, { wrapper });
            // subtotal 10000 − discount 1000 = 9000; 11% of 9000 = 990
            expect(screen.getByText("Rp990")).toBeDefined();
            expect(screen.queryByText("Rp1.100")).toBeNull();
        });

        test("takes the sign from the treatment, never from the label (N6)", () => {
            render(<Harness charges={[discount({ category_slug: "freight", treatment: "LANDED_COST" })]} />, { wrapper });
            expect(screen.queryByText(/^−/)).toBeNull();
            expect(within(screen.getByRole("row", { name: "Biaya 1" })).getByText("Rp1.000")).toBeDefined();
        });

        // BR8, AC10: the draft save gives the row the master pair, so the preview already subtracts.
        test("a row with a LANDED_COST snapshot of a category that is now DISCOUNT shows the deduction", () => {
            render(<Harness charges={[discount({ treatment: "LANDED_COST" })]} />, { wrapper });
            expect(within(screen.getByRole("row", { name: "Biaya 1" })).getByText("− Rp1.000")).toBeDefined();
        });

        test("the summary lists the Diskon line and the supplier payable", () => {
            render(<Harness charges={[discount(), row({ label: "PPN", category_slug: "ppn-masukan", treatment: "INPUT_VAT", percent_value: "11" })]} />, { wrapper });
            const summary = screen.getByLabelText("Ringkasan biaya");
            expect(summary.textContent).toContain("Subtotal");
            expect(summary.textContent).toContain("Rp10.000");
            expect(summary.textContent).toContain("Diskon");
            expect(summary.textContent).toContain("− Rp1.000");
            expect(summary.textContent).toContain("Tagihan supplier");
            expect(summary.textContent).toContain("Rp9.990");
        });

        test("no summary without a discount row", () => {
            render(<Harness charges={[row()]} />, { wrapper });
            expect(screen.queryByLabelText("Ringkasan biaya")).toBeNull();
        });

        test("warns while the discounts are more than the subtotal", () => {
            render(<Harness charges={[discount({ fixed_amount: "20000" })]} />, { wrapper });
            expect(screen.getByText("Diskon melebihi nilai barang").getAttribute("role")).toBe("alert");
        });

        test("shows the server error of the charge section (PO_DISCOUNT_EXCEEDS_SUBTOTAL)", () => {
            render(<Harness charges={[discount()]} sectionError="Diskon melebihi nilai barang" />, { wrapper });
            expect(screen.getByText("Diskon melebihi nilai barang").getAttribute("role")).toBe("alert");
        });

        test("picking the Diskon category turns the row into a deduction", async () => {
            render(<Harness charges={[row({ label: "", category_slug: "", percent_value: "", fixed_amount: "500", charge_type: "FIXED" })]} />, { wrapper });
            const picker = screen.getByRole("combobox", { name: /Jenis biaya 1/ });
            await waitFor(() => expect(picker.hasAttribute("disabled")).toBe(false));
            fireEvent.click(picker);
            fireEvent.click(await screen.findByText("Diskon"));
            await waitFor(() => expect(within(screen.getByRole("row", { name: "Biaya 1" })).getByText("− Rp500")).toBeDefined());
        });
    });

    test("picking an INPUT_VAT category turns Non-PPN off (BR14)", async () => {
        render(<Harness charges={[row()]} flags={{ vat_exempt: true }} />, { wrapper });
        expect(screen.getByRole("switch", { name: "Non-PPN" }).getAttribute("aria-checked")).toBe("true");
        const picker = screen.getByRole("combobox", { name: /Jenis biaya 1/ });
        await waitFor(() => expect(picker.hasAttribute("disabled")).toBe(false));
        fireEvent.click(picker);
        fireEvent.click(await screen.findByText("PPN Masukan"));
        await waitFor(() => expect(screen.getByRole("switch", { name: "Non-PPN" }).getAttribute("aria-checked")).toBe("false"));
    });
});
