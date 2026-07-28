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
const mutateSpies = vi.hoisted(() => ({
    manualUpdate: vi.fn(),
    safetyRatio: vi.fn(),
    reset: vi.fn(),
}));

vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastQuery: vi.fn(),
    useForecastTableState: vi.fn(),
    useFormForecastManualUpdate: () => ({ mutate: mutateSpies.manualUpdate, isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: mutateSpies.safetyRatio, isPending: false }),
    useActionResetForecast: () => ({ mutate: mutateSpies.reset, isPending: false }),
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
    fg_id: "11111111-1111-4111-8111-111111111111",
    fg_code: "FG001",
    fg_name: "Parfum A",
    z_value: 1.65,
    lead_time: 30,
    current_stock: 10,
    need_produce: 5,
    total_forecast: 999,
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
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:run",
            "forecast:adjust",
            "forecast:finalize",
        ]);
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery() as never);
        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState() as never);
    });

    test("renders the final shared response shape (period grid + sales history + %SAFETY)", () => {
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

        const setSearch = vi.mocked(hooks.useForecastTableState).mock.results[0].value.setSearch;
        expect(setSearch).toHaveBeenCalledWith("FG001");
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

    test("error state renders stable error text", () => {
        vi.mocked(hooks.useForecastQuery).mockReturnValue(mockQuery({ isError: true, data: [], forecasts: { items: [], total: 0, page: 1, take: 25, query: {} } }) as never);

        render(<ForecastList />, { wrapper });

        expect(screen.getByText(/gagal memuat data forecast/i)).toBeTruthy();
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

        expect(mutateSpies.manualUpdate).toHaveBeenCalledWith(
            expect.objectContaining({ fg_id: FIXTURE_ROW.fg_id, month: 1, year: 2026, additional_ratio: 10 }),
            expect.anything(),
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

    test("%SAFETY badge opens the safety-ratio dialog pre-filled with row.add_ss_ratio", async () => {
        renderWithRow();

        fireEvent.click(screen.getByRole("button", { name: /15\.0%/ }));

        const input = await screen.findByLabelText(/tambahan safety ratio/i);
        expect((input as HTMLInputElement).value).toBe(String(FIXTURE_ROW.add_ss_ratio));

        mutateSpies.safetyRatio.mockImplementation((_body, opts) => opts?.onSuccess?.());
        fireEvent.change(input, { target: { value: "8" } });
        fireEvent.click(screen.getByRole("button", { name: /^simpan$/i }));

        expect(mutateSpies.safetyRatio).toHaveBeenCalledWith(
            expect.objectContaining({ fg_id: FIXTURE_ROW.fg_id, add_ss_ratio: 8 }),
            expect.anything(),
        );
    });

    test("reset only calls the mutation after the confirm dialog is accepted", async () => {
        mutateSpies.reset.mockImplementation((_id, opts) => opts?.onSuccess?.());

        renderWithRow();
        fireEvent.click(screen.getByRole("button", { name: /^reset$/i }));

        expect(mutateSpies.reset).not.toHaveBeenCalled();

        const confirmBtn = await screen.findByRole("button", { name: /reset forecast/i });
        fireEvent.click(confirmBtn);

        expect(mutateSpies.reset).toHaveBeenCalledWith(FIXTURE_ROW.fg_id, expect.anything());
    });
});
