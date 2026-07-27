/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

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

vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastQuery: vi.fn(),
    useForecastTableState: vi.fn(),
    useFormForecastManualUpdate: () => ({ mutate: vi.fn(), isPending: false }),
    useActionResetForecast: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

vi.mock("@/features/forecast/components/run-dialog", () => ({
    RunForecastDialog: () => null,
}));

vi.mock("@/features/forecast/components/finalize-dialog", () => ({
    FinalizeForecastDialog: () => null,
}));

vi.mock("@/components/ui/table/data", () => ({
    DataTable: ({ data }: { data: ResponseForecastDTO[] }) => (
        <div>
            {data.map((row) => (
                <div key={row.fg_id}>
                    <span>{row.fg_code}</span>
                    <span>{row.fg_name}</span>
                    {row.sales_history.map((history) => (
                        <span key={`${history.year}-${history.month}`}>{history.actual_sales}</span>
                    ))}
                    {row.monthly_data.map((month) => (
                        <span key={`${month.year}-${month.month}`}>{month.final_forecast}</span>
                    ))}
                    <span>{Number(row.safety_stock_summary?.safety_stock_ratio ?? 0).toFixed(1)}%</span>
                </div>
            ))}
        </div>
    ),
}));

vi.mock("@/components/ui/card", () => ({
    Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { ForecastList } from "@/features/forecast/components";
import * as hooks from "@/features/forecast/use.forecast";

const FIXTURE_ROW: ResponseForecastDTO = {
    fg_id: "11111111-1111-4111-8111-111111111111",
    fg_code: "FG001",
    fg_name: "Parfum A",
    z_value: 1.65,
    lead_time: 30,
    current_stock: 10,
    need_produce: 5,
    total_forecast: 120,
    safety_stock: 15,
    total_demand: 135,
    add_ss_ratio: 3,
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
        actual_sales: null,
    }],
    safety_stock_summary: {
        safety_stock_quantity: 15,
        safety_stock_ratio: 15,
        mean_absolute_error: 5,
        last_updated: new Date("2026-01-01"),
    },
};

describe("ForecastList", () => {
    const setSearch = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:run",
            "forecast:adjust",
            "forecast:finalize",
        ]);
        vi.mocked(hooks.useForecastQuery).mockReturnValue({
            data: [FIXTURE_ROW],
            forecasts: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25, query: {} },
            meta: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25, query: {} },
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });
        vi.mocked(hooks.useForecastTableState).mockReturnValue({
            search: "",
            setSearch,
            sortBy: "code",
            sortOrder: "asc",
            onSort: vi.fn(),
            status: undefined,
            setStatus: vi.fn(),
            queryParams: { page: 1, take: 25, sortBy: "code", sortOrder: "asc", horizon: 12, start_month: undefined, start_year: undefined, search: undefined, status: undefined, month: undefined, year: undefined },
            setPage: vi.fn(),
            setPageSize: vi.fn(),
            setHorizon: vi.fn(),
            setStartPeriod: vi.fn(),
        });
    });

    test("renders the final shared response shape", () => {
        render(<ForecastList />, { wrapper });

        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A")).toBeTruthy();
        expect(screen.getByText("80")).toBeTruthy();
        expect(screen.getByText("90")).toBeTruthy();
        expect(screen.getByText("100")).toBeTruthy();
        expect(screen.getByText("120")).toBeTruthy();
        expect(screen.getByText("15.0%")).toBeTruthy();
    });

    test("forwards search input changes to table state", () => {
        render(<ForecastList />, { wrapper });

        fireEvent.change(screen.getByPlaceholderText("Cari kode atau nama FG..."), {
            target: { value: "FG001" },
        });

        expect(setSearch).toHaveBeenCalledWith("FG001");
    });

    test("hides write controls for a read-only user", () => {
        permissionState.permissions = new Set(["forecast:read"]);

        render(<ForecastList />, { wrapper });

        expect(screen.queryByRole("button", { name: /run forecast/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /finalize periode/i })).toBeNull();
    });
});
