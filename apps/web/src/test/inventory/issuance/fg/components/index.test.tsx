/** @vitest-environment jsdom */
import React from "react";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/inventory/issuance/fg/use.issuance", () => ({
    useActionIssuanceReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    useActionIssuanceRekapReport: () => ({ exportCsvSnapshot: vi.fn(), printPdfSnapshot: vi.fn(), isPending: false }),
    buildIssuanceReportRequest: vi.fn(),
    buildIssuanceRekapReportRequest: vi.fn(),
    useIssuanceTableState: vi.fn(),
    useIssuanceQuery: vi.fn(),
    useActionIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
    useFormIssuance: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/fg/components/form/bulk-save-dialog", () => ({
    BulkSaveDialog: ({ open, defaultPeriod }: { open: boolean; defaultPeriod: { year: number; month: number } }) =>
        open ? (
            <>
                <div>Catat Pengeluaran FG</div>
                <span data-testid="bulk-default-period">{defaultPeriod.year}-{defaultPeriod.month}</span>
            </>
        ) : null,
}));

vi.mock("@/features/inventory/issuance/fg/components/form/lock-dialog", () => ({
    LockDialog: ({ open, defaultPeriod }: { open: boolean; defaultPeriod: { year: number; month: number } }) =>
        open ? (
            <>
                <div>Kunci / Buka Kunci Pengeluaran</div>
                <span data-testid="lock-default-period">{defaultPeriod.year}-{defaultPeriod.month}</span>
            </>
        ) : null,
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search }: { children: React.ReactNode; to: string; search?: unknown }) => (
        <a href={to} data-search={JSON.stringify(search ?? null)}>{children}</a>
    ),
}));

import { IssuanceList } from "@/features/inventory/issuance/fg/components";
import * as hooks from "@/features/inventory/issuance/fg/use.issuance";

const sampleRow = {
    fg_slug: "fg-01",
    fg_code: "PRF-01",
    fg_name: "Parfum Flamboyan",
    fg_size: 50,
    period_qtys: [{ year: 2026, month: 7, qty: 120 }],
    channels: [{ code: "OFFLINE", name: "Offline" }],
    total_qty: 120,
    locked_at: null,
    locked_by: null,
    updated_at: new Date("2026-07-22"),
};

describe("IssuanceList", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(hooks.useIssuanceTableState).mockReturnValue({
            search: "",
            setSearch: vi.fn(),
            sortBy: "total_qty",
            sortOrder: "desc",
            onSort: vi.fn(),
            queryParams: { take: 10, page: 1, sortBy: "total_qty", sortOrder: "desc" },
            patch: vi.fn(),
            setPage: vi.fn(),
            setPageSize: vi.fn(),
            setChannel: vi.fn(),
            resetFilters: vi.fn(),
            hasActiveFilters: false,
            channel_code: undefined,
        } as never);
        vi.mocked(hooks.useIssuanceQuery).mockReturnValue({
            data: [sampleRow],
            meta: { items: [sampleRow], total: 1, page: 1, take: 10 },
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn(),
        } as never);
        vi.mocked(hooks.useActionIssuance).mockReturnValue({
            lock: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as never,
            exportCsv: { mutate: vi.fn(), isPending: false } as never,
            exportRekapCsv: { mutate: vi.fn(), isPending: false } as never,
        });
        vi.mocked(hooks.useActiveChannels).mockReturnValue({
            options: [{ value: "OFFLINE", label: "Offline" }],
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
            const state = vi.mocked(hooks.useIssuanceTableState)();
            vi.mocked(hooks.useIssuanceTableState).mockReturnValue({
                ...state,
                queryParams: { ...state.queryParams, end_year, end_month },
            } as never);
        }

        test("default list range is the 7 months ending at the latest closed period", () => {
            render(<IssuanceList />);
            expect(screen.getByText("April 2026")).toBeTruthy();
            expect(screen.getByText("Oktober 2026")).toBeTruthy();
            expect(screen.queryByText("Desember 2026")).toBeNull();
        });

        test("rekap link starts at the latest closed period", () => {
            render(<IssuanceList />);
            const link = screen.getByRole("link", { name: "Rekap Pivot" });
            expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toMatchObject({ year: 2026, month: 10 });
        });

        test("dialogs default to the latest closed period without an end filter", () => {
            render(<IssuanceList />);
            fireEvent.click(screen.getByRole("button", { name: /catat/i }));
            expect(screen.getByTestId("bulk-default-period").textContent).toBe("2026-10");
        });

        test("dialogs default to the latest closed period when the end filter is later", () => {
            withEndFilter(2026, 12);
            render(<IssuanceList />);
            fireEvent.click(screen.getByRole("button", { name: /catat/i }));
            expect(screen.getByTestId("bulk-default-period").textContent).toBe("2026-10");
        });

        test("dialogs default to the end filter when it is earlier", () => {
            withEndFilter(2026, 5);
            render(<IssuanceList />);
            fireEvent.click(screen.getAllByRole("button", { name: /kunci/i })[0]!);
            expect(screen.getByTestId("lock-default-period").textContent).toBe("2026-5");
        });
    });

    test("renders the FG product row", () => {
        render(<IssuanceList />);
        expect(screen.getByText("Parfum Flamboyan")).toBeTruthy();
        expect(screen.getByText("PRF-01")).toBeTruthy();
    });

    test("opens the bulk-save dialog when Catat is clicked", async () => {
        render(<IssuanceList />);
        const catatBtn = screen.getByRole("button", { name: /catat/i });
        fireEvent.click(catatBtn);
        await waitFor(() => {
            expect(screen.getByText("Catat Pengeluaran FG")).toBeTruthy();
        });
    });

    test("opens the lock dialog when Kunci is clicked", async () => {
        render(<IssuanceList />);
        const lockBtns = screen.getAllByRole("button", { name: /kunci/i });
        fireEvent.click(lockBtns[0]);
        await waitFor(() => {
            expect(screen.getByText("Kunci / Buka Kunci Pengeluaran")).toBeTruthy();
        });
    });

    test("search input calls setSearch on change", () => {
        const setSearch = vi.fn();
        vi.mocked(hooks.useIssuanceTableState).mockReturnValue({
            ...vi.mocked(hooks.useIssuanceTableState)(),
            search: "",
            setSearch,
        } as never);

        render(<IssuanceList />);
        const searchInput = screen.getByPlaceholderText("Cari nama produk...");
        fireEvent.change(searchInput, { target: { value: "parfum" } });
        expect(setSearch).toHaveBeenCalledWith("parfum");
    });

    test("reset filter button is invisible when hasActiveFilters is false", () => {
        render(<IssuanceList />);
        const resetBtn = screen.getByTestId("reset-filter-btn");
        expect(resetBtn.className).toContain("invisible");
    });

    test("reset filter button calls resetFilters when active", () => {
        const resetFilters = vi.fn();
        vi.mocked(hooks.useIssuanceTableState).mockReturnValue({
            ...vi.mocked(hooks.useIssuanceTableState)(),
            hasActiveFilters: true,
            resetFilters,
        } as never);

        render(<IssuanceList />);
        const resetBtn = screen.getByTestId("reset-filter-btn");
        fireEvent.click(resetBtn);
        expect(resetFilters).toHaveBeenCalled();
    });
    test("selection survives pagination and clears the complete set", () => {
        const view = render(<IssuanceList />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        const tableState = vi.mocked(hooks.useIssuanceTableState)();
        const queryState = vi.mocked(hooks.useIssuanceQuery)(tableState.queryParams);
        vi.mocked(hooks.useIssuanceTableState).mockReturnValue({ ...tableState, queryParams: { ...tableState.queryParams, page: 2 } });
        vi.mocked(hooks.useIssuanceQuery).mockReturnValue({ ...queryState, data: [{ ...sampleRow, fg_slug: "fg-02", fg_code: "PRF-02" }] } as never);
        view.rerender(<IssuanceList />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        expect(screen.getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
        expect(screen.getByText("Terpilih").previousElementSibling?.textContent).toBe("2");
        fireEvent.click(screen.getByRole("button", { name: "Batal pilih" }));
        expect(screen.queryByRole("button", { name: "CSV Terpilih" })).toBeNull();
        expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("data-state")).toBe("unchecked");
        vi.mocked(hooks.useIssuanceTableState).mockReturnValue(tableState);
        vi.mocked(hooks.useIssuanceQuery).mockReturnValue(queryState);
        view.rerender(<IssuanceList />);
        expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("data-state")).toBe("unchecked");
    });

});
