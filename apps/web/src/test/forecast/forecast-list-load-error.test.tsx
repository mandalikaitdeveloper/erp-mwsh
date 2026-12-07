/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// BR3: a failed list request shows the shared in-table error with "Coba Lagi" that calls the
// `refetch` of the screen's own query hook. The page title and the search field stay (DS-M04).
// Each screen renders with its feature hook module mocked (FQ03). The screens are real components.

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const state = vi.hoisted(() => ({
    refetch: vi.fn(),
    pageTitle: vi.fn(),
    search: {} as Record<string, string | number>,
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: state.pageTitle }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
        useNavigate: () => vi.fn(),
        useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
        useSearch: () => state.search,
    };
});
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: null }) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => false, hasAny: () => false, hasAll: () => false }),
}));
vi.mock("@/components/auth/can", () => ({ Can: () => null }));
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({ data: { fg_forecast_active: true, forecast_method: "MODEL", fg_horizon_months: 4 } }),
    useActionForecastHorizon: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/features/forecast/use.forecast-report", () => ({ useActionForecastReport: () => ({ printPdf: vi.fn(), exportCsv: vi.fn(), isPending: false }) }));
vi.mock("@/features/forecast/components/csv-export-button", () => ({ ForecastCsvExportButton: () => null }));
vi.mock("@/features/forecast/components/forecast-filter-dialog", () => ({ ForecastFilterDialog: () => null }));
vi.mock("@/features/forecast/components/run-dialog", () => ({ RunForecastDialog: () => null }));
vi.mock("@/features/forecast/components/finalize-dialog", () => ({ FinalizeForecastDialog: () => null }));
vi.mock("@/features/forecast/use.forecast-growth", () => ({ useForecastGrowth: () => ({ isError: false, isLoading: false, data: undefined }) }));

// Forecast FG
vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastQuery: () => ({ data: [], meta: undefined, forecasts: undefined, isLoading: false, isError: true, isFetching: false, refetch: state.refetch }),
    useForecastTableState: () => ({
        search: "", setSearch: vi.fn(), sortBy: "code", sortOrder: "asc", onSort: vi.fn(), status: undefined, setStatus: vi.fn(),
        queryParams: { page: 1, take: 25, sortBy: "code", sortOrder: "asc", horizon: 12, start_month: 1, start_year: 2026 },
        setPage: vi.fn(), setPageSize: vi.fn(), setStartPeriod: vi.fn(), applyRunView: vi.fn(), clearHorizon: vi.fn(),
        start_month: 1, start_year: 2026, horizon: 12,
    }),
    useActionUnfinalizeForecast: () => ({ mutate: vi.fn(), isPending: false }),
    useFormForecastManualUpdate: () => ({ mutate: vi.fn(), isPending: false }),
    useFormForecastSafetyRatio: () => ({ mutate: vi.fn(), isPending: false }),
    useActionResetForecast: () => ({ mutate: vi.fn(), isPending: false }),
    useActionBulkResetForecast: () => ({ mutate: vi.fn(), isPending: false }),
}));

// Forecast Others
vi.mock("@/features/forecast/others/use.others", () => ({
    useForecastOthersQuery: () => ({ data: [], meta: undefined, forecasts: undefined, isLoading: false, isError: true, isFetching: false, refetch: state.refetch }),
    useActionUnfinalizeForecastOthers: () => ({ mutate: vi.fn(), isPending: false }),
    useForecastOthersTableState: () => ({
        queryParams: { is_others: true, page: 1, take: 25, start_month: 1, start_year: 2026, horizon: 2 },
        start_month: 1, start_year: 2026, horizon: 2, search: "", setSearch: vi.fn(),
    }),
}));
vi.mock("@/features/forecast/others/components/base-forecast-dialog", () => ({ BaseForecastDialog: () => null }));
vi.mock("@/features/forecast/others/components/finalize-others-dialog", () => ({ FinalizeOthersDialog: () => null }));
vi.mock("@/features/forecast/others/components/bulk-reset-confirm-dialog", () => ({ BulkResetOthersConfirmDialog: () => null }));

// Forecast RM: only the list query is replaced; the table state stays real.
vi.mock("@/features/forecast/rm/use.rm", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/rm/use.rm")>()),
    useForecastRmQuery: () => ({ data: [], meta: undefined, forecasts: undefined, isLoading: false, isError: true, isFetching: false, refetch: state.refetch }),
}));
vi.mock("@/features/forecast/rm/use.planning", () => ({
    useActionRmPlanningHorizon: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useFormRmPlanningOverride: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningReset: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningVisibility: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/features/forecast/rm/use.planning-report", () => ({ useActionRmPlanningReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }) }));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/rm/sign-off/use.sign-off")>()),
    useRmSignOff: () => ({ data: undefined, isLoading: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/master/rm-category/rm-category.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 500 }),
}));

// Recipe: only the list query is replaced; the table state and the report hook stay real.
vi.mock("@/features/forecast/recipe/use.recipe", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recipe/use.recipe")>()),
    useRecipeQuery: () => ({ data: [], meta: undefined, recipes: undefined, isLoading: false, isError: true, isFetching: false, refetch: state.refetch }),
}));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({
    useFGCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
    useSizeSelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/forecast/recipe/recipe.service", () => ({ list: vi.fn(), detail: vi.fn(), exportReportCsv: vi.fn(), report: vi.fn(), upsert: vi.fn(), destroy: vi.fn() }));

import { ForecastList } from "@/features/forecast/components";
import { ForecastOthersList } from "@/features/forecast/others/components";
import { ForecastRmList } from "@/features/forecast/rm/components";
import { RecipeList } from "@/features/forecast/recipe/components";

function renderScreen(screen_: ReactNode) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{screen_}</QueryClientProvider>);
}

describe("Forecast list tables: load error with retry (BR3)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        state.search = { start_month: 1, start_year: 2026 };
    });
    afterEach(cleanup);

    test.each([
        ["Forecast FG", "forecast FG", "Cari Forecast", () => <ForecastList />],
        ["Forecast Others", "forecast others", "Cari Forecast Others", () => <ForecastOthersList />],
        ["Forecast RM", "forecast RM", "Cari Forecast RM", () => <ForecastRmList />],
    ])("%s shows the shared error and retries through refetch", (title, object, searchLabel, element) => {
        renderScreen(element());

        expect(screen.getByText(`Gagal memuat data ${object}. Silakan coba lagi.`)).toBeTruthy();
        expect(state.pageTitle).toHaveBeenCalledWith(title);
        expect(screen.getByLabelText(searchLabel)).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(state.refetch).toHaveBeenCalledTimes(1);
    });

    test("Recipe table shows the shared error and retries through refetch", () => {
        renderScreen(<RecipeList />);

        expect(screen.getByText("Gagal memuat data resep. Silakan coba lagi.")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Resep (BOM)" })).toBeTruthy();
        expect(screen.getByLabelText("Cari Resep")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(state.refetch).toHaveBeenCalledTimes(1);
    });
});
