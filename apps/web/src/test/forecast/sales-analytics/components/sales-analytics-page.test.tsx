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

const CHANNELS = [{ code: "SHOPEE", name: "Shopee", is_active: true }];

function setup({
    list = queryState(listResponse([salesRow()])),
    summary = queryState(SUMMARY),
    channels = queryState(CHANNELS),
    table = makeTable(),
    permissions = [PERMISSIONS.forecast.read],
} = {}) {
    mocks.useSalesAnalytics.mockReturnValue(list);
    mocks.useSalesAnalyticsSummary.mockReturnValue(summary);
    mocks.useSalesAnalyticsChannels.mockReturnValue(channels);
    mocks.useSalesAnalyticsTableState.mockReturnValue(table);
    render(<TooltipProvider>{withUser(permissions, <SalesAnalyticsPage />)}</TooltipProvider>);
    return { list, summary, channels, table };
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

    it("labels the totals card and the table footer with FG on the all tab", () => {
        setup();

        expect(screen.getByRole("region", { name: "TOTAL ALL MoM FG" })).toBeTruthy();
        expect(screen.getByText("TOTAL ALL FG")).toBeTruthy();
        expect(screen.queryByText("TOTAL ALL HAMPERS")).toBeNull();
    });

    it("labels the totals card and the table footer with Hampers on the hampers tab", () => {
        setup({ table: makeTable({ tab: "hampers" }) });

        expect(screen.getByRole("region", { name: "TOTAL ALL MoM Hampers" })).toBeTruthy();
        expect(screen.getByText("TOTAL ALL HAMPERS")).toBeTruthy();
        expect(screen.queryByRole("region", { name: "TOTAL ALL MoM FG" })).toBeNull();
        expect(screen.queryByText("TOTAL ALL FG")).toBeNull();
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

    it("shows CSV and Print PDF as buttons and no Ekspor popover (AC9)", () => {
        setup();

        expect(screen.getByRole("button", { name: "CSV semua hasil filter" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Print PDF semua hasil filter" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
    });

    it("exports and prints the filtered rows with scope ALL from the URL state (AC7, AC16)", () => {
        const { table } = setup();

        fireEvent.click(screen.getByRole("button", { name: "CSV semua hasil filter" }));
        fireEvent.click(screen.getByRole("button", { name: "Print PDF semua hasil filter" }));

        expect(mocks.exportCsv.mock.calls).toEqual([[expect.objectContaining({ scope: "ALL", query: table.query, selectedIds: [] })]]);
        expect(mocks.printPdf.mock.calls).toEqual([[expect.objectContaining({ scope: "ALL", query: table.query, selectedIds: [] })]]);
    });

    const selectRow = () => fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[1] as HTMLElement);
    const twoRows = () => queryState(listResponse([salesRow(), salesRow({ item_id: "44444444-4444-4444-8444-444444444444", sku: "FG-002" })]));

    it("reads CSV (1) with a selected row, sends its item id, and shows no Aksi menu (AC10, AC16)", () => {
        setup({ list: twoRows() });
        expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();

        selectRow();
        expect(screen.getByText("1 terpilih")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
        expect(screen.getByRole("button", { name: "CSV (1) baris terpilih" }).textContent?.trim()).toBe("CSV (1) baris terpilih");
        fireEvent.click(screen.getByRole("button", { name: "CSV (1) baris terpilih" }));

        expect(mocks.exportCsv.mock.calls).toEqual([[expect.objectContaining({ scope: "SELECTED", selectedIds: ["44444444-4444-4444-8444-444444444444"] })]]);
    });

    it("reads Print PDF (1) with a selected row and prints only the selected FG rows (BR4)", () => {
        setup({ list: twoRows() });

        selectRow();
        expect(screen.getByRole("button", { name: "Print PDF (1) baris terpilih" }).textContent?.trim()).toBe("Print PDF (1) baris terpilih");
        fireEvent.click(screen.getByRole("button", { name: "Print PDF (1) baris terpilih" }));

        expect(mocks.printPdf.mock.calls).toEqual([[expect.objectContaining({ scope: "SELECTED", selectedIds: ["44444444-4444-4444-8444-444444444444"] })]]);
        expect(mocks.exportCsv.mock.calls).toEqual([]);
    });

    it("hides the report actions and the Aksi menu from a user without forecast:read", () => {
        setup({ list: twoRows(), permissions: [] });
        selectRow();

        expect(screen.queryByRole("button", { name: "CSV semua hasil filter" })).toBeNull();
        expect(screen.queryByRole("button", { name: "CSV (1) baris terpilih" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Print PDF (1) baris terpilih" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
    });

    it("shows a channel error with a retry action instead of an empty channel filter (FU04)", () => {
        const channels = queryState(undefined, { isError: true });
        setup({ channels });

        expect(screen.getByText("Channel gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(channels.refetch).toHaveBeenCalledTimes(1);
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
