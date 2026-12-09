// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { flexRender } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const planningMocks = vi.hoisted(() => ({ search: {} as Record<string, string | number>, navigate: vi.fn() }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { profile: { first_name: "Test", last_name: "Planner" }, position: { name: "Planner" }, division: { name: "Operations" }, role: "staff" } }) }));
vi.mock("@/features/forecast/rm/use.planning-report", () => ({ useActionRmPlanningReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }) }));
vi.mock("@/features/forecast/rm/use.planning", () => ({
    useActionRmPlanningHorizon: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useFormRmPlanningOverride: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningReset: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningVisibility: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
    useNavigate: () => planningMocks.navigate,
    useSearch: () => planningMocks.search,
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} }),
    active: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn().mockResolvedValue({
        forecast_method: "AUTO", use_lead_time: false, sales_history_months: 6, safety_window_months: 12, fg_forecast_active: true,
        auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date("2026-01-01"),
    }),
}));
const rmRow = (patch: Partial<ResponseForecastRmDTO> = {}): ResponseForecastRmDTO => ({
    item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
    total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: null,
    sales_history: [{ month: 1, year: 2026, actual_sales: 100 }],
    monthly_data: [],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 55.5,
    effective_safety_stock: 10,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: 40,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: 40,
    recommendation_quantity: 60,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
    recommendation_correction: null,
    planning: { source: "FG_BOM", group: "FFO", supplier_priority_valid: true, purchase_category: "FRAGRANCE", work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [{ month: 1, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 60 },
    ...patch,
});
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn(),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), unfinalize: vi.fn(), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
    saveWorkOrder: vi.fn(), resetWorkOrder: vi.fn(),
    listOpenPo: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";
import { getRmRecommendationColumns, hasProdevReservation } from "@/features/forecast/rm/components/recommendation-columns";
import * as rmService from "@/features/forecast/rm/rm.service";

const baseOptions = {
    periods: [{ month: 1, year: 2026 }],
    fgForecastActive: true,
    onEditSafetyRatio: vi.fn(),
    onRunRow: vi.fn(),
    onResetRow: vi.fn(),
    onWorkOrder: vi.fn(),
    onEditHorizon: vi.fn(),
};

const ids = (columns: ReturnType<typeof getRmRecommendationColumns>) => columns.map((column) => column.id);

describe("hasProdevReservation", () => {
    test("is true only when a row holds a reservation above 0 (BR8)", () => {
        expect(hasProdevReservation([rmRow({ prodev_reservation: 12 })])).toBe(true);
        expect(hasProdevReservation([rmRow(), rmRow({ prodev_reservation: 0.5 })])).toBe(true);
    });

    test("is false for no rows, an absent field, or a reservation of 0", () => {
        expect(hasProdevReservation(undefined)).toBe(false);
        expect(hasProdevReservation([])).toBe(false);
        expect(hasProdevReservation([rmRow()])).toBe(false);
        expect(hasProdevReservation([rmRow({ prodev_reservation: 0 })])).toBe(false);
    });
});

describe("Cadangan Prodev column", () => {
    test("has no column unless the table asks for it", () => {
        expect(ids(getRmRecommendationColumns(baseOptions))).not.toContain("prodev_reservation");
        expect(ids(getRmRecommendationColumns({ ...baseOptions, showProdevReservation: false }))).not.toContain("prodev_reservation");
    });

    test("sits right after 'Stok + Open PO' and shows the reservation of each row", () => {
        const columns = getRmRecommendationColumns({ ...baseOptions, showProdevReservation: true });
        const list = ids(columns);
        expect(list.indexOf("prodev_reservation")).toBe(list.indexOf("current_stock_open_po") + 1);

        const column = columns.find((item) => item.id === "prodev_reservation")!;
        const cellOf = (row: ResponseForecastRmDTO) => {
            // reason: the cell only reads `row.original`, so a bare context is enough for this render.
            const context = { row: { original: row } } as never;
            return render(<div>{flexRender(column.cell, context)}</div>).container.textContent;
        };
        expect(cellOf(rmRow({ prodev_reservation: 12.5 }))).toBe("12,5");
        expect(cellOf(rmRow())).toBe("—");
        expect(cellOf(rmRow({ prodev_reservation: 0 }))).toBe("—");
    });
});

describe("ForecastRmList Cadangan Prodev", () => {
    function renderList() {
        planningMocks.search = { group: "FFO" };
        return render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <ForecastRmList />
            </QueryClientProvider>,
        );
    }
    const answer = (rows: ResponseForecastRmDTO[]) =>
        vi.mocked(rmService.list).mockResolvedValue({ items: rows, total: rows.length, page: 1, take: 25, query: {} } as never);

    test("shows the column when one row has a reservation above 0", async () => {
        answer([rmRow({ prodev_reservation: 12 }), rmRow({ item_id: "botol", sku: "RM-002", name: "Botol" })]);
        renderList();

        await screen.findByText("RM-002");
        const header = screen.getByRole("columnheader", { name: /Cadangan Prodev/ });
        expect(header).toBeDefined();
        const row = screen.getByText("RM-001").closest("tr") as HTMLElement;
        expect(within(row).getByText("12")).toBeDefined();
    });

    test("shows no column and no text when no row has a reservation", async () => {
        answer([rmRow(), rmRow({ item_id: "botol", sku: "RM-002", name: "Botol", item_type: "RM", prodev_reservation: 0 })]);
        renderList();

        await screen.findByText("RM-002");
        expect(screen.queryByRole("columnheader", { name: /Cadangan Prodev/ })).toBeNull();
        expect(screen.queryByText(/Cadangan Prodev/)).toBeNull();
    });
});
