/** @vitest-environment jsdom */
import React from "react";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useActionIssuanceReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    useActionIssuanceRekapReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    buildIssuanceReportRequest: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
    useRMIssuanceTableState: vi.fn(),
    useRMIssuanceQuery: vi.fn(),
    useActionRMIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
    useFormRMIssuance: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/rm/components/form/bulk-save-dialog", () => ({
    BulkSaveDialog: ({ open, defaultPeriod }: { open: boolean; defaultPeriod: { year: number; month: number } }) =>
        open ? (
            <>
                <div>Catat Pengeluaran RM</div>
                <span data-testid="bulk-default-period">{defaultPeriod.year}-{defaultPeriod.month}</span>
            </>
        ) : null,
}));

vi.mock("@/features/inventory/issuance/rm/components/form/lock-dialog", () => ({
    LockDialog: ({ open, defaultPeriod }: { open: boolean; defaultPeriod: { year: number; month: number } }) =>
        open ? (
            <>
                <div>Kunci / Buka Kunci Pengeluaran</div>
                <span data-testid="lock-default-period">{defaultPeriod.year}-{defaultPeriod.month}</span>
            </>
        ) : null,
}));

// The list screen shows only while RM Issuance is enabled (BR4); the info page is tested in rm-issuance-disabled.test.tsx.
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => true }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search }: { children: React.ReactNode; to: string; search?: unknown }) => (
        <a href={to} data-search={JSON.stringify(search ?? null)}>{children}</a>
    ),
}));

import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";
import * as hooks from "@/features/inventory/issuance/rm/use.issuance";

const sampleRow = {
    rm_slug: "rm-01",
    rm_barcode: "RM-001",
    rm_name: "Alkohol 96%",
    rm_unit: "L",
    period_qtys: [{ year: 2026, month: 7, qty: 12.5 }],
    channels: [{ code: "WEB", name: "Web" }],
    total_qty: 12.5,
    locked_at: null,
    locked_by: null,
    updated_at: new Date("2026-07-22"),
};

describe("RMIssuanceList", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(hooks.useRMIssuanceTableState).mockReturnValue({
            search: "",
            setSearch: vi.fn(),
            sortBy: "total_qty",
            sortOrder: "desc",
            queryParams: { take: 10, page: 1, sortBy: "total_qty", sortOrder: "desc" },
            patch: vi.fn(),
            setPage: vi.fn(),
            setPageSize: vi.fn(),
            setChannel: vi.fn(),
            resetFilters: vi.fn(),
            hasActiveFilters: false,
            channel_code: undefined,
        } as never);
        vi.mocked(hooks.useRMIssuanceQuery).mockReturnValue({
            data: [sampleRow],
            meta: { items: [sampleRow], total: 1, page: 1, take: 10 },
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn(),
        } as never);
        vi.mocked(hooks.useActionRMIssuance).mockReturnValue({
            lock: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as never,
            exportCsv: { mutate: vi.fn(), isPending: false } as never,
            exportRekapCsv: { mutate: vi.fn(), isPending: false } as never,
        });
        vi.mocked(hooks.useActiveChannels).mockReturnValue({
            options: [{ value: "WEB", label: "Web" }],
            isLoading: false,
            isError: false,
        });
    });

    describe("latest closed period (frozen at 2026-11-12, Jakarta)", () => {
        beforeEach(() => {
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(new Date("2026-11-12T05:00:00Z"));
        });
        afterEach(() => {
            vi.useRealTimers();
        });

        function withEndFilter(end_year: number, end_month: number) {
            const state = vi.mocked(hooks.useRMIssuanceTableState)();
            vi.mocked(hooks.useRMIssuanceTableState).mockReturnValue({
                ...state,
                queryParams: { ...state.queryParams, end_year, end_month },
            } as never);
        }

        test("default list range is the 7 months ending at the latest closed period", () => {
            render(<RMIssuanceList />);
            expect(screen.getByText("April 2026")).toBeTruthy();
            expect(screen.getByText("Oktober 2026")).toBeTruthy();
            expect(screen.queryByText("Desember 2026")).toBeNull();
        });

        test("rekap link starts at the latest closed period", () => {
            render(<RMIssuanceList />);
            const link = screen.getByRole("link", { name: "Rekap Pivot" });
            expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toMatchObject({ year: 2026, month: 10 });
        });

        test("dialogs default to the latest closed period without an end filter", () => {
            render(<RMIssuanceList />);
            fireEvent.click(screen.getByRole("button", { name: /catat/i }));
            expect(screen.getByTestId("bulk-default-period").textContent).toBe("2026-10");
        });

        test("dialogs default to the latest closed period when the end filter is later", () => {
            withEndFilter(2026, 12);
            render(<RMIssuanceList />);
            fireEvent.click(screen.getByRole("button", { name: /catat/i }));
            expect(screen.getByTestId("bulk-default-period").textContent).toBe("2026-10");
        });

        test("dialogs default to the end filter when it is earlier", () => {
            withEndFilter(2026, 5);
            render(<RMIssuanceList />);
            fireEvent.click(screen.getAllByRole("button", { name: /kunci/i })[0]!);
            expect(screen.getByTestId("lock-default-period").textContent).toBe("2026-5");
        });
    });

    test("renders the RM product row", () => {
        render(<RMIssuanceList />);
        expect(screen.getByText("Alkohol 96%")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("opens the bulk-save dialog when Catat is clicked", async () => {
        render(<RMIssuanceList />);
        const catatBtn = screen.getByRole("button", { name: /catat/i });
        fireEvent.click(catatBtn);
        await waitFor(() => {
            expect(screen.getByText("Catat Pengeluaran RM")).toBeTruthy();
        });
    });

    test("opens the lock dialog when Kunci is clicked", async () => {
        render(<RMIssuanceList />);
        const lockBtns = screen.getAllByRole("button", { name: /kunci/i });
        fireEvent.click(lockBtns[0]);
        await waitFor(() => {
            expect(screen.getByText("Kunci / Buka Kunci Pengeluaran")).toBeTruthy();
        });
    });

    test("search input calls setSearch on change", () => {
        const setSearch = vi.fn();
        vi.mocked(hooks.useRMIssuanceTableState).mockReturnValue({
            ...vi.mocked(hooks.useRMIssuanceTableState)(),
            search: "",
            setSearch,
        } as never);

        render(<RMIssuanceList />);
        const searchInput = screen.getByPlaceholderText("Cari nama atau barcode...");
        fireEvent.change(searchInput, { target: { value: "alkohol" } });
        expect(setSearch).toHaveBeenCalledWith("alkohol");
    });

    test("reset filter button is invisible when hasActiveFilters is false", () => {
        render(<RMIssuanceList />);
        const resetBtn = screen.getByTestId("reset-filter-btn");
        expect(resetBtn.className).toContain("invisible");
    });

    test("reset filter button calls resetFilters when active", () => {
        const resetFilters = vi.fn();
        vi.mocked(hooks.useRMIssuanceTableState).mockReturnValue({
            ...vi.mocked(hooks.useRMIssuanceTableState)(),
            hasActiveFilters: true,
            resetFilters,
        } as never);

        render(<RMIssuanceList />);
        const resetBtn = screen.getByTestId("reset-filter-btn");
        fireEvent.click(resetBtn);
        expect(resetFilters).toHaveBeenCalled();
    });
});
