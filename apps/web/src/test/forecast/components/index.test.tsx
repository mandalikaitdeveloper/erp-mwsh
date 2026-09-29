/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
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
const settingsState = vi.hoisted(() => ({ fgForecastActive: true, isLoading: false }));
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
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({
        data: settingsState.isLoading ? undefined : { fg_forecast_active: settingsState.fgForecastActive },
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

const FIXTURE_ROW: ResponseForecastDTO = {
    fg_slug: "parfum-a",
    fg_code: "FG001",
    fg_name: "Parfum A",
    fg_category: "Parfum",
    fg_size: 100,
    fg_unit: "ML",
    forecast_group: null,
    z_value: 1.65,
    lead_time: 30,
    current_stock: 10,
    need_produce: 5,
    total_forecast: 999,
    safety_stock: 15,
    total_demand: 135,
    add_ss_ratio: 3,
    safety_percentage: 25,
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
        sortBy: "code" as const,
        sortOrder: "asc" as const,
        onSort: vi.fn(),
        status: undefined,
        setStatus: vi.fn(),
        queryParams: { page: 1, take: 25, sortBy: "code", sortOrder: "asc", horizon: 12, start_month: 1, start_year: 2026, search: undefined, status: undefined, month: undefined, year: undefined },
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
    });

    test("renders Alert banner when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.getByText("FG Forecast Nonaktif")).toBeTruthy();
        expect(screen.getByText(/Hanya Kode, Nama FG, dan Sales History/)).toBeTruthy();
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

    test("disables row selection when fg_forecast_active is false", () => {
        settingsState.fgForecastActive = false;
        renderList();

        expect(screen.queryByRole("checkbox", { name: /select row/i })).toBeNull();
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

    test("clears row selection when fg_forecast_active toggles to nonaktif", () => {
        const { rerender } = renderList();
        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));
        expect(screen.getByRole("button", { name: /bulk reset/i })).toBeTruthy();

        settingsState.fgForecastActive = false;
        rerender(<ForecastList />);

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: /select row/i })).toBeNull();
    });
});
