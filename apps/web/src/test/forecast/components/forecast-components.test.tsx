/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AddRatioPopover } from "@/features/forecast/components/add-ratio-popover";
import { SafetyRatioDialog } from "@/features/forecast/components/safety-ratio-dialog";
import { ResetConfirmDialog } from "@/features/forecast/components/reset-confirm-dialog";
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

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const manualMutate = vi.fn();
const safetyMutate = vi.fn();
const resetMutate = vi.fn();
vi.mock("@/features/forecast/use.forecast", () => ({
    useFormForecastManualUpdate: () => ({ mutate: manualMutate, isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: safetyMutate, isPending: false }),
    useActionResetForecast: () => ({ mutate: resetMutate, isPending: false }),
}));

const month = {
    month: 1,
    year: 2026,
    base_forecast: 100,
    final_forecast: 120,
    trend: "UP" as const,
    status: "DRAFT" as const,
    is_actionable: true,
    additional_ratio: 5,
    safety_stock_ratio: 15,
    add_ss_ratio: 3,
    system_ratio: 25,
    model_used: "ETS" as const,
    actual_sales: null,
};

const row: ResponseForecastDTO = {
    fg_id: "fg-1",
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
    monthly_data: [month],
    safety_stock_summary: {
        safety_stock_quantity: 15,
        safety_stock_ratio: 15,
        mean_absolute_error: 5,
        last_updated: new Date("2026-01-01"),
    },
};

describe("AddRatioPopover", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("renders calculated final and opens preview on click", async () => {
        render(
            <AddRatioPopover fg_id="fg-1" fg_name="Parfum A" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        expect(await screen.findByText(/final forecast/i)).toBeTruthy();
    });

    test("submits additional_ratio within bounds", async () => {
        manualMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(
            <AddRatioPopover fg_id="fg-1" fg_name="Parfum A" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        const input = await screen.findByPlaceholderText("0");
        fireEvent.change(input, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(manualMutate).toHaveBeenCalledWith(
            expect.objectContaining({ fg_id: "fg-1", month: 1, year: 2026, additional_ratio: 10 }),
            expect.anything(),
        );
    });

    test("read-only when finalized", () => {
        render(
            <AddRatioPopover fg_id="fg-1" fg_name="Parfum A" month={{ ...month, status: "FINALIZED" }}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    });
});

describe("SafetyRatioDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("opens and submits add_ss_ratio from row", async () => {
        safetyMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(
            <SafetyRatioDialog open onOpenChange={() => {}} row={row} month={1} year={2026} />,
            { wrapper },
        );
        const input = screen.getByLabelText(/tambahan safety ratio/i);
        fireEvent.change(input, { target: { value: "8" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(safetyMutate).toHaveBeenCalledWith(
            expect.objectContaining({ fg_id: "fg-1", month: 1, year: 2026, add_ss_ratio: 8 }),
            expect.anything(),
        );
    });
});

describe("ResetConfirmDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("opens confirm dialog and submits reset", async () => {
        resetMutate.mockImplementation((_id, opts) => opts?.onSuccess?.());
        render(<ResetConfirmDialog open onOpenChange={() => {}} fg_id="fg-1" fg_name="Parfum A" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /reset forecast/i }));
        expect(resetMutate).toHaveBeenCalledWith("fg-1", expect.anything());
    });
});
