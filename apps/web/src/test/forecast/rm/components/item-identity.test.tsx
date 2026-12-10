// @vitest-environment jsdom
// S3b-1 T18 (ui.md → Screen design decisions): identity, one Stok, Kertas Tester, Sementara, FG Forecast inactive.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const mocks = vi.hoisted(() => ({
    search: {} as Record<string, string | number | boolean>,
    fgActive: true,
    rows: [] as unknown[],
}));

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
    useNavigate: () => vi.fn(),
    useSearch: () => mocks.search,
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/master/rm-category/rm-category.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 500 }),
}));
vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} }),
    active: vi.fn().mockResolvedValue(null),
    create: vi.fn(), update: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true }),
}));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/rm/sign-off/use.sign-off")>()),
    useRmSignOff: () => ({ data: undefined, isLoading: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn().mockImplementation(async () => ({
        forecast_method: "MODEL", use_lead_time: false, sales_history_months: 6, safety_window_months: 12,
        fg_forecast_active: mocks.fgActive, auto_selection_metric: "MAE", auto_mape_threshold: null,
        updated_by: null, updated_at: new Date("2026-01-01"),
    })),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockImplementation(async () => ({ items: mocks.rows, total: mocks.rows.length, page: 1, take: 25, query: {} })),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), unfinalize: vi.fn(), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
    saveWorkOrder: vi.fn(), resetWorkOrder: vi.fn(),
    listOpenPo: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";
import { ForecastRmTmpList } from "@/features/forecast/rm/components/forecast-rm-tmp-list";

const ID_KA = "11111111-1111-4111-8111-111111111111";
const ID_KT = "22222222-2222-4222-8222-222222222222";

function itemRow(overrides: Partial<ResponseForecastRmDTO> & { item_id: string; sku: string; name: string; item_type: "FG" | "RM" }): ResponseForecastRmDTO {
    return {
        z_value: 1.65, lead_time: 14, moq: 0, current_stock: 73, need_produce: 20,
        total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: null,
        sales_history: [{ month: 1, year: 2026, actual_sales: 100 }],
        monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "HOLT_WINTERS", actual_sales: null, need_buy: true }],
        safety_stock_summary: null, recipe_safety_stock_avg: 55.5, effective_safety_stock: 10,
        total_need: 100, total_need_horizon_effective: 1, net_stock: 63, open_po_quantity: 0, open_po_monthly: [],
        available_stock: 63, recommendation_quantity: 47, total_need_horizon: null,
        work_order_status: null, work_order_quantity: null, work_order_id: null, work_order_version: null,
        recommendation_correction: null,
        planning: { source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, purchase_category: null, work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [{ month: 1, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 47 },
        ...overrides,
    } as ResponseForecastRmDTO;
}

const KA_ROW = itemRow({ item_id: ID_KA, sku: "KA-0.6MM", name: "Kertas 0.6 mm", item_type: "RM", uom: "KG" });
const KT_ROW = itemRow({ item_id: ID_KT, sku: "KTP-GOR", name: "Tester GOR", item_type: "FG", uom: "PCS" });

function renderUi(node: ReactNode) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

const headerTexts = () => screen.getAllByRole("columnheader").map((header) => header.textContent?.trim() ?? "");

beforeEach(() => {
    class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    mocks.fgActive = true;
    mocks.rows = [KA_ROW, KT_ROW];
    localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("RM Recommendation list on items", () => {
    test("Master list: SKU is the first data column and Nama shows the FG or RM chip (AC1)", async () => {
        mocks.search = { start_month: 1, start_year: 2026 };
        renderUi(<ForecastRmList />);
        await screen.findByText("KA-0.6MM");
        const headers = headerTexts().filter((text) => text !== "");
        expect(headers[0]).toMatch(/^SKU/);
        expect(headers[1]).toMatch(/^Nama/);
        expect(headers.join("|")).not.toMatch(/Kode|Nama RM/);
        const kaRow = screen.getByText("Kertas 0.6 mm").closest("tr") as HTMLElement;
        const ktRow = screen.getByText("Tester GOR").closest("tr") as HTMLElement;
        expect(within(kaRow).getByText("RM")).toBeTruthy();
        expect(within(ktRow).getByText("FG")).toBeTruthy();
    });

    test("group list: one Stok value and no Di QC or Belum SO (AC10)", async () => {
        mocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderUi(<ForecastRmList />);
        await screen.findByText("KA-0.6MM");
        const table = screen.getByRole("table");
        expect(headerTexts().filter((text) => text !== "")[0]).toMatch(/^SKU/);
        expect(within(table).queryByText(/Di QC/)).toBeNull();
        expect(within(table).queryByText(/Belum SO/)).toBeNull();
        expect(within(table).queryByText(/Saldo terakhir/)).toBeNull();
        expect(within(table).getAllByText("Stok: 73").length).toBe(2);
    });

    test("Kertas Tester lists KA before KT and has no pack, yield, or Base column (AC14, AC16)", async () => {
        mocks.search = { group: "TESTER", start_month: 1, start_year: 2026 };
        renderUi(<ForecastRmList />);
        await screen.findByText("KA-0.6MM");
        const table = screen.getByRole("table");
        const text = within(table).getAllByRole("row").map((row) => row.textContent ?? "");
        const ka = text.findIndex((value) => value.includes("KA-0.6MM"));
        const kt = text.findIndex((value) => value.includes("KTP-GOR"));
        expect(ka).toBeGreaterThan(0);
        expect(kt).toBeGreaterThan(ka);
        const headers = headerTexts().join("|");
        expect(headers).not.toMatch(/Grup|Yield|Pack|Base|Final Rekomendasi/);
        expect(headers).toMatch(/Rekomendasi/);
        expect(screen.queryByText("Anchor di-override")).toBeNull();
    });

    test("FG Forecast inactive shows no mode Alert and keeps Run visible (S3b-2)", async () => {
        mocks.search = { start_month: 1, start_year: 2026 };
        mocks.fgActive = false;
        renderUi(<ForecastRmList />);
        await screen.findByText("KA-0.6MM");
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.queryByText(/Mode RM Issuance untuk item belum tersedia/)).toBeNull();
        expect(screen.getAllByRole("button", { name: /Run Forecast/ }).length).toBeGreaterThan(0);
    });

    test("RM_ENGINE item row shows SKU, chip, month value, and Safety from the item rows; an old rm row is absent (AC32)", async () => {
        mocks.search = { start_month: 1, start_year: 2026 };
        mocks.fgActive = false;
        mocks.rows = [itemRow({
            item_id: ID_KA, sku: "R1-SKU", name: "Resin Satu", item_type: "RM", uom: "KG",
            monthly_data: [{ month: 1, year: 2026, base_forecast: 321, final_forecast: 321, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "HOLT_WINTERS", actual_sales: null, need_buy: true }],
            effective_safety_stock: 777,
            planning: { ...itemRow({ item_id: ID_KA, sku: "x", name: "x", item_type: "RM" }).planning!, safety_stock: 777 },
        })];
        renderUi(<ForecastRmList />);
        await screen.findByText("R1-SKU");
        const table = screen.getByRole("table");
        const row = screen.getByText("Resin Satu").closest("tr") as HTMLElement;
        expect(within(row).getByText("RM")).toBeTruthy();
        expect(within(row).getByText("R1-SKU")).toBeTruthy();
        expect(row.textContent).toContain("321");
        expect(headerTexts().join("|")).toMatch(/Safety/);
        expect(row.textContent).toContain("777");
        expect(within(table).queryByText("KA-0.6MM")).toBeNull();
        expect(within(table).getAllByRole("row").length).toBe(2);
    });

    test("FG Forecast active shows no mode Alert", async () => {
        mocks.search = { start_month: 1, start_year: 2026 };
        renderUi(<ForecastRmList />);
        await screen.findByText("KA-0.6MM");
        expect(screen.queryByText(/Mode RM Issuance untuk item belum tersedia/)).toBeNull();
    });
});

describe("Recommendation Sementara on items", () => {
    test("shows SKU first, one Stok, and no Finalize, Unfinalize, or sign-off (AC23)", async () => {
        mocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderUi(<ForecastRmTmpList />);
        await screen.findByText("KA-0.6MM");
        expect(headerTexts().filter((text) => text !== "")[0]).toMatch(/^SKU/);
        const table = screen.getByRole("table");
        expect(within(table).queryByText(/Di QC/)).toBeNull();
        expect(within(table).getAllByText("Stok: 73").length).toBe(2);
        expect(screen.queryByRole("button", { name: /Finalize/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Unfinalize/ })).toBeNull();
        expect(screen.queryByText(/Dibuat Oleh|Diketahui Oleh/)).toBeNull();
    });

    test("FG Forecast inactive shows no mode Alert and an item row (S3b-2)", async () => {
        mocks.search = { start_month: 1, start_year: 2026 };
        mocks.fgActive = false;
        renderUi(<ForecastRmTmpList />);
        await screen.findByText("KA-0.6MM");
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.queryByText(/Mode RM Issuance untuk item belum tersedia/)).toBeNull();
    });
});
