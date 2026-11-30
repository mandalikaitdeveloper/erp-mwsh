/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/production/recipe/recipe.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    save: vi.fn(),
    destroy: vi.fn(),
    lookupComponents: vi.fn(),
    componentDetail: vi.fn(),
    exportCsv: vi.fn(),
    report: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useSearch: vi.fn(),
    useNavigate: vi.fn(),
}));

import { useNavigate, useSearch } from "@tanstack/react-router";
import * as recipeService from "@/features/production/recipe/recipe.service";
import { useActionRecipe, useFormRecipe, useRecipeDetail, useRecipeList, useRecipeTableState } from "@/features/production/recipe/use.recipe";
import { buildRecipeReportRequest } from "@/features/production/recipe/use.recipe-report";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { PRODUCTION_RECIPE_REPORT_COLUMN_KEYS, ResponseProductionRecipeListSchema, ResponseProductionRecipeSchema } from "@erp/shared/production/recipe/recipe.schema";

const FG_ID = "11111111-1111-4111-8111-111111111111";
const RM_ID = "22222222-2222-4222-8222-222222222222";
const PRODUCTION_RECIPE_KEY = "production.recipe";

const recipeItem = {
    item_id: FG_ID,
    sku: "GOR-30",
    name: "Gorgeous 30",
    unit: "PCS",
    status: "ACTIVE",
    description: null,
    line_count: 1,
    lines: [{
        component_item_id: RM_ID, component_sku: "KTB-GOR", component_name: "Ketubuh", component_unit: "GR",
        component_type: "RM", quantity: 1.5, use_size_calc: false, valid: true, invalid_reason: null,
    }],
    updated_by: null,
    updated_at: "2026-11-30T08:00:00.000Z",
    version: 3,
    calculation: {
        period: { start_month: 11, start_year: 2026, horizon: 4 },
        eligible: true,
        history: [7, 8, 9, 10].map((month) => ({ month, year: 2026, amount: { available: true, value: 0 } })),
        forecast: { available: false, value: null },
        safety_stock: { available: false, value: null },
    },
};

// One page of the infinite list; `rows` items per page keep the loaded count easy to read.
const listPage = (page: number, total: number, rows = 1) => ResponseProductionRecipeListSchema.parse({
    items: Array.from({ length: rows }, () => recipeItem), total, page, take: 50, query: {},
});

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

afterEach(() => vi.clearAllMocks());

describe("production recipe READ list (BR13)", () => {
    it("loads the first batch of 50 and the next batch by page, never by URL", async () => {
        vi.mocked(recipeService.list)
            .mockResolvedValueOnce(listPage(1, 120))
            .mockResolvedValueOnce(listPage(2, 120));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeList({ recipe_state: "with_recipe" }), { wrapper });
        await waitFor(() => expect(result.current.loaded).toBe(1));
        expect(result.current.hasNextPage).toBe(true);

        act(() => { result.current.loadMore(); });
        await waitFor(() => expect(result.current.loaded).toBe(2));

        expect(vi.mocked(recipeService.list).mock.calls).toEqual([
            [{ recipe_state: "with_recipe", page: 1, take: 50 }],
            [{ recipe_state: "with_recipe", page: 2, take: 50 }],
        ]);
    });

    it("sends one request for two presses before the next batch renders (L255)", async () => {
        vi.mocked(recipeService.list)
            .mockResolvedValueOnce(listPage(1, 120))
            .mockResolvedValueOnce(listPage(2, 120));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeList({ recipe_state: "with_recipe" }), { wrapper });
        await waitFor(() => expect(result.current.loaded).toBe(1));

        // Both presses run before React renders isFetchingNextPage, so only a ref latch stops the second one.
        act(() => {
            result.current.loadMore();
            result.current.loadMore();
        });
        await waitFor(() => expect(result.current.loaded).toBe(2));

        expect(vi.mocked(recipeService.list).mock.calls).toEqual([
            [{ recipe_state: "with_recipe", page: 1, take: 50 }],
            [{ recipe_state: "with_recipe", page: 2, take: 50 }],
        ]);
    });

    it("stops at 20 loaded pages and asks the user to narrow the filter (BR13)", async () => {
        vi.mocked(recipeService.list).mockImplementation(async (params) => listPage(Number(params?.page ?? 1), 2000));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeList({ recipe_state: "with_recipe" }), { wrapper });
        await waitFor(() => expect(result.current.loaded).toBe(1));
        for (let loaded = 2; loaded <= 20; loaded += 1) {
            act(() => { result.current.loadMore(); });
            await waitFor(() => expect(result.current.loaded).toBe(loaded));
        }

        expect(result.current.atCap).toBe(true);
        act(() => { result.current.loadMore(); });
        expect(vi.mocked(recipeService.list)).toHaveBeenCalledTimes(20);
    });
});

describe("production recipe READ detail", () => {
    it("stays idle without an item id", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeDetail(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(recipeService.detail).not.toHaveBeenCalled();
    });

    it("reads the recipe of the item id once", async () => {
        vi.mocked(recipeService.detail).mockResolvedValueOnce(ResponseProductionRecipeSchema.parse(recipeItem));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeDetail(FG_ID), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(vi.mocked(recipeService.detail).mock.calls).toEqual([[FG_ID]]);
    });
});

describe("production recipe WRITE save (BR33)", () => {
    it("sends the item id and the body with the version, then invalidates the root key with type all", async () => {
        vi.mocked(recipeService.save).mockResolvedValueOnce(ResponseProductionRecipeSchema.parse(recipeItem));
        const { wrapper, qc, store } = makeWrapper();
        const body = { version: 3, description: null, items: [{ component_item_id: RM_ID, quantity: 1.5, use_size_calc: false }] };

        const { result } = renderHook(() => useFormRecipe(), { wrapper });
        act(() => { result.current.save.mutate({ itemId: FG_ID, sku: "GOR-30", body }); });
        await waitFor(() => expect(result.current.save.isSuccess).toBe(true));

        expect(vi.mocked(recipeService.save).mock.calls).toEqual([[FG_ID, body]]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
        expect(store.get(notificationAtom).title).toBe("Simpan Resep");
    });
});

describe("production recipe ACTION delete", () => {
    it("deletes by item id, then invalidates the root key with type all", async () => {
        vi.mocked(recipeService.destroy).mockResolvedValueOnce({ message: "Resep dihapus" });
        const { wrapper, qc, store } = makeWrapper();

        const { result } = renderHook(() => useActionRecipe(), { wrapper });
        act(() => { result.current.destroy.mutate({ itemId: FG_ID, sku: "GOR-30" }); });
        await waitFor(() => expect(result.current.destroy.isSuccess).toBe(true));

        expect(vi.mocked(recipeService.destroy).mock.calls).toEqual([[FG_ID]]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
        expect(store.get(notificationAtom).title).toBe("Hapus Resep");
    });

    it("shows no failure toast when the answer of the delete is lost, so the dialog shows the uncertain notice (FS12)", async () => {
        vi.mocked(recipeService.destroy).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
        const { wrapper, store } = makeWrapper();

        const { result } = renderHook(() => useActionRecipe(), { wrapper });
        act(() => { result.current.destroy.mutate({ itemId: FG_ID, sku: "GOR-30" }); });
        await waitFor(() => expect(result.current.destroy.isError).toBe(true));

        expect(store.get(errorAtom).message).toBe("");
    });
});

describe("production recipe URL table state (FD04, BR13)", () => {
    it("writes the sort into the URL without a page key", () => {
        const navigate = vi.fn();
        // reason: TanStack search types are bound to the route tree, which the test does not load.
        vi.mocked(useSearch).mockReturnValue({} as never);
        // reason: same as above; the test reads only the search reducer that the hook passes.
        vi.mocked(useNavigate).mockReturnValue(navigate as never);
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeTableState("recipes"), { wrapper });
        act(() => { result.current.onSort("sku"); });

        expect(navigate).toHaveBeenCalledTimes(1);
        const next: unknown = navigate.mock.calls[0]?.[0].search({ tab: "recipes", recipes_page: 3 });
        expect(next).not.toHaveProperty("recipes_page");
        expect(next).toMatchObject({ recipes_sortBy: "sku", recipes_sortOrder: "asc" });
    });

    it("switches the tab in the URL and keeps the search of both tabs", () => {
        const navigate = vi.fn();
        // reason: same as above; the test sets the search it needs for each case.
        vi.mocked(useSearch).mockReturnValue({} as never);
        // reason: same as above; the test reads only the search reducer that the hook passes.
        vi.mocked(useNavigate).mockReturnValue(navigate as never);
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRecipeTableState("recipes"), { wrapper });
        act(() => { result.current.setTab("missing"); });

        const next: unknown = navigate.mock.calls[0]?.[0].search({ tab: "recipes", recipes_search: "GOR", missing_search: "KTB" });
        expect(next).toMatchObject({ tab: "missing", recipes_search: "GOR", missing_search: "KTB" });
    });
});

describe("production recipe report request (BR15, AC21, AC22)", () => {
    const query = { recipe_state: "with_recipe" as const, search: "GOR", start_month: 11, start_year: 2026, horizon: 4, page: 2, take: 50 };

    it("sends the eight default columns and drops the paging and period keys", () => {
        const body = buildRecipeReportRequest(query, "ALL", []);

        expect(body).toEqual({
            scope: "ALL",
            query: { recipe_state: "with_recipe", search: "GOR" },
            columns: [...PRODUCTION_RECIPE_REPORT_COLUMN_KEYS],
        });
        expect(body).not.toHaveProperty("selected_ids");
    });

    it("sends the selected ids once each for a selected scope", () => {
        const body = buildRecipeReportRequest(query, "SELECTED", [FG_ID, FG_ID]);

        expect(body).toMatchObject({ scope: "SELECTED", selected_ids: [FG_ID] });
    });
});
