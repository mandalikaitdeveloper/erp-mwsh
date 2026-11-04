/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";

// The supplier table sources its options from the permission-aware supplier hook.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
    useReadableSupplierOptions: vi.fn().mockReturnValue({ suppliers: [], isLoading: false, isError: false }),
}));

import { RMSupplierTable } from "@/features/inventory/rm/components/rm-supplier-table";

function Harness({ defaultValues }: { defaultValues?: any }) {
    const form = useForm({ defaultValues: { suppliers: [], ...defaultValues } });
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
                            { supplier_slug: "pt-a", unit_price: 100, is_preferred: true },
                            { supplier_slug: "pt-b", unit_price: 90, is_preferred: false },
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
                            { supplier_slug: "pt-a", unit_price: 100, is_preferred: false },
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
