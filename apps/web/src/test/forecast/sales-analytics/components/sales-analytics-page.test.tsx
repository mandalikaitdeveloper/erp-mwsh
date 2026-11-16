/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { listResponse, makeTable, queryState, salesRow, SUMMARY, withUser } from "./sales-analytics.fixtures";

const mocks = vi.hoisted(() => ({
    useSalesAnalytics: vi.fn(),
    useSalesAnalyticsSummary: vi.fn(),
    useSalesAnalyticsChannels: vi.fn(),
    useSalesAnalyticsTableState: vi.fn(),
    exportCsv: vi.fn(),
    printPdf: vi.fn(),
}));
vi.mock("@/features/forecast/sales-analytics/use.sales-analytics-report", () => ({
    useActionSalesAnalyticsReport: () => ({ isPending: false, exportCsv: mocks.exportCsv, printPdf: mocks.printPdf }),
    toPreparedBy: () => undefined,
}));
vi.mock("@/features/forecast/sales-analytics/use.sales-analytics", () => ({
    useSalesAnalytics: mocks.useSalesAnalytics,
    useSalesAnalyticsSummary: mocks.useSalesAnalyticsSummary,
    useSalesAnalyticsChannels: mocks.useSalesAnalyticsChannels,
}));
vi.mock("@/features/forecast/sales-analytics/use.sales-analytics-table-state", () => ({
    useSalesAnalyticsTableState: mocks.useSalesAnalyticsTableState,
}));

import { SalesAnalyticsPage } from "@/features/forecast/sales-analytics/components";

function setup({ list = queryState(listResponse([salesRow()])), summary = queryState(SUMMARY), table = makeTable(), permissions = [PERMISSIONS.forecast.read] } = {}) {
    mocks.useSalesAnalytics.mockReturnValue(list);
    mocks.useSalesAnalyticsSummary.mockReturnValue(summary);
    mocks.useSalesAnalyticsChannels.mockReturnValue(queryState([{ code: "SHOPEE", name: "Shopee", is_active: true }]));
    mocks.useSalesAnalyticsTableState.mockReturnValue(table);
    render(<TooltipProvider>{withUser(permissions, <SalesAnalyticsPage />)}</TooltipProvider>);
    return { list, summary, table };
}

afterEach(() => vi.resetAllMocks());

describe("SalesAnalyticsPage", () => {
    it("shows the title, both tabs, and the rows of the list", () => {
        setup();

        expect(screen.getByRole("heading", { level: 1, name: "Sales Analytics" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Semua FG" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "Hampers" }).getAttribute("aria-pressed")).toBe("false");
        expect(screen.getByText("FG-001")).toBeTruthy();
    });

    it("switches the tab through the table state (AC2, AC3)", () => {
        const { table } = setup();

        fireEvent.click(screen.getByRole("button", { name: "Hampers" }));

        expect(table.setTab.mock.calls).toEqual([["hampers"]]);
    });

    it("shows a total card per month from the summary, below the filter row (AC11)", () => {
        setup();

        const filterRow = screen.getByRole("group", { name: "Cari dan Filter Sales Analytics" });
        const cards = screen.getByRole("region", { name: "TOTAL ALL MoM FG" });
        expect(within(cards).getByText("Mei 2026")).toBeTruthy();
        expect(within(cards).getByText("12.400 qty")).toBeTruthy();
        expect(within(cards).getByText(/Naik 400 qty \(\+3,3%\)/)).toBeTruthy();
        expect(filterRow.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows the empty text of a tab with no FG and no reset action", () => {
        setup({ list: queryState(listResponse([])) });

        expect(screen.getByText("Belum ada FG di kategori ini")).toBeTruthy();
        expect(screen.getByText("FG muncul di sini setelah tercatat di Master FG.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Reset filter" })).toBeNull();
    });

    it("shows the no-match text with a reset action while a filter is active", () => {
        const { table } = setup({ list: queryState(listResponse([])), table: makeTable({ hasActiveFilter: true, search: "zzz" }) });

        expect(screen.getByText("Tidak ada FG yang cocok")).toBeTruthy();
        expect(screen.getByText("Ubah pencarian atau filter periode dan channel.")).toBeTruthy();
        const resets = screen.getAllByRole("button", { name: "Reset filter" });
        fireEvent.click(resets[resets.length - 1] as HTMLElement);
        expect(table.resetFilters).toHaveBeenCalled();
    });

    it("hides the reset action in the filter row while no filter is active (DS-G01)", () => {
        setup();

        expect(screen.queryByRole("button", { name: "Reset filter" })).toBeNull();
    });

    it("shows the no-period text when the API returns no period", () => {
        setup({ list: queryState({ ...listResponse([]), periods: [] }), summary: queryState({ periods: [], summary: [] }) });

        expect(screen.getByText("Tidak ada periode untuk ditampilkan.")).toBeTruthy();
    });

    it("shows a load error with a retry button for the list and keeps the totals visible", () => {
        const list = { ...queryState(undefined, { isError: true }), isSuccess: false };
        setup({ list });

        expect(screen.getByText("Data Sales Analytics gagal dimuat. Silakan muat ulang.")).toBeTruthy();
        expect(screen.getByText("12.400 qty")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(list.refetch).toHaveBeenCalledTimes(1);
    });

    it("exports and prints the filtered rows with scope ALL from the URL state (AC16)", () => {
        const { table } = setup();

        fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
        fireEvent.click(screen.getByRole("button", { name: "Export hasil filter" }));
        fireEvent.click(screen.getByRole("button", { name: "Print hasil filter" }));

        expect(mocks.exportCsv.mock.calls).toEqual([[expect.objectContaining({ scope: "ALL", query: table.query, selectedIds: [] })]]);
        expect(mocks.printPdf.mock.calls).toEqual([[expect.objectContaining({ scope: "ALL", query: table.query, selectedIds: [] })]]);
    });

    it("shows CSV Terpilih only with a selected row and sends its FG slug (AC16)", () => {
        setup({ list: queryState(listResponse([salesRow(), salesRow({ fg_slug: "fg-borealis", fg_code: "FG-002" })])) });
        expect(screen.queryByRole("button", { name: "CSV Terpilih" })).toBeNull();

        fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[1] as HTMLElement);
        fireEvent.click(screen.getByRole("button", { name: "CSV Terpilih" }));

        expect(screen.getByText("1 terpilih")).toBeTruthy();
        expect(mocks.exportCsv.mock.calls).toEqual([[expect.objectContaining({ scope: "SELECTED", selectedIds: ["fg-borealis"] })]]);
    });

    it("hides the report actions from a user without forecast:read", () => {
        setup({ permissions: [] });

        fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));

        expect(screen.queryByRole("button", { name: "Export hasil filter" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Print hasil filter" })).toBeNull();
    });

    it("shows a load error for the totals and keeps the rows visible", () => {
        const summary = queryState(undefined, { isError: true });
        setup({ summary });

        expect(screen.getByText("Data Sales Analytics gagal dimuat. Silakan muat ulang.")).toBeTruthy();
        expect(screen.getByText("FG-001")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(summary.refetch).toHaveBeenCalledTimes(1);
    });
});
