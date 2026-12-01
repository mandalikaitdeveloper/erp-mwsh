/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
    ResponseItemStockItemDTO,
    ResponseItemStockReportDTO,
    ResponseItemStockSummaryItemDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { StockDaftar } from "@/features/warehouse/item-stock/stock/components/stock-daftar";
import { StockRingkasan } from "@/features/warehouse/item-stock/stock/components/stock-ringkasan";
import {
    StockDaftarReportButtons,
    StockRingkasanReportButtons,
} from "@/features/warehouse/item-stock/stock/components/stock-report-buttons";
import { ItemStockRouteSearchSchema } from "@/features/warehouse/item-stock/stock/stock-state";
import { ApiClientError } from "@/lib/api";
import * as printHost from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";

// The report prints through the noopener host path, as the item and forecast reports do (FS03, L057). The spy
// checks that entry point. jsdom has BroadcastChannel and randomUUID, so the real host path would open a host
// tab; the spy hands the call to the popup stand-in below, which receives the HTML.
vi.mock("@/lib/utils/print-host", async () => {
    const { printTableReport } = await import("@/lib/utils/table-report");
    return { printTableReportInHost: vi.fn(printTableReport) };
});

// The buttons run the real report hook. Only the service below it is faked, so the test reads the body the
// screen sends, the popup the print writes, and the error text the toast holds (AC49–AC61).
const api = vi.hoisted(() => ({ granted: new Set<string>() }));

const service = vi.hoisted(() => ({
    reportCsv: vi.fn(),
    report: vi.fn(),
    summaryReportCsv: vi.fn(),
    summaryReport: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));

vi.mock("@/features/warehouse/item-stock/stock/stock.service", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...service,
}));

// The tab screens read the list through these hooks. The report hooks stay real, so the buttons send the body.
const hooks = vi.hoisted(() => ({
    useItemStockList: vi.fn(),
    useItemStockSummary: vi.fn(),
    useItemStockLocations: vi.fn(),
}));

vi.mock("@/features/warehouse/item-stock/stock/use.stock", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...hooks,
}));

const DAFTAR_REPORT: ResponseItemStockReportDTO = {
    title: "Stok FG Item",
    columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }],
    rows: [{ sku: "GOR-30", name: "Gorden <Biru>" }],
    total: 1,
};

const RINGKASAN_REPORT: ResponseItemStockReportDTO = {
    title: "Ringkasan Stok FG Item",
    columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }, { key: "period_2026-10_total", label: "Fisik Okt 2026" }],
    rows: [{ sku: "GOR-30", name: "Gorden Biru", "period_2026-10_total": 12 }],
    total: 1,
};

let store: ReturnType<typeof createStore>;
let popup: { closed: boolean; opener: unknown; document: { write: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }; focus: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };

beforeEach(() => {
    store = createStore();
    api.granted = new Set<string>([PERMISSIONS.warehouse.itemStockFgRead]);
    popup = {
        closed: false,
        opener: undefined,
        document: { write: vi.fn(), close: vi.fn() },
        focus: vi.fn(),
        close: vi.fn(),
    };
    // reason: jsdom has no window.open; the popup is a stand-in with the members printTableReport uses.
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:stok-item"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    service.reportCsv.mockResolvedValue(new Blob(["csv"], { type: "text/csv" }));
    service.summaryReportCsv.mockResolvedValue(new Blob(["csv"], { type: "text/csv" }));
    service.report.mockResolvedValue(DAFTAR_REPORT);
    service.summaryReport.mockResolvedValue(RINGKASAN_REPORT);
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

// A fresh QueryClient and jotai store per render: the report hooks use useMutation and the toast atoms.
function withProviders(ui: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return (
        <QueryClientProvider client={client}>
            <Provider store={store}>{ui}</Provider>
        </QueryClientProvider>
    );
}

function renderDaftar(search: Record<string, unknown>, visibleColumnIds: string[], type: "fg" | "rm" = "fg") {
    return render(withProviders(
        <StockDaftarReportButtons type={type} search={ItemStockRouteSearchSchema.parse(search)} visibleColumnIds={visibleColumnIds} />,
    ));
}

function renderRingkasan(search: Record<string, unknown>, visibleColumnIds: string[], heldPeriods: string[] = []) {
    return render(withProviders(
        <StockRingkasanReportButtons
            type="fg"
            search={ItemStockRouteSearchSchema.parse(search)}
            visibleColumnIds={visibleColumnIds}
            heldPeriods={heldPeriods}
        />,
    ));
}

describe("Daftar report buttons", () => {
    it("shows CSV and Print PDF to a user with the read key of the type (AC49)", () => {
        renderDaftar({}, ["sku"]);

        expect(screen.getByRole("button", { name: /^CSV/ })).toBeDefined();
        expect(screen.getByRole("button", { name: /^Print PDF/ })).toBeDefined();
    });

    it("sends the search, the month, the filter, and the visible columns in table order on CSV (AC49)", async () => {
        renderDaftar(
            { search: "GOR", period_month: "2026-11", location_slug: "gfg-sby", stock_condition: "GOOD" },
            ["total_qty", "sku", "location-gfg-sby", "good_qty", "name"],
        );

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.reportCsv).toHaveBeenCalledTimes(1));
        expect(service.reportCsv).toHaveBeenCalledWith("fg", {
            query: {
                search: "GOR",
                period_month: "2026-11",
                location_slug: "gfg-sby",
                stock_condition: "GOOD",
                sortBy: "sku",
                sortOrder: "asc",
            },
            columns: ["total_qty", "sku", "location_gfg-sby", "good_qty", "name"],
        });
    });

    it("prints the same rows and the visible columns in the print window (AC50)", async () => {
        renderDaftar({ period_month: "2026-11" }, ["sku", "name"]);

        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));

        await waitFor(() => expect(popup.document.write).toHaveBeenCalledTimes(1));
        expect(service.report).toHaveBeenCalledWith("fg", {
            query: { period_month: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: ["sku", "name"],
        });
        const html = String(popup.document.write.mock.calls[0]?.[0]);
        expect(html).toContain("<th>SKU</th><th>Nama</th>");
        expect(html).toContain("GOR-30");
        expect(html).toContain("Gorden &lt;Biru&gt;");
    });

    it("prints through the host print path, and the cells stay escaped (FS03)", async () => {
        renderDaftar({ period_month: "2026-11" }, ["sku", "name"]);

        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));

        await waitFor(() => expect(printHost.printTableReportInHost).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(popup.document.write).toHaveBeenCalledTimes(1));
        const html = String(popup.document.write.mock.calls[0]?.[0]);
        expect(html).toContain("Gorden &lt;Biru&gt;");
        expect(html).not.toContain("<Biru>");
    });

    it("shows the 400 text of an oversize report in an error toast (AC51)", async () => {
        const text = "Data terlalu besar. Persempit filter; maksimal 50.000 baris.";
        service.reportCsv.mockRejectedValueOnce(new ApiClientError(400, text));
        renderDaftar({ period_month: "2026-11" }, ["sku"]);

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe(text));
    });

    it("shows the report rate-limit text for any 429, whatever the server message (AC54)", async () => {
        const text = "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi.";
        service.report.mockRejectedValueOnce(new ApiClientError(429, "Too many requests", { code: "RATE_LIMIT_EXCEEDED" }));
        renderDaftar({ period_month: "2026-11" }, ["sku"]);

        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe(text));
        expect(popup.close).toHaveBeenCalledTimes(1);
    });

    it("shows no report button without the read key of the type (AC53)", () => {
        api.granted = new Set<string>([PERMISSIONS.warehouse.itemStockRmRead]);
        renderDaftar({}, ["sku"], "fg");

        expect(screen.queryByRole("button", { name: /^CSV/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Print PDF/ })).toBeNull();
    });
});

describe("Ringkasan report buttons", () => {
    const ringkasanSearch = { tab: "ringkasan", search: "GOR", period_month: "2026-10", period_month_to: "2026-11" };
    const ringkasanColumns = ["sku", "name", "month-2026-10", "month-2026-11"];

    it("sends the range, the search, and the month columns in table order on CSV (AC55)", async () => {
        renderRingkasan(ringkasanSearch, ringkasanColumns);

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.summaryReportCsv).toHaveBeenCalledTimes(1));
        expect(service.summaryReportCsv).toHaveBeenCalledWith("fg", {
            query: { search: "GOR", period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: [
                "sku", "name",
                "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
                "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_reject",
            ],
        });
    });

    it("sends the Hold column only for the month where a row holds some (BR36, AC55)", async () => {
        renderRingkasan(ringkasanSearch, ringkasanColumns, ["2026-11"]);

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.summaryReportCsv).toHaveBeenCalledTimes(1));
        expect(service.summaryReportCsv).toHaveBeenCalledWith("fg", {
            query: { search: "GOR", period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: [
                "sku", "name",
                "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
                "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_hold", "period_2026-11_reject",
            ],
        });
    });

    it("prints the same rows and the month columns in the print window (AC61)", async () => {
        renderRingkasan(ringkasanSearch, ["sku", "name", "month-2026-10"]);

        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));

        await waitFor(() => expect(popup.document.write).toHaveBeenCalledTimes(1));
        const html = String(popup.document.write.mock.calls[0]?.[0]);
        expect(html).toContain("<th>SKU</th><th>Nama</th><th>Fisik Okt 2026</th>");
        expect(html).toContain("GOR-30");
        expect(html).toContain(">12</td>");
    });
});

// The tab screens mount the buttons in the toolbar. The body follows the columns the real table shows, in table order.
describe("tab screens mount the report buttons", () => {
    const LOCATION = { slug: "gfg-sby", name: "Gudang Surabaya" };

    function daftarItem(sku: string, good: number): ResponseItemStockItemDTO {
        return {
            item_id: `id-${sku}`,
            sku,
            name: `Nama ${sku}`,
            balances: [{ location_slug: LOCATION.slug, good_qty: good, hold_qty: 0, reject_qty: 0, total_qty: good }],
            good_qty: good,
            hold_qty: 0,
            reject_qty: 0,
            total_qty: good,
            last_balance: null,
        };
    }

    // The state of a settled query: the table renders, nothing loads or fails.
    function queryAnswer() {
        return { isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() };
    }

    it("puts CSV and Print PDF in the Daftar toolbar and sends the visible columns in table order (AC49)", async () => {
        hooks.useItemStockList.mockReturnValue({
            ...queryAnswer(),
            data: { items: [daftarItem("GOR-30", 12)], total: 1, page: 1, take: 25, locations: [LOCATION], period_month: "2026-11" },
        });
        hooks.useItemStockLocations.mockReturnValue({ ...queryAnswer(), data: { locations: [LOCATION] } });

        render(withProviders(
            <StockDaftar type="fg" search={ItemStockRouteSearchSchema.parse({ period_month: "2026-11" })} onSearchChange={vi.fn()} />,
        ));

        fireEvent.click(await screen.findByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.reportCsv).toHaveBeenCalledTimes(1));
        expect(service.reportCsv).toHaveBeenCalledWith("fg", {
            query: { period_month: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: ["sku", "name", "location_gfg-sby", "good_qty", "reject_qty", "total_qty"],
        });
        expect(screen.getByRole("button", { name: /^Print PDF/ })).toBeDefined();
    });

    it("sends the Hold column only for the month where the loaded rows hold some (AC55)", async () => {
        const item: ResponseItemStockSummaryItemDTO = {
            item_id: "id-GOR-30",
            sku: "GOR-30",
            name: "Nama GOR-30",
            months: [
                { period_month: "2026-10", total_qty: 12, available_qty: 12, good_qty: 12, hold_qty: 0, reject_qty: 0 },
                { period_month: "2026-11", total_qty: 12, available_qty: 9, good_qty: 9, hold_qty: 3, reject_qty: 0 },
            ],
        };
        hooks.useItemStockSummary.mockReturnValue({
            ...queryAnswer(),
            data: { items: [item], total: 1, page: 1, take: 25, period_month: "2026-10", period_month_to: "2026-11" },
        });

        render(withProviders(
            <StockRingkasan
                type="fg"
                search={ItemStockRouteSearchSchema.parse({ tab: "ringkasan", period_month: "2026-10", period_month_to: "2026-11" })}
                onSearchChange={vi.fn()}
            />,
        ));

        fireEvent.click(await screen.findByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.summaryReportCsv).toHaveBeenCalledTimes(1));
        expect(service.summaryReportCsv).toHaveBeenCalledWith("fg", {
            query: { period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: [
                "sku", "name",
                "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
                "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_hold", "period_2026-11_reject",
            ],
        });
    });

    it("puts CSV in the Ringkasan toolbar and sends the range and the month columns (AC55)", async () => {
        const item: ResponseItemStockSummaryItemDTO = {
            item_id: "id-GOR-30",
            sku: "GOR-30",
            name: "Nama GOR-30",
            months: [
                { period_month: "2026-10", total_qty: 12, available_qty: 12, good_qty: 12, hold_qty: 0, reject_qty: 0 },
                { period_month: "2026-11", total_qty: 12, available_qty: 12, good_qty: 12, hold_qty: 0, reject_qty: 0 },
            ],
        };
        hooks.useItemStockSummary.mockReturnValue({
            ...queryAnswer(),
            data: { items: [item], total: 1, page: 1, take: 25, period_month: "2026-10", period_month_to: "2026-11" },
        });

        render(withProviders(
            <StockRingkasan
                type="fg"
                search={ItemStockRouteSearchSchema.parse({ tab: "ringkasan", period_month: "2026-10", period_month_to: "2026-11" })}
                onSearchChange={vi.fn()}
            />,
        ));

        fireEvent.click(await screen.findByRole("button", { name: /^CSV/ }));

        await waitFor(() => expect(service.summaryReportCsv).toHaveBeenCalledTimes(1));
        expect(service.summaryReportCsv).toHaveBeenCalledWith("fg", {
            query: { period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: [
                "sku", "name",
                "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
                "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_reject",
            ],
        });
    });
});

// A column set with no reportable column (the action column only) would send `columns: []`, which the shared schema refuses (FS06).
describe("report buttons without a reportable column (FS06, DS-W03)", () => {
    it.each([{ columns: [] }, { columns: ["actions"] }])("disables both Daftar report buttons for the visible columns $columns", ({ columns }) => {
        renderDaftar({ period_month: "2026-11" }, columns);

        expect((screen.getByRole("button", { name: /^CSV/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: /^Print PDF/ }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("disables both Ringkasan report buttons when only the action column is visible", () => {
        renderRingkasan({ tab: "ringkasan", period_month: "2026-10", period_month_to: "2026-11" }, ["actions"]);

        expect((screen.getByRole("button", { name: /^CSV/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: /^Print PDF/ }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("sends no report request while no column is reportable", () => {
        renderDaftar({ period_month: "2026-11" }, []);

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));

        expect(service.reportCsv).not.toHaveBeenCalled();
        expect(service.report).not.toHaveBeenCalled();
    });
});
