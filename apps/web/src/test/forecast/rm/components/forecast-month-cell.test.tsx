// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ForecastMonthCell } from "@/features/forecast/rm/components/forecast-month-cell";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const manualMutate = vi.fn();
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useFormForecastRmManualUpdate: () => ({ mutate: manualMutate, isPending: false }),
}));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
function wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const month: ResponseForecastRmDTO["monthly_data"][number] = {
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
    need_buy: false,
};

const row: ResponseForecastRmDTO = {
    item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM",
    z_value: 1.65, lead_time: 30, moq: 0, current_stock: 10, need_produce: 5,
    total_forecast: 120, safety_stock: 15, total_demand: 135, add_ss_ratio: 3, safety_percentage: 0, mape: null,
    sales_history: [
        { month: 10, year: 2025, actual_sales: 80 },
        { month: 11, year: 2025, actual_sales: 90 },
        { month: 12, year: 2025, actual_sales: 100 },
    ],
    monthly_data: [month],
    safety_stock_summary: {
        safety_stock_quantity: 15,
        safety_stock_ratio: 15,
        mean_absolute_error: 5,
        last_updated: new Date("2026-01-01"),
    },
    recipe_safety_stock_avg: 0,
    effective_safety_stock: 15,
    total_need: 120,
    total_need_horizon_effective: 1,
    net_stock: -5,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: -5,
    recommendation_quantity: 125,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

describe("ForecastMonthCell (RM) tooltip", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:rm:adjust"]);
    });

    test("shows a structured formula breakdown on hover", async () => {
        const finalizedRow: ResponseForecastRmDTO = { ...row, monthly_data: [{ ...month, status: "FINALIZED" }] };
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={finalizedRow} />, { wrapper });

        const trigger = document.querySelector('[data-slot="tooltip-trigger"]');
        if (!trigger) throw new Error("Tooltip trigger not rendered");
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Jan 2026")).toBeTruthy();
        expect(within(tooltip).getByText("FINALIZED")).toBeTruthy();
        expect(within(tooltip).getByText("Safety Stock Ratio")).toBeTruthy();
        expect(within(tooltip).getByText("Final Forecast")).toBeTruthy();
        expect(within(tooltip).getByText(/Model ETS/i)).toBeTruthy();
    });

    test("labels safety terms as not applicable for a non-actionable period", async () => {
        const nonActionableRow: ResponseForecastRmDTO = { ...row, monthly_data: [{ ...month, month: 2, is_actionable: false }] };
        render(<ForecastMonthCell period={{ month: 2, year: 2026 }} row={nonActionableRow} />, { wrapper });

        const trigger = screen.getByRole("button", { name: /ubah forecast kain katun periode feb 2026, nilai 120/i });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText(/tidak berlaku untuk periode non-actionable/i)).toBeTruthy();
        expect(within(tooltip).queryByText("Safety Stock Ratio")).toBeNull();
    });

    test("opens manual adjustment from a keyboard-accessible named button", async () => {
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={row} />, { wrapper });
        const trigger = screen.getByRole("button", { name: /ubah forecast kain katun periode jan 2026, nilai 120/i });
        await act(async () => {
            trigger.focus();
        });
        await act(async () => {
            fireEvent.click(trigger, { detail: 0 });
        });
        expect(await screen.findByText("Penyesuaian Forecast RM")).toBeTruthy();
    });

    test("renders finalized month content without button semantics", () => {
        const finalizedRow: ResponseForecastRmDTO = { ...row, monthly_data: [{ ...month, status: "FINALIZED" }] };
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={finalizedRow} />, { wrapper });
        expect(screen.queryByRole("button", { name: /ubah forecast/i })).toBeNull();
        expect(screen.getByText("120")).toBeTruthy();
    });

    test("renders a mutable month as non-interactive without forecast:rm:adjust", () => {
        permissionState.permissions = new Set();
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={row} />, { wrapper });
        expect(screen.queryByRole("button", { name: /ubah forecast/i })).toBeNull();
        expect(screen.getByText("120")).toBeTruthy();
    });
});

describe("ForecastMonthCell (RM) buffer marker", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:rm:adjust"]);
    });

    const buffered: ResponseForecastRmDTO = {
        ...row,
        monthly_data: [{ ...month, additional_ratio: 0, final_forecast: 1300, buffer_percentage: 10, buffer_quantity: 100 }],
    };

    test("shows the buffer marker and the breakdown line from the API fields", async () => {
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={buffered} />, { wrapper });
        expect(screen.getByText("B +10%")).toBeTruthy();

        const trigger = screen.getByRole("button", { name: /ubah forecast kain katun periode jan 2026/i });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Forecast 1.200 + Buffer 10% (100) = 1.300")).toBeTruthy();
    });

    test("keeps the additional-ratio marker next to the buffer marker", () => {
        const both: ResponseForecastRmDTO = {
            ...row,
            monthly_data: [{ ...month, additional_ratio: 5, final_forecast: 1300, buffer_percentage: 10, buffer_quantity: 100 }],
        };
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={both} />, { wrapper });
        expect(screen.getByText("B +10%")).toBeTruthy();
        expect(screen.getByText("+5%")).toBeTruthy();
    });

    test("shows no marker when buffer_quantity is 0 or absent", () => {
        const zero: ResponseForecastRmDTO = {
            ...row,
            monthly_data: [{ ...month, buffer_percentage: 10, buffer_quantity: 0 }],
        };
        const { unmount } = render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={zero} />, { wrapper });
        expect(screen.queryByText(/^B \+/)).toBeNull();
        unmount();
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={row} />, { wrapper });
        expect(screen.queryByText(/^B \+/)).toBeNull();
    });
});
