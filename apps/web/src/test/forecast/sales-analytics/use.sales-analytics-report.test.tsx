/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { errorAtom } from "@/shared/store";
import type { AuthUser } from "@/features/auth/auth.schema";

vi.mock("@/features/forecast/sales-analytics/sales-analytics.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    channels: vi.fn(),
    exportReportCsv: vi.fn(),
    report: vi.fn(),
}));
const tableReportMocks = vi.hoisted(() => ({ downloadTableReportCsv: vi.fn() }));
vi.mock("@/lib/utils/table-report", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/utils/table-report")>()),
    downloadTableReportCsv: tableReportMocks.downloadTableReportCsv,
}));
const hostMocks = vi.hoisted(() => ({ printTableReportInHost: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printTableReportInHost: hostMocks.printTableReportInHost }));

import * as salesAnalyticsService from "@/features/forecast/sales-analytics/sales-analytics.service";
import { renderSalesAnalyticsReport } from "@/features/forecast/sales-analytics/sales-analytics-print";
import {
    buildSalesAnalyticsReportRequest,
    toPreparedBy,
    toReportColumnKeys,
    useActionSalesAnalyticsReport,
} from "@/features/forecast/sales-analytics/use.sales-analytics-report";

const QUERY = {
    tab: "hampers" as const,
    search: "aurora",
    start_year: 2026,
    start_month: 4,
    end_year: 2026,
    end_month: 5,
    channel_codes: "SHOPEE,TOKPED",
    sort_by: "name" as const,
    sort_order: "asc" as const,
    page: 3,
    take: 50,
};

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper };
}

afterEach(() => vi.resetAllMocks());

const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_B = "22222222-2222-4222-8222-222222222222";

describe("toReportColumnKeys", () => {
    it("maps the visible table columns to the report column keys", () => {
        expect(toReportColumnKeys(["select", "product", "period_2026_4", "period_2026_5", "total_quantity"])).toEqual([
            "fg_code",
            "fg_name",
            "category_name",
            "fg_size",
            "unit_name",
            "qty_2026_04",
            "mom_2026_04",
            "qty_2026_05",
            "mom_2026_05",
            "total_quantity",
        ]);
    });

    it("keeps the order of the visible columns and drops hidden ones", () => {
        expect(toReportColumnKeys(["total_quantity", "period_2026_12"])).toEqual(["total_quantity", "qty_2026_12", "mom_2026_12"]);
    });

    it("returns no list when the visible columns are unknown, so the server sends every column", () => {
        expect(toReportColumnKeys(undefined)).toBeUndefined();
        expect(toReportColumnKeys(["select", "actions"])).toBeUndefined();
    });
});

describe("buildSalesAnalyticsReportRequest", () => {
    it("builds the ALL request from the URL state without page and take", () => {
        const request = buildSalesAnalyticsReportRequest({ scope: "ALL", query: QUERY, columnIds: ["product", "total_quantity"], selectedIds: ["fg-x"] });

        expect(request).toEqual({
            scope: "ALL",
            query: {
                tab: "hampers",
                search: "aurora",
                start_year: 2026,
                start_month: 4,
                end_year: 2026,
                end_month: 5,
                channel_codes: "SHOPEE,TOKPED",
                sort_by: "name",
                sort_order: "asc",
            },
            columns: ["fg_code", "fg_name", "category_name", "fg_size", "unit_name", "total_quantity"],
        });
    });

    it("sends the selected item ids once for SELECTED", () => {
        const request = buildSalesAnalyticsReportRequest({ scope: "SELECTED", query: QUERY, selectedIds: [ITEM_A, ITEM_B, ITEM_A] });

        expect(request.scope === "SELECTED" ? request.selected_ids : []).toEqual([ITEM_A, ITEM_B]);
    });

    it("leaves the columns out when no column list is known", () => {
        const query = { tab: "all" as const, sort_by: "total_quantity" as const, sort_order: "desc" as const, page: 1, take: 25 };

        expect(buildSalesAnalyticsReportRequest({ scope: "ALL", query, selectedIds: [] })).toEqual({
            scope: "ALL",
            query: { tab: "all", sort_by: "total_quantity", sort_order: "desc" },
        });
    });
});

describe("toPreparedBy", () => {
    it("builds the print signature from the signed-in user", () => {
        const user: AuthUser = {
            id: "u1",
            email: "a@b.com",
            status: "ACTIVE",
            role: "STAFF",
            permissions: [],
            profile: { first_name: "Mika", last_name: "Aditya", photo: null },
        };

        expect(toPreparedBy(user)).toEqual({ fullName: "Mika Aditya", position: "STAFF", division: "" });
        expect(toPreparedBy(null)).toBeUndefined();
    });
});

describe("useActionSalesAnalyticsReport", () => {
    it("downloads the CSV of the request built at click time", async () => {
        const { wrapper } = makeWrapper();
        const blob = new Blob(["a"]);
        vi.mocked(salesAnalyticsService.exportReportCsv).mockResolvedValueOnce(blob);
        const { result } = renderHook(() => useActionSalesAnalyticsReport(), { wrapper });

        await act(async () => {
            await result.current.exportCsv({ scope: "ALL", query: QUERY, columnIds: ["total_quantity"], selectedIds: [] });
        });

        // The mutation also passes its own context as a second argument; the request is the first.
        expect(vi.mocked(salesAnalyticsService.exportReportCsv).mock.calls.map(([body]) => body)).toEqual([
            { scope: "ALL", query: { tab: "hampers", search: "aurora", start_year: 2026, start_month: 4, end_year: 2026, end_month: 5, channel_codes: "SHOPEE,TOKPED", sort_by: "name", sort_order: "asc" }, columns: ["total_quantity"] },
        ]);
        expect(tableReportMocks.downloadTableReportCsv.mock.calls).toEqual([[blob, "sales-analytics.csv"]]);
    });

    it("prints in the host tab and loads the report of the request", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(salesAnalyticsService.report).mockResolvedValueOnce({
            title: "Sales Analytics",
            columns: [{ key: "fg_code", label: "Kode" }],
            rows: [{ fg_code: "FG-001" }],
            total: 1,
            periods: [],
            total_row: { fg_code: "TOTAL ALL FG" },
        });
        hostMocks.printTableReportInHost.mockImplementation(async (load: () => Promise<unknown>) => {
            await load();
        });
        const { result } = renderHook(() => useActionSalesAnalyticsReport(), { wrapper });

        const preparedBy = { fullName: "Mika Aditya", position: "STAFF", division: "" };

        await act(async () => {
            await result.current.printPdf({ scope: "SELECTED", query: QUERY, selectedIds: [ITEM_A], preparedBy });
        });

        expect(vi.mocked(salesAnalyticsService.report).mock.calls.map(([body]) => body)).toEqual([
            {
                scope: "SELECTED",
                query: { tab: "hampers", search: "aurora", start_year: 2026, start_month: 4, end_year: 2026, end_month: 5, channel_codes: "SHOPEE,TOKPED", sort_by: "name", sort_order: "asc" },
                selected_ids: [ITEM_A],
            },
        ]);
        expect(hostMocks.printTableReportInHost.mock.calls).toEqual([[expect.any(Function), preparedBy, renderSalesAnalyticsReport]]);
    });

    it("shows the error toast and stays usable when the export fails", async () => {
        const { store, wrapper } = makeWrapper();
        vi.mocked(salesAnalyticsService.exportReportCsv).mockRejectedValueOnce(new Error("Data terlalu besar. Persempit filter; maksimal 50.000 baris."));
        const { result } = renderHook(() => useActionSalesAnalyticsReport(), { wrapper });

        await act(async () => {
            await result.current.exportCsv({ scope: "ALL", query: QUERY, selectedIds: [] });
        });

        await waitFor(() => expect(store.get(errorAtom)?.message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris."));
        expect(result.current.isPending).toBe(false);
        expect(tableReportMocks.downloadTableReportCsv).not.toHaveBeenCalled();
    });
});
