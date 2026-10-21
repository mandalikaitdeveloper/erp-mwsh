/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseRmAnchorGroupPreviewDTO } from "@erp/shared/forecast/rm/anchor-group.schema";

const mockPreview: ResponseRmAnchorGroupPreviewDTO = {
    group_id: 1,
    group_name: "Kertas Absorb 0.6MM",
    month: 10,
    year: 2026,
    anchor_unit_label: "lembar",
    members: [
        {
            rm_slug: "rm-member-1",
            rm_barcode: "RM002",
            rm_name: "Kertas Tester 1",
            fg_net_demand: 1000,
            rm_uncovered_need: 2500,
            yield_per_anchor_unit: 2.5,
            sheets: 1000,
        },
    ],
    anchor: {
        rm_slug: "rm-absorb-06",
        rm_barcode: "RM001",
        rm_name: "Kertas Absorb",
        sheets: 2197.27,
        packs: 21.97,
        stock_unit_need: 784.74,
    },
};

const hookState = vi.hoisted(() => ({
    data: null as ResponseRmAnchorGroupPreviewDTO | null,
    isLoading: false,
    isError: false,
}));

vi.mock("@/features/forecast/settings/use.anchor-group", () => ({
    useAnchorGroupPreview: () => ({
        data: hookState.data,
        isLoading: hookState.isLoading,
        isError: hookState.isError,
    }),
}));

import { AnchorGroupPreviewDialog } from "@/features/forecast/settings/components/anchor-group-preview-dialog";

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                {ui}
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

describe("AnchorGroupPreviewDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        hookState.data = mockPreview;
        hookState.isLoading = false;
        hookState.isError = false;
    });

    test("formats AC1 numbers with 2 decimals and uses neutral UOM label (C4, C9)", () => {
        renderWithProviders(
            <AnchorGroupPreviewDialog
                groupId={1}
                groupName="Kertas Absorb 0.6MM"
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        // AC1 assertions: 2.197,27 lembar · 21,97 pack · 784,74 satuan stok RM
        expect(screen.getByText(/2\.197,27\s+lembar/)).toBeTruthy();
        expect(screen.getByText(/21,97\s+pack/)).toBeTruthy();
        expect(screen.getByText(/784,74\s+satuan stok RM/)).toBeTruthy();
        // KG must not appear
        expect(screen.queryByText(/KG/)).toBeNull();
    });

    test("connects month and year labels to combobox triggers (C12)", () => {
        renderWithProviders(
            <AnchorGroupPreviewDialog
                groupId={1}
                groupName="Kertas Absorb 0.6MM"
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        const monthSelect = screen.getByRole("combobox", { name: /Bulan/i });
        const yearSelect = screen.getByRole("combobox", { name: /Tahun/i });

        expect(monthSelect).toBeTruthy();
        expect(yearSelect).toBeTruthy();
    });
});
