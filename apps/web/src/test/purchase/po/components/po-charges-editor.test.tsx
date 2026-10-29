// @vitest-environment jsdom
import { useEffect } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const category = (slug: string, name: string, treatment: string) => ({
    id: 1, slug, name, treatment, billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null,
    is_active: true, is_system: false, created_at: new Date(), updated_at: new Date(),
});
vi.mock("@/features/master/charge-category/charge-category.service", () => ({
    list: () => Promise.resolve({ items: [category("freight", "Ongkir", "LANDED_COST"), category("ppn-masukan", "PPN Masukan", "INPUT_VAT")], total: 2, page: 1, take: 500, query: {} }),
}));

import { POChargesEditor } from "@/features/purchase/po/components/form/po-charges-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

function Harness({ charges = [], flags = {}, categoryError = false }: {
    charges?: PurchaseOrderFormValues["charges"];
    flags?: Partial<Pick<PurchaseOrderFormValues, "no_additional_charges" | "vat_exempt">>;
    categoryError?: boolean;
}) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { charges, ...flags } });
    useEffect(() => {
        if (categoryError) form.setError("charges.0.category_slug", { type: "server", message: "Jenis biaya wajib dipilih" });
    }, [categoryError, form]);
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
