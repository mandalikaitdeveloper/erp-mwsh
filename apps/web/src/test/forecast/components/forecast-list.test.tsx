/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ForecastMethodDTO } from "@erp/shared/enums";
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
const mutateSpies = vi.hoisted(() => ({
    manualUpdate: vi.fn(),
    safetyRatio: vi.fn(),
    reset: vi.fn(),
    bulkReset: vi.fn(),
}));

vi.mock("@/features/forecast/components/forecast-filter-dialog", () => ({
    ForecastFilterDialog: () => null,
}));
vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastQuery: vi.fn(),
    useForecastTableState: vi.fn(),
    useFormForecastManualUpdate: () => ({ mutate: mutateSpies.manualUpdate, isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: mutateSpies.safetyRatio, isPending: false }),
    useActionResetForecast: () => ({ mutate: mutateSpies.reset, isPending: false }),
    useActionBulkResetForecast: () => ({ mutate: mutateSpies.bulkReset, isPending: false }),
    useActionUnfinalizeForecast: () => ({ mutate: vi.fn(), isPending: false }),
}));

// The shared load error (RouteError) renders a Link and reads the router; this suite has no router.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
    useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

const settingsState = vi.hoisted(() => ({ fgForecastActive: true, fgHorizonMonths: 4, forecastMethod: "MODEL" as ForecastMethodDTO }));
const horizonState = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({ data: { forecast_method: settingsState.forecastMethod, fg_forecast_active: settingsState.fgForecastActive, fg_horizon_months: settingsState.fgHorizonMonths } }),
    useActionForecastHorizon: () => horizonState,
}));

const runDialogProps = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock("@/features/forecast/components/run-dialog", () => ({
    RunForecastDialog: (props: Record<string, unknown>) => {
        runDialogProps.current = props;
        return null;
    },
}));

vi.mock("@/features/forecast/components/finalize-dialog", () => ({
    FinalizeForecastDialog: () => null,
}));

vi.mock("@/components/ui/card", () => ({
    Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { ForecastList } from "@/features/forecast/components";
import * as hooks from "@/features/forecast/use.forecast";

// total_forecast deliberately distinct from base/final_forecast (both 100/120)
// so period-cell text queries below don't collide with the summary column.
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
        setStartPeriod: vi.fn(),
        applyRunView: vi.fn(),
        clearHorizon: vi.fn(),
        start_month: 1,
        start_year: 2026,
        horizon: 12,
        ...overrides,
    };
}

function mockQuery(overrides: Partial<Record<string, unknown>> = {}) {
    return {
        data: [FIXTURE_ROW],
        forecasts: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25, query: {} },
        meta: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25, query: {} },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
        ...overrides,
    };
}

function renderWithRow(row: ResponseForecastDTO = FIXTURE_ROW) {
    vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({
        data: [row],
        forecasts: { items: [row], total: 1, page: 1, take: 25, query: {} },
        meta: { items: [row], total: 1, page: 1, take: 25, query: {} },
    }) as never);
    return render(<ForecastList />, { wrapper });
}

describe("ForecastList", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        settingsState.forecastMethod = "MODEL";
        settingsState.fgForecastActive = true;
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:run",
            "forecast:adjust",
            "forecast:finalize",
        ]);
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery() as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
    });

    test("shows one model above the entire FG horizon in Model, with FG Forecast active or inactive, and hides it in Percentage (AC1, AC4)", () => {
        const result = renderWithRow({
            ...FIXTURE_ROW,
            monthly_data: Array.from({ length: 12 }, (_, index) => ({ ...FIXTURE_ROW.monthly_data[0]!, month: index + 1, model_used: "LINEAR_REGRESSION" })),
        });
        expect(screen.getAllByText("Model · Regresi linear")).toHaveLength(1);
        const label = screen.getByText("Model · Regresi linear");
        const months = label.parentElement;
        expect(months?.firstElementChild).toBe(label);
        expect(months?.textContent).toContain("Des 2026");

        settingsState.forecastMethod = "PERCENTAGE";
        result.rerender(<ForecastList />);
        expect(screen.queryByText("Model · Regresi linear")).toBeNull();

        settingsState.forecastMethod = "MODEL";
        settingsState.fgForecastActive = false;
        result.rerender(<ForecastList />);
        expect(screen.getAllByText("Model · Regresi linear")).toHaveLength(1);
    });

    test("hides the FG label when saved months have different models", () => {
        const month = FIXTURE_ROW.monthly_data[0]!;
        renderWithRow({ ...FIXTURE_ROW, monthly_data: [month, { ...month, month: 2, model_used: "HOLT_WINTERS" }] });
        expect(screen.queryByText(/Model ·/)).toBeNull();
    });

    test("renders the final shared response shape (period grid + sales history + %SAFETY)", () => {
        render(<ForecastList />, { wrapper });

        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A")).toBeTruthy();
        expect(screen.getByText("80")).toBeTruthy();
        expect(screen.getByText("90")).toBeTruthy();
        expect(screen.getByText("100")).toBeTruthy();
        expect(screen.getByText("120")).toBeTruthy();
        expect(screen.getByText("3.0%")).toBeTruthy();
    });

    test("opens formula hints from a keyboard-focusable named button", async () => {
        render(<ForecastList />, { wrapper });

        const trigger = screen.getByRole("button", {
            name: "Lihat formula Total Forecast",
        });
        await act(async () => {
            trigger.focus();
        });

        expect(document.activeElement).toBe(trigger);
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Total Forecast")).toBeTruthy();
        expect(
            within(tooltip).getByText("Total Fc = Σ Final Forecast M1–Mn (setelah alokasi stok)"),
        ).toBeTruthy();

        await act(async () => {
            trigger.blur();
        });
    });

    test("the shared horizon goes to the table state; the select is locked without forecast:horizon-settings", () => {
        settingsState.fgHorizonMonths = 6;
        permissionState.permissions = new Set(["forecast:read"]);
        horizonState.mutate.mockClear();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 6 }) as never);

        render(<ForecastList />, { wrapper });

        expect(vi.mocked(hooks.useForecastTableState)).toHaveBeenCalledWith(6);
        const select = screen.getByRole("combobox", { name: "Horizon Forecast FG" });
        expect(select.textContent).toContain("6 Bulan");
        expect(select.hasAttribute("disabled")).toBe(true);
        settingsState.fgHorizonMonths = 4;
    });

    test("a holder of forecast:horizon-settings saves the horizon for every user from the select", async () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:horizon-settings"]);
        horizonState.mutate.mockClear();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 4 }) as never);

        render(<ForecastList />, { wrapper });

        const select = screen.getByRole("combobox", { name: "Horizon Forecast FG" });
        expect(select.hasAttribute("disabled")).toBe(false);
        fireEvent.click(select);
        fireEvent.click(await screen.findByRole("option", { name: "6 Bulan" }));
        expect(horizonState.mutate.mock.calls).toEqual([[{ fg_horizon_months: 6 }, { onSuccess: expect.any(Function) }]]);
    });

    test("a saved Horizon pick removes the URL horizon; a failed save keeps it (BR23, AC21)", async () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:horizon-settings"]);
        horizonState.mutate.mockClear();
        const clearHorizon = vi.fn();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 3, clearHorizon }) as never);

        render(<ForecastList />, { wrapper });

        fireEvent.click(screen.getByRole("combobox", { name: "Horizon Forecast FG" }));
        fireEvent.click(await screen.findByRole("option", { name: "6 Bulan" }));
        // Nothing changes before the save returns: a 403 or 422 never reaches onSuccess.
        expect(clearHorizon).not.toHaveBeenCalled();
        const options = horizonState.mutate.mock.calls[0]?.[1] as { onSuccess: () => void };
        options.onSuccess();
        expect(clearHorizon).toHaveBeenCalledOnce();
    });

    test("a holder can save the URL horizon itself as the shared horizon (code review F3)", async () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:horizon-settings"]);
        settingsState.fgHorizonMonths = 4;
        horizonState.mutate.mockClear();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 3, hasUrlHorizon: true }) as never);

        render(<ForecastList />, { wrapper });

        const select = screen.getByRole("combobox", { name: "Horizon Forecast FG" });
        expect(select.textContent).toContain("3 Bulan");
        fireEvent.click(select);
        fireEvent.click(await screen.findByRole("option", { name: "3 Bulan" }));
        expect(horizonState.mutate.mock.calls).toEqual([[{ fg_horizon_months: 3 }, { onSuccess: expect.any(Function) }]]);
    });

    test("a holder can re-pick a URL horizon equal to the shared one to drop the override (code review r2 F3)", async () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:horizon-settings"]);
        settingsState.fgHorizonMonths = 3;
        horizonState.mutate.mockClear();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 3, hasUrlHorizon: true }) as never);

        render(<ForecastList />, { wrapper });

        const select = screen.getByRole("combobox", { name: "Horizon Forecast FG" });
        expect(select.textContent).toContain("3 Bulan");
        fireEvent.click(select);
        fireEvent.click(await screen.findByRole("option", { name: "3 Bulan" }));
        expect(horizonState.mutate.mock.calls).toEqual([[{ fg_horizon_months: 3 }, { onSuccess: expect.any(Function) }]]);
        settingsState.fgHorizonMonths = 4;
    });

    test("without a URL horizon, re-picking the shared value sends nothing", async () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:horizon-settings"]);
        settingsState.fgHorizonMonths = 4;
        horizonState.mutate.mockClear();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 4, hasUrlHorizon: false }) as never);

        render(<ForecastList />, { wrapper });

        fireEvent.click(screen.getByRole("combobox", { name: "Horizon Forecast FG" }));
        fireEvent.click(await screen.findByRole("option", { name: "4 Bulan" }));
        expect(horizonState.mutate).not.toHaveBeenCalled();
    });

    test("the Run dialog gets the table horizon and writes a completed run through the table state (BR21, BR22)", () => {
        const applyRunView = vi.fn();
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 3, applyRunView }) as never);
        runDialogProps.current = null;

        render(<ForecastList />, { wrapper });

        expect(runDialogProps.current).toMatchObject({ horizon: 3, onRunCompleted: applyRunView });
    });

    test("shows month and year above Sales History and Forecast values", () => {
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ horizon: 3 }) as never);

        render(<ForecastList />, { wrapper });

        expect(screen.getByText("Okt 2025")).toBeTruthy();
        expect(screen.getByText("Nov 2025")).toBeTruthy();
        expect(screen.getByText("Des 2025")).toBeTruthy();
        expect(screen.getByText("Jan 2026")).toBeTruthy();
        expect(screen.getByText("Feb 2026")).toBeTruthy();
        expect(screen.getByText("Mar 2026")).toBeTruthy();
    });

    test("keeps a deep-linked contract-valid year available in the period selector", () => {
        vi.mocked(hooks.useForecastTableState).mockReturnValue(
            mockTableState({
                start_year: 2099,
                queryParams: {
                    page: 1,
                    take: 25,
                    sortBy: "sku",
                    sortOrder: "asc",
                    horizon: 12,
                    start_month: 1,
                    start_year: 2099,
                },
            }) as never,
        );

        render(<ForecastList />, { wrapper });

        const periodControls = screen.getByRole("group", { name: "Periode dan Horizon" });
        const yearTrigger = within(periodControls).getAllByRole("combobox")[1]!;
        expect(yearTrigger.textContent).toContain("2099");
        fireEvent.click(yearTrigger);

        expect(screen.getByRole("option", { name: "2000" })).toBeTruthy();
        expect(screen.getByRole("option", { name: "2099" })).toBeTruthy();
        expect(screen.getByRole("option", { name: "2100" })).toBeTruthy();
    });

    test("forwards search input changes to table state", () => {
        render(<ForecastList />, { wrapper });

        fireEvent.change(screen.getByPlaceholderText("Cari SKU atau nama…"), {
            target: { value: "FG001" },
        });

        const setSearch = vi.mocked(hooks.useForecastTableState).mock.results[0].value.setSearch;
        expect(setSearch).toHaveBeenCalledWith("FG001");
    });

    test("lays out search and status on the left with period controls on the right", () => {
        render(<ForecastList />, { wrapper });

        const filterRow = screen.getByRole("group", { name: /filter forecast/i });
        expect(within(filterRow).getByRole("group", { name: /filter data/i })).toBeTruthy();

        const periodControls = within(filterRow).getByRole("group", { name: /periode dan horizon/i });
        expect(periodControls.className).toContain("lg:ml-auto");
        expect(within(periodControls).getByText("Periode Mulai")).toBeTruthy();
        expect(within(periodControls).getByText("Horizon")).toBeTruthy();
    });

    test("toolbar renders Run and Finalize buttons with correct permission gates", () => {
        render(<ForecastList />, { wrapper });

        expect(screen.getByRole("button", { name: /^run forecast$/i })).toBeTruthy();
        expect(screen.getByRole("button", { name: /finalize periode/i })).toBeTruthy();
    });

    test("hides write controls for a read-only user", () => {
        permissionState.permissions = new Set(["forecast:read"]);

        render(<ForecastList />, { wrapper });

        expect(screen.queryByRole("button", { name: /^run forecast$/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /finalize periode/i })).toBeNull();
    });

    test("loading state renders skeleton, no mutation controls enabled", () => {
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ isLoading: true, data: [], forecasts: { items: [], total: 0, page: 1, take: 25, query: {} } }) as never);

        render(<ForecastList />, { wrapper });

        expect(screen.queryByText("FG001")).toBeNull();
    });

    test("error state renders stable error text and retries through refetch (BR3)", () => {
        const query = mockQuery({ isError: true, data: [], forecasts: { items: [], total: 0, page: 1, take: 25, query: {} } });
        vi.mocked(hooks.useForecastQuery).mockReturnValue(query as never);

        render(<ForecastList />, { wrapper });

        expect(screen.getByText("Gagal memuat data forecast FG. Silakan coba lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(query.refetch).toHaveBeenCalledTimes(1);
    });

    test("empty state renders when no rows", () => {
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ data: [], forecasts: { items: [], total: 0, page: 1, take: 25, query: {} } }) as never);

        render(<ForecastList />, { wrapper });

        expect(screen.getByText(/tidak ada data forecast/i)).toBeTruthy();
    });

    test("read-only user (no forecast:adjust) cannot open the add-ratio popover", () => {
        permissionState.permissions = new Set(["forecast:read"]);

        renderWithRow();
        fireEvent.click(screen.getByText("120"));

        expect(screen.queryByText(/add ratio/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    });

    test("user with forecast:adjust can open and save the add-ratio popover", async () => {
        mutateSpies.manualUpdate.mockImplementation((_body, opts) => opts?.onSuccess?.());

        renderWithRow();
        fireEvent.click(screen.getByText("120"));

        const input = await screen.findByPlaceholderText("0");
        fireEvent.change(input, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() =>
            expect(mutateSpies.manualUpdate).toHaveBeenCalledWith(
                expect.objectContaining({ item_id: FIXTURE_ROW.item_id, month: 1, year: 2026, additional_ratio: 10 }),
                expect.anything(),
            ),
        );
    });

    test("finalized period does not open the add-ratio popover regardless of permission", () => {
        const finalizedRow: ResponseForecastDTO = {
            ...FIXTURE_ROW,
            monthly_data: [{ ...FIXTURE_ROW.monthly_data[0]!, status: "FINALIZED" }],
        };

        renderWithRow(finalizedRow);
        fireEvent.click(screen.getByText("120"));

        expect(screen.queryByText(/add ratio/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    });

    test("%SAFETY shows backend components and edits the manual ratio", async () => {
        renderWithRow();

        fireEvent.click(screen.getByRole("button", { name: /tambahan safety 3\.0%/i }));

        const input = await screen.findByLabelText(/tambahan safety ratio/i);
        expect((input as HTMLInputElement).value).toBe(String(FIXTURE_ROW.add_ss_ratio));
        expect(screen.getByText("15.0%", { selector: "dd" })).toBeTruthy();

        mutateSpies.safetyRatio.mockImplementation((_body, opts) => opts?.onSuccess?.());
        fireEvent.change(input, { target: { value: "8" } });
        fireEvent.click(screen.getByRole("button", { name: /^simpan$/i }));

        await waitFor(() =>
            expect(mutateSpies.safetyRatio).toHaveBeenCalledWith(
                expect.objectContaining({ item_id: FIXTURE_ROW.item_id, add_ss_ratio: 8 }),
                expect.anything(),
            ),
        );
    });

    test("keeps %SAFETY editable for an actionable ADJUSTED anchor", () => {
        const adjustedRow: ResponseForecastDTO = {
            ...FIXTURE_ROW,
            monthly_data: [{ ...FIXTURE_ROW.monthly_data[0]!, status: "ADJUSTED" }],
        };

        renderWithRow(adjustedRow);

        expect(screen.getByRole("button", { name: /tambahan safety 3\.0%/i })).toBeTruthy();
    });

    test.each([
        ["missing anchor", { ...FIXTURE_ROW, monthly_data: [] }],
        [
            "non-actionable anchor",
            {
                ...FIXTURE_ROW,
                monthly_data: [{ ...FIXTURE_ROW.monthly_data[0]!, is_actionable: false }],
            },
        ],
        [
            "finalized anchor",
            {
                ...FIXTURE_ROW,
                monthly_data: [{ ...FIXTURE_ROW.monthly_data[0]!, status: "FINALIZED" as const }],
            },
        ],
    ])("renders safety ratio read-only for %s", (_case, safetyRow) => {
        renderWithRow(safetyRow);

        expect(screen.queryByRole("button", { name: /tambahan safety 3\.0%/i })).toBeNull();
        expect(screen.getByText("3.0%")).toBeTruthy();
    });

    test("reset only calls the mutation after the confirm dialog is accepted, with active month/year", async () => {
        mutateSpies.reset.mockImplementation((_body, opts) => opts?.onSuccess?.());

        renderWithRow();
        fireEvent.click(screen.getByRole("button", { name: /^reset$/i }));

        expect(mutateSpies.reset).not.toHaveBeenCalled();

        const confirmBtn = await screen.findByRole("button", { name: /reset forecast/i });
        fireEvent.click(confirmBtn);

        expect(mutateSpies.reset).toHaveBeenCalledWith(
            { item_id: FIXTURE_ROW.item_id, month: 1, year: 2026 },
            expect.anything(),
        );
    });

    test("selecting rows shows the Bulk Reset action, which resets the selected FGs on confirm", async () => {
        mutateSpies.bulkReset.mockImplementation((_body, opts) => opts?.onSuccess?.());

        renderWithRow();

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();

        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));

        const bulkResetBtn = await screen.findByRole("button", { name: /bulk reset/i });
        fireEvent.click(bulkResetBtn);

        const confirmBtn = await screen.findByRole("button", { name: /reset 1 fg/i });
        fireEvent.click(confirmBtn);

        expect(mutateSpies.bulkReset).toHaveBeenCalledWith(
            { item_ids: [FIXTURE_ROW.item_id], month: 1, year: 2026 },
            expect.anything(),
        );
    });

    test("selection clears when the active period changes", () => {
        const { rerender } = render(<ForecastList />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));
        expect(screen.getByRole("button", { name: /bulk reset/i })).toBeTruthy();
        const selectedTools = screen.getByLabelText("Aksi FG terpilih");
        expect(within(selectedTools).getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
        expect(within(selectedTools).getByRole("button", { name: "Cetak / PDF Terpilih" })).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Batal pilih" })).toHaveLength(1);

        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ start_month: 2, queryParams: { ...mockTableState().queryParams, start_month: 2 } }) as never);
        rerender(<ForecastList />);

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();
    });

    test("selection survives page change for reports and bulk reset cannot submit unloaded rows", () => {
        const { rerender } = render(<ForecastList />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));
        expect(screen.getByRole("button", { name: /bulk reset/i })).toBeTruthy();

        vi.mocked(hooks.useForecastTableState).mockReturnValue(
            mockTableState({ queryParams: { ...mockTableState().queryParams, page: 2 } }) as never,
        );
        rerender(<ForecastList />);
        expect(screen.getByText("1 terpilih")).toBeTruthy();
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ data: [{ ...FIXTURE_ROW, item_id: "22222222-2222-4222-8222-222222222222", sku: "FG002" }] }) as never);
        rerender(<ForecastList />);
        expect(screen.getByRole("button", { name: /bulk reset/i }).hasAttribute("disabled")).toBe(true);
        expect(mutateSpies.bulkReset).not.toHaveBeenCalled();
    });
});
