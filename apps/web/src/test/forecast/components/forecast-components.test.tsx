/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AddRatioPopover } from "@/features/forecast/components/add-ratio-popover";
import { SafetyRatioDialog } from "@/features/forecast/components/safety-ratio-dialog";
import { ResetConfirmDialog } from "@/features/forecast/components/reset-confirm-dialog";
import { BulkResetConfirmDialog } from "@/features/forecast/components/bulk-reset-confirm-dialog";
import { RunForecastDialog } from "@/features/forecast/components/run-dialog";
import { FinalizeForecastDialog } from "@/features/forecast/components/finalize-dialog";
import { getMutableSafetyAnchor } from "@/features/forecast/components/safety-ratio-state";
import { ForecastProductLabel } from "@/features/forecast/components/forecast-product-label";
import { ForecastMonthCell } from "@/features/forecast/components/forecast-month-cell";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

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

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useRunForecastSettings: () => ({
        data: { forecast_method: "MODEL", fg_forecast_active: true },
        isPending: false,
        isError: false,
    }),
}));

const manualMutate = vi.fn();
const safetyMutate = vi.fn();
const resetMutate = vi.fn();
const bulkResetMutate = vi.fn();
const runMutate = vi.fn();
const finalizeMutate = vi.fn();
vi.mock("@/features/forecast/use.forecast", () => ({
    useFormForecastManualUpdate: () => ({ mutate: manualMutate, isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: safetyMutate, isPending: false }),
    useActionResetForecast: () => ({ mutate: resetMutate, isPending: false }),
    useActionBulkResetForecast: () => ({ mutate: bulkResetMutate, isPending: false }),
    useActionRunForecast: () => ({ mutate: runMutate, isPending: false }),
    useForecastRunStatus: () => ({ data: undefined, isFetching: false }),
    useActionFinalizeForecast: () => ({ mutate: finalizeMutate, isPending: false }),
}));

const month = {
    month: 1,
    year: 2026,
    base_forecast: 100,
    gross_forecast: 100,
    final_forecast: 120,
    trend: "UP" as const,
    status: "DRAFT" as const,
    is_actionable: true,
    additional_ratio: 5,
    safety_stock_ratio: 15,
    add_ss_ratio: 3,
    system_ratio: 25,
    model_used: "ETS" as const,
    mape: null,
    actual_sales: null,
};

const row: ResponseForecastDTO = {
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
    total_forecast: 120,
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
    monthly_data: [month],
    safety_stock_summary: {
        safety_stock_quantity: 15,
        safety_stock_ratio: 15,
        mean_absolute_error: 5,
        last_updated: new Date("2026-01-01"),
    },
};

describe("ForecastProductLabel group rank", () => {
    test("shows highlighted top group ranks when groups are hidden", () => {
        const group = { id: "group-a", name: "Group A", role: "MAIN_BOTTLE" as const };
        const { rerender } = render(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: 1 }} showGroup={false} />);
        const pill = screen.getByText("#1 Group A");
        expect(pill.className).toContain("border-highlight/45");
        expect(pill.className).toContain("bg-highlight/18");
        expect(pill.className).toContain("text-highlight-foreground");
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: { ...group, name: "Group E" }, forecast_group_rank: 5 }} showGroup={false} />);
        expect(screen.getByText("#5 Group E")).toBeTruthy();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: 6 }} showGroup={false} />);
        expect(screen.getByText("#6 Group A")).toBeTruthy();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: 0 }} showGroup={false} />);
        expect(screen.queryByText(/Group A/)).toBeNull();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: 2 }} showGroup={true} />);
        expect(screen.getAllByText("#2 Group A")).toHaveLength(1);
        expect(screen.queryByText("Group A")).toBeNull();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: 7 }} showGroup={false} />);
        expect(screen.queryByText(/Group A/)).toBeNull();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: group, forecast_group_rank: null }} showGroup={false} />);
        expect(screen.queryByText(/Group A/)).toBeNull();
        rerender(<ForecastProductLabel row={{ ...row, forecast_group: null, forecast_group_rank: 1 }} showGroup={false} />);
        expect(screen.queryByText(/Belum Dikelompokkan/)).toBeNull();
    });
});

describe("AddRatioPopover", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("renders calculated final and opens preview on click", async () => {
        render(
            <AddRatioPopover item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        expect(await screen.findByText(/final forecast/i)).toBeTruthy();
    });

    test("uses the canonical Shadcn ratio field and preview layout", async () => {
        render(
            <AddRatioPopover item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );

        fireEvent.click(screen.getByRole("button"));

        const input = await screen.findByLabelText("Add Ratio");
        expect(input.getAttribute("data-slot")).toBe("input");
        expect(input.className).toContain("pr-10");
        expect(screen.getByText(/Final Forecast dihitung dan dikembalikan oleh backend/i)).toBeTruthy();
        expect(screen.getByText("Penyesuaian Forecast")).toBeTruthy();
    });

    test("submits additional_ratio within bounds", async () => {
        manualMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(
            <AddRatioPopover item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        const input = await screen.findByPlaceholderText("0");
        fireEvent.change(input, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        await waitFor(() =>
            expect(manualMutate).toHaveBeenCalledWith(
                expect.objectContaining({ item_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, additional_ratio: 10 }),
                expect.anything(),
            ),
        );
    });

    test("persisted Percentage blocks manual submission even when mounted directly", async () => {
        render(
            <AddRatioPopover item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={{ ...month, model_used: "PERCENTAGE" }}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button", { name: "120" }));
        const input = await screen.findByLabelText("Add Ratio");
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
        expect(input.hasAttribute("readonly")).toBe(true);
        const form = input.closest("form");
        if (!form) throw new Error("Add Ratio form not rendered");
        await act(async () => fireEvent.submit(form));
        expect(manualMutate).not.toHaveBeenCalled();
    });

    test("read-only when finalized", async () => {
        render(
            <AddRatioPopover item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={{ ...month, status: "FINALIZED" }}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );

        fireEvent.click(screen.getByRole("button", { name: "120" }));

        expect(await screen.findByText("Penyesuaian Forecast")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
        const input = screen.getByLabelText("Add Ratio");
        input.focus();
        expect(document.activeElement).toBe(input);
        fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
        const form = input.closest("form");
        if (!form) throw new Error("Add Ratio form not rendered");
        await act(async () => {
            fireEvent.submit(form);
        });
        expect(manualMutate).not.toHaveBeenCalled();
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
        expect(screen.getByText("15.0%", { selector: "dd" })).toBeTruthy();
        fireEvent.change(input, { target: { value: "8" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        await waitFor(() =>
            expect(safetyMutate).toHaveBeenCalledWith(
                expect.objectContaining({ item_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, add_ss_ratio: 8 }),
                expect.anything(),
            ),
        );
    });

    test("does not submit add_ss_ratio outside shared schema bounds", async () => {
        render(
            <SafetyRatioDialog open onOpenChange={() => {}} row={row} month={1} year={2026} />,
            { wrapper },
        );
        fireEvent.change(screen.getByLabelText(/tambahan safety ratio/i), { target: { value: "1000" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(safetyMutate).not.toHaveBeenCalled();
    });

    test("persisted Percentage prevents additional safety regardless of settings", () => {
        const percentageRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, model_used: "PERCENTAGE" }],
        };
        expect(getMutableSafetyAnchor(percentageRow, 1, 2026)).toBeNull();
        render(
            <SafetyRatioDialog open onOpenChange={() => {}} row={percentageRow} month={1} year={2026} />,
            { wrapper },
        );
        expect(screen.queryByLabelText(/tambahan safety ratio/i)).toBeNull();
        expect(safetyMutate).not.toHaveBeenCalled();
    });

    test("does not render for a non-mutable anchor forecast", () => {
        const finalizedRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, status: "FINALIZED" }],
        };

        render(
            <SafetyRatioDialog open onOpenChange={() => {}} row={finalizedRow} month={1} year={2026} />,
            { wrapper },
        );

        expect(screen.queryByLabelText(/tambahan safety ratio/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /^simpan$/i })).toBeNull();
    });
});

describe("Forecast form dialogs", () => {
    beforeEach(() => vi.clearAllMocks());

    test("Run Forecast uses Shadcn form selects for finite choices", () => {
        render(<RunForecastDialog open onOpenChange={() => {}} />, { wrapper });
        expect(screen.getAllByRole("combobox")).toHaveLength(4);
        expect(screen.queryByRole("spinbutton")).toBeNull();
    });

    test("Finalize uses Shadcn form selects for month and year", () => {
        render(<FinalizeForecastDialog open onOpenChange={() => {}} defaultMonth={1} defaultYear={2026} />, { wrapper });
        expect(screen.getAllByRole("combobox")).toHaveLength(2);
        expect(screen.queryByRole("spinbutton")).toBeNull();
    });

    test("Finalize explains the selected period lock and authorized reopening", () => {
        render(<FinalizeForecastDialog open onOpenChange={() => {}} defaultMonth={1} defaultYear={2026} />, { wrapper });

        expect(
            screen.getByText(
                "Finalisasi mengunci forecast pada periode yang dipilih. Untuk mengubah atau menjalankan ulang forecast, buka kembali periode melalui Unfinalize dengan permission yang sesuai.",
            ),
        ).toBeTruthy();
        expect(screen.queryByText(/Arsip menyimpan/i)).toBeNull();
        expect(screen.queryByText(/sampai periode dihapus/i)).toBeNull();
    });
});

describe("ForecastMonthCell tooltip", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    const percentageMonth = (month: number, safetyAddition: number): ResponseForecastDTO["monthly_data"][number] => ({
        month, year: 2026, base_forecast: 1000, gross_forecast: 1000 + safetyAddition, safety_addition: safetyAddition, final_forecast: 1000 + safetyAddition,
        trend: "STABLE", status: "DRAFT", is_actionable: true,
        additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
        system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
    });

    async function openTooltip() {
        const trigger = document.querySelector('[data-slot="tooltip-trigger"]');
        if (!trigger) throw new Error("Tooltip trigger not rendered");
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
        return screen.findByRole("tooltip");
    }

    test.each([1, 2])("names the scope average Sales as the Gudang base in M%i, without Sales M−1 or nilai M1 (BR12)", async (month) => {
        render(<ForecastMonthCell period={{ month, year: 2026 }} row={{
            ...row, monthly_data: [percentageMonth(month, 280)], safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20,
        }} />, { wrapper });

        const tooltip = await openTooltip();
        expect(within(tooltip).getByText("Safety Stock Gudang (20% × rata-rata Sales)")).toBeTruthy();
        expect(within(tooltip).getByText(/Safety Stock Toko dan Gudang masuk ke bulan Forecast Percentage M1 sampai Bulan penerapan kelompok FG \(Top 6 atau Lainnya\)\./)).toBeTruthy();
        expect(tooltip.textContent).not.toContain("Sales M−1");
        expect(tooltip.textContent).not.toContain("nilai M1");
        expect(tooltip.textContent).not.toContain("nilainya sama dengan M1");
    });

    test("shows no Toko or Gudang line and no note in a Percentage month without an addition (AC15)", async () => {
        render(<ForecastMonthCell period={{ month: 4, year: 2026 }} row={{
            ...row, monthly_data: [percentageMonth(4, 0)], safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20,
        }} />, { wrapper });

        expect(screen.queryByText("+Toko 120")).toBeNull();
        expect(screen.queryByText("+Gudang 160")).toBeNull();
        const tooltip = await openTooltip();
        expect(within(tooltip).queryByText(/Safety Stock Gudang \(/)).toBeNull();
        expect(within(tooltip).queryByText("Safety Stock Toko")).toBeNull();
    });

    test("shows a structured light formula breakdown on hover", async () => {
        const finalizedRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, status: "FINALIZED" }],
        };
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={finalizedRow} />, { wrapper });

        const trigger = document.querySelector('[data-slot="tooltip-trigger"]');
        if (!trigger) throw new Error("Tooltip trigger not rendered");
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        const content = document.querySelector('[data-slot="tooltip-content"]');
        if (!content) throw new Error("Tooltip content not rendered");
        expect(content.className).toContain("bg-popover");
        expect(content.className).toContain("text-popover-foreground");
        expect(within(tooltip).getByText("Jan 2026")).toBeTruthy();
        expect(within(tooltip).getByText("FINALIZED")).toBeTruthy();
        expect(within(tooltip).getByText("Safety Stock Ratio")).toBeTruthy();
        expect(within(tooltip).getByText("Add Safety Ratio")).toBeTruthy();
        expect(within(tooltip).getByText("Manual Ratio")).toBeTruthy();
        expect(within(tooltip).getByText("Base Forecast")).toBeTruthy();
        expect(within(tooltip).getByText("Final Forecast")).toBeTruthy();
        expect(within(tooltip).getByText("Forecast sebelum stok")).toBeTruthy();
        expect(within(tooltip).getByText("Alokasi stok")).toBeTruthy();
        expect(within(tooltip).getByText(/Model ETS/i)).toBeTruthy();
    });

    test("labels safety terms as not applicable for a non-actionable period", async () => {
        const nonActionableRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, month: 2, is_actionable: false }],
        };
        render(<ForecastMonthCell period={{ month: 2, year: 2026 }} row={nonActionableRow} />, { wrapper });

        const trigger = screen.getByRole("button", { name: /ubah forecast parfum a periode feb 2026, nilai 120/i });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText(/tidak berlaku untuk periode non-actionable/i)).toBeTruthy();
        expect(within(tooltip).queryByText("Safety Stock Ratio")).toBeNull();
        expect(within(tooltip).queryByText("Add Safety Ratio")).toBeNull();
    });

    test("opens manual adjustment from a keyboard-accessible named button", async () => {
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={row} />, { wrapper });

        const trigger = screen.getByRole("button", {
            name: /ubah forecast parfum a periode jan 2026, nilai 120/i,
        });
        await act(async () => {
            trigger.focus();
        });
        expect(document.activeElement).toBe(trigger);

        await act(async () => {
            fireEvent.click(trigger, { detail: 0 });
        });

        expect(await screen.findByText("Penyesuaian Forecast")).toBeTruthy();
        expect(screen.getByLabelText("Add Ratio")).toBeTruthy();
    });

    test("Percentage shows gross and net meanings without manual edit controls", async () => {
        const percentageRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, model_used: "PERCENTAGE", additional_ratio: 0 }],
        };
        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={percentageRow} />, { wrapper });
        expect(screen.queryByRole("button", { name: /ubah forecast/i })).toBeNull();
        const readOnlyValue = screen.getByLabelText(/forecast parfum a periode jan 2026, nilai 120/i);
        await act(async () => readOnlyValue.focus());
        expect(document.activeElement).toBe(readOnlyValue);
        const trigger = document.querySelector('[data-slot="tooltip-trigger"]');
        if (!trigger) throw new Error("Tooltip trigger not rendered");
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Percentage")).toBeTruthy();
        expect(within(tooltip).getByText("Base Forecast")).toBeTruthy();
        expect(within(tooltip).getByText("Final Forecast")).toBeTruthy();
        expect(within(tooltip).queryByText("Gross Demand (sebelum stok)")).toBeNull();
        expect(within(tooltip).queryByText("Forecast sebelum stok")).toBeNull();
        expect(within(tooltip).getByText(/sisanya dialokasikan lagi mulai M1/i)).toBeTruthy();
        expect(within(tooltip).getByText(/ubah growth atau EDAR/i)).toBeTruthy();
        expect(within(tooltip).queryByText("Manual Ratio")).toBeNull();
        expect(within(tooltip).queryByText("Add Safety Ratio")).toBeNull();
        expect(within(tooltip).queryByText(/klik nilai/i)).toBeNull();
    });

    test("renders finalized month content without button semantics", () => {
        const finalizedRow: ResponseForecastDTO = {
            ...row,
            monthly_data: [{ ...month, status: "FINALIZED" }],
        };

        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={finalizedRow} />, { wrapper });

        expect(screen.queryByRole("button", { name: /ubah forecast/i })).toBeNull();
        expect(screen.getByText("120")).toBeTruthy();
    });

    test("renders a mutable month as non-interactive without adjust permission", () => {
        permissionState.permissions = new Set();

        render(<ForecastMonthCell period={{ month: 1, year: 2026 }} row={row} />, { wrapper });

        expect(screen.queryByRole("button", { name: /ubah forecast/i })).toBeNull();
        expect(screen.getByText("120")).toBeTruthy();
    });
});

describe("ResetConfirmDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("opens confirm dialog and submits reset with active month/year", async () => {
        resetMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(<ResetConfirmDialog open onOpenChange={() => {}} item_id="11111111-1111-4111-8111-111111111111" item_name="Parfum A" month={1} year={2026} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /reset forecast/i }));
        expect(resetMutate).toHaveBeenCalledWith({ item_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026 }, expect.anything());
    });
});

describe("BulkResetConfirmDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("renders selected SKUs and confirms with all item_ids", async () => {
        bulkResetMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        const onSuccess = vi.fn();
        render(
            <BulkResetConfirmDialog
                open onOpenChange={() => {}}
                rows={[{ item_id: "11111111-1111-4111-8111-111111111111", sku: "FG001" }, { item_id: "22222222-2222-4222-8222-222222222222", sku: "FG002" }]}
                month={1} year={2026}
                onSuccess={onSuccess}
            />,
            { wrapper },
        );
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("FG002")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /reset 2 fg/i }));
        expect(bulkResetMutate).toHaveBeenCalledWith(
            { item_ids: ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"], month: 1, year: 2026 },
            expect.anything(),
        );
        expect(onSuccess).toHaveBeenCalled();
    });
});
