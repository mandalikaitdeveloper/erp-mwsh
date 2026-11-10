/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

const state = vi.hoisted(() => ({
    csvParams: {} as QueryForecastDTO,
    print: vi.fn(() => true),
    query: { is_others: true, start_month: 12, start_year: 2026, horizon: 2, search: "BOX", status: "DRAFT", sortBy: "code", sortOrder: "desc", page: 2, take: 25 } as QueryForecastDTO,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: null }) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => false }) }));
vi.mock("@/components/auth/can", () => ({ Can: () => null }));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: () => ({ data: {} }) }));
vi.mock("@/features/forecast/others/use.others", () => ({
    useForecastOthersQuery: () => ({ data: [{ fg_slug: "box" }], meta: { total: 30 }, isLoading: false, isError: false }),
    useActionUnfinalizeForecastOthers: () => ({ mutate: vi.fn(), isPending: false }),
    useForecastOthersTableState: () => ({ queryParams: state.query, start_month: 12, start_year: 2026, horizon: 2, search: "BOX", setSearch: vi.fn() }),
}));
vi.mock("@/features/forecast/components/csv-export-button", () => ({
    ForecastCsvExportButton: ({ params }: { params: QueryForecastDTO }) => { state.csvParams = params; return null; },
}));
vi.mock("@/features/forecast/use.forecast-report", () => ({ useActionForecastReport: () => ({ printPdf: state.print, exportCsv: vi.fn(), isPending: false }) }));
vi.mock("@/components/ui/table/data", () => ({
    DataTable: ({ onVisibleColumnIdsChange }: { onVisibleColumnIdsChange: (ids: string[]) => void }) => (
        <button onClick={() => onVisibleColumnIdsChange(["select", "total_demand", "safety_stock", "fg_code", "actions"])}>Change visible columns</button>
    ),
}));
vi.mock("@/features/forecast/others/components/base-forecast-dialog", () => ({ BaseForecastDialog: () => null }));
vi.mock("@/features/forecast/components/reset-confirm-dialog", () => ({ ResetConfirmDialog: () => null }));
vi.mock("@/features/forecast/others/components/finalize-others-dialog", () => ({ FinalizeOthersDialog: () => null }));
vi.mock("@/features/forecast/others/components/bulk-reset-confirm-dialog", () => ({ BulkResetOthersConfirmDialog: () => null }));

import { ForecastOthersList } from "@/features/forecast/others/components";

describe("Others report actions", () => {
    beforeEach(() => vi.clearAllMocks());

    test("CSV preserves Others filters and sends table data columns including safety and demand", () => {
        render(<ForecastOthersList />);
        // CSV and print carry the Sales History months that the screen shows (display filter, default 3).
        expect(state.csvParams).toEqual({ ...state.query, sales_history_view: 3, export_columns: "fg_code,fg_name,sales-history,forecast-values,safety_percentage,total_forecast,safety_stock,safety_stock_outlet,safety_stock_warehouse,total_demand,current_stock,need_produce" });
    });

    test("PDF and CSV share visible order, exclude action columns, and retain cross-year horizon", () => {
        render(<ForecastOthersList />);
        fireEvent.click(screen.getByRole("button", { name: "Change visible columns" }));
        expect(state.csvParams).toEqual({ ...state.query, sales_history_view: 3, export_columns: "total_demand,safety_stock,safety_stock_outlet,safety_stock_warehouse,fg_code" });
        fireEvent.click(screen.getByRole("button", { name: /Print PDF/ }));
        expect(state.print).toHaveBeenCalledWith(expect.objectContaining({ scope: "ALL", columnIds: ["total_demand", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse", "fg_code"], query: { ...state.query, sales_history_view: 3 }, selectedIds: [] }));
    });
});
