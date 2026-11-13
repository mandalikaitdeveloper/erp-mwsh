/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";
import type { RequestRMDTO } from "@erp/shared/inventory/rm/rm.schema";

global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
};
window.HTMLElement.prototype.scrollIntoView = vi.fn();
window.HTMLElement.prototype.hasPointerCapture = vi.fn();
window.HTMLElement.prototype.releasePointerCapture = vi.fn();

const supplierState = vi.hoisted(() => ({
    suppliers: [] as Array<{ slug: string; name: string; currency: "IDR" | "USD" | "EUR" | "CNY" | "JPY"; country: string | null }>,
}));

// The supplier table sources its options from the permission-aware supplier hook.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
    useReadableSupplierOptions: () => ({ suppliers: supplierState.suppliers, isLoading: false, isError: false }),
}));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({
    useConvertToIdr: () => ({ idr: null, rate: null, fetched_at: null, stale: false }),
}));

import { RMSupplierTable } from "@/features/inventory/rm/components/rm-supplier-table";

let latestForm: ReturnType<typeof useForm<RequestRMDTO>> | null = null;

function Harness({ defaultValues }: { defaultValues?: Partial<RequestRMDTO> }) {
    const form = useForm<RequestRMDTO>({
        defaultValues: { name: "", unit: "", suppliers: [], ...defaultValues },
    });
    latestForm = form;
    return (
        <FormProvider {...form}>
            <RMSupplierTable />
        </FormProvider>
    );
}

function wrap(children: ReactNode) {
    const qc = new QueryClient();
    const store = createStore();
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

afterEach(() => {
    cleanup();
    latestForm = null;
    supplierState.suppliers = [];
});

describe("RMSupplierTable", () => {
    it("renders empty state + add row button", () => {
        render(wrap(<Harness />));
        expect(screen.getByRole("button", { name: /tambah supplier/i })).toBeTruthy();
    });

    it("adds a row when + Tambah clicked", async () => {
        render(wrap(<Harness />));
        fireEvent.click(screen.getByRole("button", { name: /tambah supplier/i }));
        expect(screen.getAllByRole("row").length).toBeGreaterThanOrEqual(2);
    });

    it("preferred radio is one-of: marking row B preferred unmarks row A", async () => {
        render(
            wrap(
                <Harness
                    defaultValues={{
                        suppliers: [
                            { supplier_slug: "pt-a", currency: "IDR", unit_price: 100, is_preferred: true },
                            { supplier_slug: "pt-b", currency: "IDR", unit_price: 90, is_preferred: false },
                        ],
                    }}
                />,
            ),
        );
        const radios = screen.getAllByRole("radio");
        expect(radios).toHaveLength(2);
        expect((radios[0] as HTMLInputElement).checked).toBe(true);
        fireEvent.click(radios[1]!);
        expect((radios[0] as HTMLInputElement).checked).toBe(false);
        expect((radios[1] as HTMLInputElement).checked).toBe(true);
    });

    it("delete row removes the row from useFieldArray", async () => {
        render(
            wrap(
                <Harness
                    defaultValues={{
                        suppliers: [
                            { supplier_slug: "pt-a", currency: "IDR", unit_price: 100, is_preferred: false },
                        ],
                    }}
                />,
            ),
        );
        const deleteBtn = screen.getByRole("button", { name: /hapus row supplier/i });
        fireEvent.click(deleteBtn);
        expect(screen.queryByRole("radio")).toBeNull();
    });
});

describe("RMSupplierTable currency per row (BR11, AC12)", () => {
    it("opens an existing link with its own currency, not the supplier default", () => {
        supplierState.suppliers = [{ slug: "pt-aroma", name: "PT Aroma", currency: "IDR", country: "Indonesia" }];
        render(
            wrap(
                <Harness
                    defaultValues={{
                        suppliers: [{ supplier_slug: "pt-aroma", currency: "USD", unit_price: 12.5, is_preferred: true }],
                    }}
                />,
            ),
        );
        const select = screen.getByRole("combobox", { name: "Mata uang supplier 1" });
        expect(select.textContent).toContain("USD");
        expect(screen.getByText("$")).toBeTruthy();
    });

    it("defaults the row currency to the picked supplier and lets the user change it", async () => {
        supplierState.suppliers = [
            { slug: "pt-aroma", name: "PT Aroma", currency: "USD", country: "Indonesia" },
            { slug: "cv-wangi", name: "CV Wangi", currency: "IDR", country: "Indonesia" },
        ];
        render(wrap(<Harness />));
        fireEvent.click(screen.getByRole("button", { name: /tambah supplier/i }));
        expect(latestForm?.getValues("suppliers.0.currency")).toBeUndefined();

        fireEvent.click(screen.getByText("Pilih supplier..."));
        fireEvent.click(await screen.findByText("PT Aroma"));
        await waitFor(() => expect(latestForm?.getValues("suppliers.0.currency")).toBe("USD"));
        expect(screen.getByRole("combobox", { name: "Mata uang supplier 1" }).textContent).toContain("USD");

        fireEvent.pointerDown(screen.getByRole("combobox", { name: "Mata uang supplier 1" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
        fireEvent.click(await screen.findByRole("option", { name: "IDR" }));
        await waitFor(() => expect(latestForm?.getValues("suppliers.0.currency")).toBe("IDR"));
        expect(latestForm?.getValues("suppliers.0.supplier_slug")).toBe("pt-aroma");
    });

    it("keeps the row currency when the same supplier is picked again (F1)", async () => {
        supplierState.suppliers = [{ slug: "pt-aroma", name: "PT Aroma", currency: "IDR", country: "Indonesia" }];
        render(
            wrap(
                <Harness
                    defaultValues={{
                        suppliers: [{ supplier_slug: "pt-aroma", currency: "USD", unit_price: 12.5, is_preferred: true }],
                    }}
                />,
            ),
        );
        fireEvent.click(screen.getByText("PT Aroma"));
        const options = await screen.findAllByText("PT Aroma");
        fireEvent.click(options[options.length - 1]!);
        await waitFor(() => expect(latestForm?.getValues("suppliers.0.supplier_slug")).toBe("pt-aroma"));
        expect(latestForm?.getValues("suppliers.0.currency")).toBe("USD");
    });

    it("shows the price prefix of the row currency", () => {
        supplierState.suppliers = [{ slug: "pt-aroma", name: "PT Aroma", currency: "USD", country: null }];
        render(
            wrap(
                <Harness
                    defaultValues={{
                        suppliers: [{ supplier_slug: "pt-aroma", currency: "IDR", unit_price: 185000, is_preferred: false }],
                    }}
                />,
            ),
        );
        expect(screen.getByText("Rp")).toBeTruthy();
        expect(screen.queryByText("$")).toBeNull();
    });
});

describe("RMSupplierTable row limit (rm-supplier-limit BR6)", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
        supplier_slug: `supplier-${index}`, unit_price: 1, currency: "IDR" as const, is_preferred: false,
    }));
    const links = (count: number) => Array.from({ length: count }, (_, index) => ({
        slug: `supplier-${index}`, name: `Supplier ${index}`, currency: "IDR" as const, country: null,
    }));
    function LimitHarness({ rowCount, linkCount = 0 }: { rowCount: number; linkCount?: number }) {
        const form = useForm<RequestRMDTO>({ defaultValues: { name: "", unit: "", suppliers: rows(rowCount) } });
        return (
            <FormProvider {...form}>
                <RMSupplierTable fallbackSuppliers={linkCount > 0 ? links(linkCount) : undefined} />
            </FormProvider>
        );
    }
    const addButton = () => screen.getByRole("button", { name: /tambah supplier/i }) as HTMLButtonElement;

    it("AC8: the add-row button is enabled below 5 rows and disabled at 5, with the limit text", async () => {
        render(wrap(<LimitHarness rowCount={4} />));
        expect(screen.getByText("Maksimal 5 supplier per bahan baku.")).toBeTruthy();
        expect(addButton().disabled).toBe(false);

        fireEvent.click(addButton());

        await waitFor(() => expect(addButton().disabled).toBe(true));
        expect(screen.getAllByLabelText("Hapus row supplier")).toHaveLength(5);
    });

    it("AC9: an RM that loads with 7 links shows its 7 rows, the count text, and a disabled add-row button", () => {
        render(wrap(<LimitHarness rowCount={7} linkCount={7} />));

        expect(screen.getAllByLabelText("Hapus row supplier")).toHaveLength(7);
        expect(screen.getByText("Bahan baku ini punya 7 supplier. Maksimal 5: hapus supplier untuk menambah yang lain.")).toBeTruthy();
        expect(addButton().disabled).toBe(true);
    });

    it("a removed row enables the add-row button again below the loaded link count", async () => {
        render(wrap(<LimitHarness rowCount={7} linkCount={7} />));

        fireEvent.click(screen.getAllByLabelText("Hapus row supplier")[0]!);

        await waitFor(() => expect(addButton().disabled).toBe(false));
    });
});
