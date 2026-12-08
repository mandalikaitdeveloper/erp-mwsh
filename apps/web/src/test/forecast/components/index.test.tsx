/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { errorAtom } from "@/shared/store";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const store = createStore();
function wrapper({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@/features/auth/use.auth", () => ({
    useAuthQuery: () => ({ user: {
        profile: { first_name: "Budi", last_name: "Santoso" },
        position: { name: "PPIC Lead" }, division: { name: "Production" }, role: "STAFF",
    } }),
}));
const settingsState = vi.hoisted(() => ({ fgForecastActive: true, isLoading: false, forecastMethod: "MODEL", safetyWindowMonths: 2 }));
const getPercentagesMock = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getPercentages: getPercentagesMock,
}));
const mutateSpies = vi.hoisted(() => ({
    manualUpdate: vi.fn(),
    safetyRatio: vi.fn(),
    reset: vi.fn(),
    bulkReset: vi.fn(),
}));

vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastQuery: vi.fn(),
    useForecastTableState: vi.fn(),
    useFormForecastManualUpdate: () => ({ mutate: mutateSpies.manualUpdate, isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: mutateSpies.safetyRatio, isPending: false }),
    useActionResetForecast: () => ({ mutate: mutateSpies.reset, isPending: false }),
    useActionBulkResetForecast: () => ({ mutate: mutateSpies.bulkReset, isPending: false }),
    useActionRunForecast: () => ({ mutate: vi.fn(), isPending: false }),
    useForecastRunStatus: () => ({ data: undefined, isFetching: false }),
    useActionFinalizeForecast: () => ({ mutate: vi.fn(), isPending: false }),
    useActionUnfinalizeForecast: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useActionForecastHorizon: () => ({ mutate: vi.fn(), isPending: false }),
    useGlobalSettings: () => ({
        data: settingsState.isLoading ? undefined : {
            fg_forecast_active: settingsState.fgForecastActive,
            forecast_method: settingsState.forecastMethod,
            safety_window_months: settingsState.safetyWindowMonths,
        },
        isLoading: settingsState.isLoading,
    }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

vi.mock("@/features/forecast/components/forecast-filter-dialog", () => ({
    ForecastFilterDialog: () => null,
}));
vi.mock("@/features/forecast/components/run-dialog", () => ({
    RunForecastDialog: () => null,
}));

vi.mock("@/features/forecast/components/finalize-dialog", () => ({
    FinalizeForecastDialog: () => null,
}));

vi.mock("@/features/forecast/components/safety-ratio-dialog", () => ({
    SafetyRatioDialog: () => null,
}));

vi.mock("@/features/forecast/components/reset-confirm-dialog", () => ({
    ResetConfirmDialog: () => null,
}));

vi.mock("@/features/forecast/components/bulk-reset-confirm-dialog", () => ({
    BulkResetConfirmDialog: () => null,
}));

vi.mock("@/components/ui/card", () => ({
    Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { ForecastList } from "@/features/forecast/components";
import * as hooks from "@/features/forecast/use.forecast";
import * as tableReportUtils from "@/lib/utils/table-report";
import * as forecastService from "@/features/forecast/forecast.service";

const FIXTURE_ROW: ResponseForecastDTO = {
    item_id: "11111111-1111-4111-8111-111111111111",
    sku: "FG001",
    name: "Parfum A",
    category_name: "Parfum",
    size: 100,
    unit_name: "ML",
    forecast_group: null,
    z_value: 1.65,
    lead_time: 30,
    current_stock: 10,
    need_produce: 5,
    total_forecast: 999,
    safety_stock: 15, safety_stock_outlet: 6, safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0,
    total_demand: 135,
    stock_surplus: 0,
    stock_covered_until: null,
    add_ss_ratio: 3,
    safety_percentage: 25,
    distribution_percentage: 60.25,
    reference_distribution_percentage: 50.5,
    mape: null,
    sales_history: [
        { month: 10, year: 2025, actual_sales: 80 },
        { month: 11, year: 2025, actual_sales: 90 },
        { month: 12, year: 2025, actual_sales: 100 },
    ],
    monthly_data: [{
        month: 1,
        year: 2026,
        base_forecast: 100,
        gross_forecast: 100,
        final_forecast: 120,
        trend: "UP",
        status: "DRAFT",
        is_actionable: true,
        additional_ratio: 5,
        safety_stock_ratio: 15,
        add_ss_ratio: 3,
        system_ratio: 25,
        model_used: "ETS",
        mape: null,
        actual_sales: null,
    }],
    safety_stock_summary: {
        safety_stock_quantity: 15,
        safety_stock_ratio: 15,
        mean_absolute_error: 5,
        last_updated: new Date("2026-01-01"),
    },
};

function mockTableState(overrides: Partial<Record<string, unknown>> = {}) {
    return {
        search: "",
        setSearch: vi.fn(),
        sortBy: "sku" as const,
        sortOrder: "asc" as const,
        onSort: vi.fn(),
        status: undefined,
        setStatus: vi.fn(),
        queryParams: { page: 1, take: 25, sortBy: "sku", sortOrder: "asc", horizon: 12, start_month: 1, start_year: 2026, search: undefined, status: undefined, month: undefined, year: undefined },
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        setHorizon: vi.fn(),
        setStartPeriod: vi.fn(),
        start_month: 1,
        start_year: 2026,
        horizon: 12,
        ...overrides,
    };
}

function mockQuery(overrides: Partial<Record<string, unknown>> = {}) {
    return {
        data: [FIXTURE_ROW],
        meta: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25, query: {} },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
        ...overrides,
    };
}

function renderList() {
    vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery() as never);
    vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
    return render(<ForecastList />, { wrapper });
}

describe("ForecastList — fg_forecast_active visibility", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:run", "forecast:adjust", "forecast:finalize"]);
        settingsState.fgForecastActive = true;
        settingsState.isLoading = false;
        settingsState.forecastMethod = "MODEL";
    });

    const chooseCsv = async (mode = "Forecast Sesuai Tampilan") => {
        fireEvent.keyDown(screen.getByRole("button", { name: "CSV" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(mode) }));
    };

    test("Pure CSV sends pre-stock mode and keeps selected filters and columns", async () => {
        const csvSpy = vi.spyOn(forecastService, "exportReportCsv").mockResolvedValue(new Blob(["csv"]));
        const downloadSpy = vi.spyOn(tableReportUtils, "downloadTableReportCsv").mockImplementation(() => {});
        try {
            renderList();
            await chooseCsv("Pure Forecast");
            await waitFor(() => expect(csvSpy.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ scope: "ALL", query: expect.objectContaining({ export_mode: "PURE", start_month: 1, start_year: 2026 }), columns: expect.any(Array) })));
            await waitFor(() => expect(downloadSpy).toHaveBeenCalledOnce());
            expect(downloadSpy.mock.calls[0]?.[1]).toMatch(/^forecast-fg\.csv$/);
        } finally { csvSpy.mockRestore(); downloadSpy.mockRestore(); }
    });

    test("disables CSV and prevents duplicate requests until the download settles", async () => {
        let resolveExport: (blob: Blob) => void = () => {};
        const promise = new Promise<Blob>((resolve) => { resolveExport = resolve; });
        const csvSpy = vi.spyOn(forecastService, "exportReportCsv").mockReturnValue(promise);
        const downloadSpy = vi.spyOn(tableReportUtils, "downloadTableReportCsv").mockImplementation(() => {});
        try {
            renderList();
            const button = screen.getByRole("button", { name: "CSV" });
            fireEvent.keyDown(button, { key: "Enter" });
            const choice = await screen.findByRole("menuitem", { name: /Forecast Sesuai Tampilan/ });
            fireEvent.click(choice); fireEvent.click(choice);
            await waitFor(() => expect(csvSpy).toHaveBeenCalledOnce());
            expect(button.hasAttribute("disabled")).toBe(true);
            resolveExport(new Blob(["csv"]));
            await waitFor(() => expect(downloadSpy).toHaveBeenCalledOnce());
            await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
        } finally { csvSpy.mockRestore(); downloadSpy.mockRestore(); }
    });

    test("handles CSV failure and allows retry with the same selected columns", async () => {
        store.set(errorAtom, { message: "" });
        const csvSpy = vi.spyOn(forecastService, "exportReportCsv").mockRejectedValueOnce(new Error("CSV transport failed")).mockResolvedValueOnce(new Blob(["csv"]));
        const downloadSpy = vi.spyOn(tableReportUtils, "downloadTableReportCsv").mockImplementation(() => {});
        try {
            renderList();
            await chooseCsv();
            await waitFor(() => expect(store.get(errorAtom)).toEqual({ message: "CSV transport failed" }));
            expect(downloadSpy).not.toHaveBeenCalled();
            await chooseCsv();
            await waitFor(() => expect(downloadSpy).toHaveBeenCalledOnce());
            expect(csvSpy).toHaveBeenCalledTimes(2);
            expect(downloadSpy.mock.calls[0]?.[1]).toMatch(/^forecast-fg\.csv$/);
        } finally { csvSpy.mockRestore(); downloadSpy.mockRestore(); }
    });

    test("print and CSV follow persisted visibility, order, pinning and checkbox changes, always appending Stok Fisik", async () => {
        localStorage.setItem("forecast-table-order", JSON.stringify(["need_produce", "fg_name", "fg_code", "forecast-values"]));
        localStorage.setItem("forecast-table-visibility", JSON.stringify({ "sales-history": false, add_ss_ratio: false, total_forecast: false, safety_stock: false, safety_stock_outlet: false, total_demand: false, current_stock: false, actions: false }));
        localStorage.setItem("forecast-table-pinning", JSON.stringify({ left: ["fg_code"], right: [] }));
        const printSpy = vi.spyOn(forecastService, "report").mockResolvedValue({ title: "Forecast", columns: [{ key: "fg_code", label: "Kode" }], rows: [{ fg_code: "FG001" }], total: 1, periods: [], history_periods: [] });
        const csvSpy = vi.spyOn(forecastService, "exportReportCsv").mockResolvedValue(new Blob(["csv"]));
        const downloadSpy = vi.spyOn(tableReportUtils, "downloadTableReportCsv").mockImplementation(() => {});
        try {
            vi.spyOn(window, "open").mockReturnValue(window);
            vi.spyOn(window, "focus").mockImplementation(() => {});
            vi.spyOn(document, "write").mockImplementation(() => {});
            vi.spyOn(document, "close").mockImplementation(() => {});
            renderList();
            await waitFor(() => expect([...document.querySelectorAll("thead [data-column-id]")].map((cell) => cell.getAttribute("data-column-id"))).toEqual(["select", "fg_code", "need_produce", "fg_name", "forecast-values"]));
            fireEvent.click(screen.getByRole("button", { name: "Print PDF" }));
            await waitFor(() => expect(printSpy.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ scope: "ALL", columns: ["fg_code", "need_produce", "fg_name", "forecast-values", "current_stock"] })));
            await chooseCsv();
            await waitFor(() => expect(csvSpy.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ scope: "ALL", columns: ["fg_code", "need_produce", "fg_name", "forecast-values", "current_stock"] })));
            fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
            fireEvent.click(screen.getByLabelText("Forecast"));
            fireEvent.click(screen.getByRole("button", { name: "Print PDF" }));
            await waitFor(() => expect(printSpy.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ columns: ["fg_code", "need_produce", "fg_name", "current_stock"] })));
        } finally {
            printSpy.mockRestore(); csvSpy.mockRestore(); downloadSpy.mockRestore();
            vi.mocked(window.open).mockRestore(); vi.mocked(window.focus).mockRestore();
            vi.mocked(document.write).mockRestore(); vi.mocked(document.close).mockRestore();
            for (const suffix of ["order", "visibility", "pinning"]) localStorage.removeItem(`forecast-table-${suffix}`);
        }
    });

    describe("report columns by configured method (D3)", () => {
        const printedColumns = async () => {
            const printSpy = vi.spyOn(forecastService, "report").mockResolvedValue({ title: "Forecast", columns: [{ key: "fg_code", label: "Kode" }], rows: [{ fg_code: "FG001" }], total: 1, periods: [], history_periods: [] });
            vi.spyOn(window, "open").mockReturnValue(window);
            vi.spyOn(window, "focus").mockImplementation(() => {});
            vi.spyOn(document, "write").mockImplementation(() => {});
            vi.spyOn(document, "close").mockImplementation(() => {});
            try {
                renderList();
                fireEvent.click(screen.getByRole("button", { name: "Print PDF" }));
                await waitFor(() => expect(printSpy).toHaveBeenCalled());
                return printSpy.mock.calls.at(-1)?.[0].columns ?? [];
            } finally {
                printSpy.mockRestore();
                vi.mocked(window.open).mockRestore(); vi.mocked(window.focus).mockRestore();
                vi.mocked(document.write).mockRestore(); vi.mocked(document.close).mockRestore();
            }
        };

        test("Model omits SS TOKO and SS GUDANG from the default report columns", async () => {
            settingsState.forecastMethod = "MODEL";
            const columns = await printedColumns();
            expect(columns).toContain("safety_stock");
            expect(columns).not.toContain("safety_stock_outlet");
            expect(columns).not.toContain("safety_stock_warehouse");
        });

        test("Percentage keeps SS TOKO and SS GUDANG after Safety Stock FC", async () => {
            settingsState.forecastMethod = "PERCENTAGE";
            const columns = await printedColumns();
            const at = columns.indexOf("safety_stock");
            expect(columns.slice(at, at + 3)).toEqual(["safety_stock", "safety_stock_outlet", "safety_stock_warehouse"]);
        });
    });

    test("report actions wait for the Forecast Settings (D3)", () => {
        settingsState.isLoading = true;
        const reportSpy = vi.spyOn(forecastService, "report");
        const csvSpy = vi.spyOn(forecastService, "exportReportCsv");
        try {
            renderList();
            const print = screen.getByRole("button", { name: "Print PDF" });
            const csv = screen.getByRole("button", { name: "CSV" });
            expect(print.hasAttribute("disabled")).toBe(true);
            expect(csv.hasAttribute("disabled")).toBe(true);
            fireEvent.click(print);
            expect(reportSpy).not.toHaveBeenCalled();
            expect(csvSpy).not.toHaveBeenCalled();
        } finally { reportSpy.mockRestore(); csvSpy.mockRestore(); }
    });

    test("renders Alert banner when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.getByText("FG Forecast Nonaktif")).toBeTruthy();
        expect(screen.getByText(/Hanya SKU, Nama, dan Sales History/)).toBeTruthy();
    });

    test("does not render Alert banner when fg_forecast_active is true", () => {
        renderList();

        expect(screen.queryByText("FG Forecast Nonaktif")).toBeNull();
    });

    test("hides Run Forecast button when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.queryByRole("button", { name: /run forecast/i })).toBeNull();
    });

    test("shows Run Forecast button when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByRole("button", { name: /run forecast/i })).toBeTruthy();
    });

    test("hides Finalize Periode button when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.queryByRole("button", { name: /finalize periode/i })).toBeNull();
    });

    test("shows Finalize Periode button when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByRole("button", { name: /finalize periode/i })).toBeTruthy();
    });

    test("disables finalization using whole-period state instead of visible rows", () => {
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({
            meta: { items: [FIXTURE_ROW], total: 100, page: 1, take: 25, query: {}, period_finalized: true },
        }) as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
        render(<ForecastList />, { wrapper });
        expect((screen.getByRole("button", { name: /sudah finalized/i }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("shows Unfinalize for permitted users including partially finalized periods", () => {
        const finalizedMeta = { items: [FIXTURE_ROW], total: 100, page: 1, take: 25, query: {}, period_finalized: true };
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ meta: finalizedMeta }) as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
        const { unmount } = render(<ForecastList />, { wrapper });
        expect(screen.queryByRole("button", { name: /unfinalize periode/i })).toBeNull();
        unmount();

        permissionState.permissions.add("forecast:unfinalize");
        const { unmount: unmountGranted } = render(<ForecastList />, { wrapper });
        expect(screen.getByRole("button", { name: /unfinalize periode/i })).toBeTruthy();
        unmountGranted();

        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ meta: { ...finalizedMeta, period_finalized: false } }) as never);
        render(<ForecastList />, { wrapper });
        expect(screen.getByRole("button", { name: /unfinalize periode/i })).toBeTruthy();
    });

    test("hides Status filter when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.queryByText("Status")).toBeNull();
    });

    test("shows Status filter when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByText("Status")).toBeTruthy();
    });

    test("hides Horizon filter when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.queryByText("Horizon")).toBeNull();
    });

    test("shows Horizon filter when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByText("Horizon")).toBeTruthy();
    });

    test("always shows Periode Mulai when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.getByText("Periode Mulai")).toBeTruthy();
    });

    test("always shows Periode Mulai when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByText("Periode Mulai")).toBeTruthy();
    });

    test("allows report selection when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.getByRole("checkbox", { name: /select row/i })).toBeTruthy();
    });

    test("enables row selection when fg_forecast_active is true", () => {
        renderList();

        expect(screen.getByRole("checkbox", { name: /select row/i })).toBeTruthy();
    });

    test("shows full controls while useGlobalSettings is loading (defaults to aktif)", () => {
        settingsState.fgForecastActive = false;
        settingsState.isLoading = true;
        renderList();

        expect(screen.getByRole("button", { name: /run forecast/i })).toBeTruthy();
        expect(screen.getByRole("button", { name: /finalize periode/i })).toBeTruthy();
        expect(screen.queryByText("FG Forecast Nonaktif")).toBeNull();
    });

    test("keeps report selection and hides bulk writes when fg_forecast_active toggles to nonaktif", () => {
        const { rerender } = renderList();
        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));
        expect(screen.getByRole("button", { name: /bulk reset/i })).toBeTruthy();

        settingsState.fgForecastActive = false;
        rerender(<ForecastList />);

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();
        expect(screen.getByRole("checkbox", { name: /select row/i })).toBeTruthy();
    });
});

describe("ForecastList — monthly Growth display", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        qc.clear();
        permissionState.permissions = new Set(["forecast:read"]);
        settingsState.fgForecastActive = true;
        settingsState.isLoading = false;
        settingsState.forecastMethod = "PERCENTAGE";
        getPercentagesMock.mockReset();
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery() as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
    });

    test("loads each visible year once and displays signed Growth across a year boundary", async () => {
        getPercentagesMock.mockImplementation(async ({ year }: { year: number }) =>
            (year === 2026 ? [
                { year, month: 10, value: 8 },
                { year, month: 11, value: -1 },
                { year, month: 12, value: 0 },
            ] : [{ year, month: 1, value: 8 }])
                .map((entry) => ({ ...entry, updated_by: null, updated_at: null })),
        );
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery() as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({
            start_month: 10, start_year: 2026, horizon: 4,
        }) as never);
        render(<ForecastList />, { wrapper });
        expect((await screen.findAllByText("+8%")).length).toBe(2);
        expect(screen.getByText("-1%")).toBeTruthy();
        const forecastHeader = screen.getByRole("columnheader", { name: /Forecast/ });
        expect(within(forecastHeader).getAllByText("+8%")).toHaveLength(2);
        expect(within(forecastHeader).getByText("Okt 2026")).toBeTruthy();
        expect(within(forecastHeader).getByText("Jan 2027")).toBeTruthy();
        const body = screen.getByRole("table").querySelector("tbody");
        expect(body?.textContent).not.toContain("Okt 2026");
        expect(body?.textContent).not.toContain("+8%");
        expect(within(forecastHeader).getByText("Window Safety Stock: 2 bulan")).toBeTruthy();
        expect(within(forecastHeader).getByText("Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di bulan penerapan (Top 6 atau Lainnya).")).toBeTruthy();
        const highlighted = body?.querySelectorAll(".bg-success\\/10");
        expect(highlighted?.length).toBe(2);
        const historyHeader = screen.getByRole("columnheader", { name: /Sales History/ });
        expect(within(historyHeader).getByText("Jul 2026")).toBeTruthy();
        expect(within(historyHeader).getByText("Sep 2026")).toBeTruthy();
        expect(body?.textContent).not.toContain("Jul 2026");
        expect(screen.getByText("0%")).toBeTruthy();
        expect(getPercentagesMock).toHaveBeenCalledTimes(2);
        expect(getPercentagesMock).toHaveBeenCalledWith({ year: 2026 });
        expect(getPercentagesMock).toHaveBeenCalledWith({ year: 2027 });
    });

    test("colors members of the same grouping alike and leaves ungrouped rows neutral", () => {
        const rows: ResponseForecastDTO[] = [
            { ...FIXTURE_ROW, item_id: "a1111111-1111-4111-8111-111111111111", forecast_group: { id: "group-a", name: "Group A", role: "MAIN_BOTTLE" } },
            { ...FIXTURE_ROW, item_id: "b1111111-1111-4111-8111-111111111111", forecast_group: { id: "group-b", name: "Group B", role: "MAIN_BOTTLE" } },
            { ...FIXTURE_ROW, item_id: "a2222222-2222-4222-8222-222222222222", forecast_group: { id: "group-a", name: "Group A", role: "VIAL" } },
            { ...FIXTURE_ROW, item_id: "c1111111-1111-4111-8111-111111111111", forecast_group: null },
        ];
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ data: rows }) as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
        render(<ForecastList />, { wrapper });
        const cells = [...screen.getByRole("table").querySelectorAll("tbody tr")]
            .map((row) => row.querySelectorAll("td")[1]!);
        expect(cells[0]!.classList.contains("bg-primary/5")).toBe(true);
        expect(cells[2]!.className).toBe(cells[0]!.className);
        expect(cells[1]!.classList.contains("bg-info/10")).toBe(true);
        expect(cells[3]!.className).not.toContain("bg-primary/5");
        expect(cells[3]!.className).not.toContain("bg-info/10");
        expect(screen.queryByText("Group A")).toBeNull();
        expect(screen.queryByText("Group B")).toBeNull();
    });

    test("shows the group pill only for a top-ranked row", () => {
        const rows: ResponseForecastDTO[] = [
            { ...FIXTURE_ROW, item_id: "d1111111-1111-4111-8111-111111111111", forecast_group_rank: 1, forecast_group: { id: "group-one", name: "Group One", role: "MAIN_BOTTLE" } },
            { ...FIXTURE_ROW, item_id: "d7777777-7777-4777-8777-777777777777", forecast_group_rank: 7, forecast_group: { id: "group-seven", name: "Group Seven", role: "MAIN_BOTTLE" } },
        ];
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ data: rows }) as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
        render(<ForecastList />, { wrapper });
        expect(screen.getByText("#1 Group One")).toBeTruthy();
        expect(screen.queryByText(/Group Seven/)).toBeNull();
    });

    test("wires active percentage columns and uses FG safety instead of computed ratios", () => {
        render(<ForecastList />, { wrapper });
        expect(screen.getByRole("columnheader", { name: "%EDAR" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "%ACUAN" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "%SAFETY" })).toBeTruthy();
        expect(screen.getByText("60,25%")).toBeTruthy();
        expect(screen.getByText("50,5%")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
        expect(screen.queryByText("System")).toBeNull();
    });

    test("distinguishes configured zero from missing Growth", async () => {
        getPercentagesMock.mockResolvedValue([
            { year: 2026, month: 1, value: 0, updated_by: null, updated_at: null },
            { year: 2026, month: 2, value: null, updated_by: null, updated_at: null },
        ]);
        renderList();
        expect(await screen.findByText("0%")).toBeTruthy();
        // 11 missing Growth months, plus the MoM of the first shown Sales History month (no month before it in the fixture).
        expect(screen.getAllByText("—").length).toBe(12);
    });

    test("does not load or show Growth when MODEL is selected", () => {
        settingsState.forecastMethod = "MODEL";
        renderList();
        expect(getPercentagesMock).not.toHaveBeenCalled();
        expect(screen.queryByTitle(/Growth bulanan dari pengaturan saat ini/)).toBeNull();
    });

    test("keeps the forecast table visible and reports a Growth request failure", async () => {
        getPercentagesMock.mockRejectedValue(new Error("Growth unavailable"));
        renderList();
        await waitFor(() => expect(screen.getByText("Growth bulanan belum dapat dimuat.")).toBeTruthy());
        expect(screen.getByText("Parfum A")).toBeTruthy();
        expect(screen.queryByText("0%")).toBeNull();
    });
});

describe("ForecastList — mode-switch regression", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        qc.clear();
        localStorage.clear();
        permissionState.permissions = new Set(["forecast:read", "forecast:adjust"]);
        settingsState.fgForecastActive = true;
        settingsState.isLoading = false;
        settingsState.forecastMethod = "MODEL";
        getPercentagesMock.mockReset();
        getPercentagesMock.mockResolvedValue([]);
    });

    test("restores MODEL columns and saved visibility after a round trip through Percentages", () => {
        localStorage.setItem("forecast-table-visibility", JSON.stringify({ current_stock: false }));
        const { rerender } = renderList();
        expect(screen.getByText("System")).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "%EDAR" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Stok" })).toBeNull();

        settingsState.forecastMethod = "PERCENTAGE";
        rerender(<ForecastList />);
        const percentageHeaders = screen.getAllByRole("columnheader").map((header) => header.textContent);
        const nameIndex = percentageHeaders.indexOf("Nama");
        expect(percentageHeaders.slice(nameIndex + 1, nameIndex + 4)).toEqual(["%EDAR", "%ACUAN", "%SAFETY"]);
        expect(screen.queryByText("System")).toBeNull();
        expect(screen.getByRole("columnheader", { name: "Stok" })).toBeTruthy();

        settingsState.forecastMethod = "MODEL";
        rerender(<ForecastList />);
        expect(screen.getByText("System")).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "%EDAR" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Stok" })).toBeNull();
        expect(screen.queryByTitle(/Growth bulanan dari pengaturan saat ini/)).toBeNull();
        expect(localStorage.getItem("forecast-table-visibility")).toContain('"current_stock":false');
    });

    test("hides percentage columns and Growth when FG is disabled, then restores them on activation", () => {
        settingsState.forecastMethod = "PERCENTAGE";
        const { rerender } = renderList();
        expect(screen.getByRole("columnheader", { name: "%EDAR" })).toBeTruthy();

        settingsState.fgForecastActive = false;
        rerender(<ForecastList />);
        expect(screen.queryByRole("columnheader", { name: "%EDAR" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "%ACUAN" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "%SAFETY" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Forecast" })).toBeNull();
        expect(screen.queryByTitle(/Growth bulanan dari pengaturan saat ini/)).toBeNull();
        expect(screen.getByRole("columnheader", { name: "MAPE" })).toBeTruthy();

        settingsState.fgForecastActive = true;
        rerender(<ForecastList />);
        expect(screen.getByRole("columnheader", { name: "%EDAR" })).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "MAPE" })).toBeNull();
        expect(screen.queryByText("System")).toBeNull();
    });
});
