/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { MakeQueryClient } from "@/lib/query";
import type { ReactNode } from "react";

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    upsert: vi.fn(),
    destroy: vi.fn(),
}));

const navigateMock = vi.fn();
let routeSearch: Record<string, unknown> = { page: 3, take: 25 };
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => navigateMock, useSearch: () => routeSearch };
});

import { useRecipe, useRecipeDetail, useRecipeTableState, useFormRecipe, useActionRecipe } from "@/features/forecast/recipe/use.recipe";
import { Provider, createStore } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

const listMock = vi.mocked(recipeService.list);
const detailMock = vi.mocked(recipeService.detail);

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useRecipe", () => {
    it("refreshes the active BOM list on focus under application cache defaults", async () => {
        const client = MakeQueryClient();
        const provider = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        const hook = renderHook(() => useRecipe({ page: 1 }), { wrapper: provider });
        try {
            await waitFor(() => expect(hook.result.current.recipes).toBeDefined());
            listMock.mockClear();
            act(() => { focusManager.setFocused(false); });
            act(() => { focusManager.setFocused(true); });
            await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));
        } finally {
            hook.unmount();
            focusManager.setFocused(undefined);
            client.clear();
        }
    });
    beforeEach(() => {
        vi.clearAllMocks();
        routeSearch = { page: 3, take: 25 };
        listMock.mockResolvedValue({ items: [{ fg_slug: "fg-a" }], total: 1, page: 1, take: 25, query: {} } as never);
        detailMock.mockResolvedValue({ fg_slug: "fg-a", item_count: 0 } as never);
    });

    it("preserves an initial URL page until the user changes search", () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useRecipeTableState());
        act(() => { vi.advanceTimersByTime(600); });
        expect(result.current.queryParams.page).toBe(3);
        expect(navigateMock).not.toHaveBeenCalled();
        vi.useRealTimers();
    });

    it("forwards URL BOM period into both tab queries", () => {
        routeSearch = { start_month: "12", start_year: "2026", horizon: "2", missing_page: 3 };
        const { result } = renderHook(() => ({ recipes: useRecipeTableState("recipes"), missing: useRecipeTableState("missing") }));
        for (const state of [result.current.recipes, result.current.missing]) expect(state.queryParams).toMatchObject({ start_month: 12, start_year: 2026, horizon: 2 });
        expect(result.current.missing.queryParams).toMatchObject({ recipe_state: "without_recipe", page: 3 });
    });

    it("applies and resets product filters per tab and returns to page 1", () => {
        routeSearch = { recipes_page: 3, recipes_category_slug: "edp", missing_size: "50" };
        const { result } = renderHook(() => useRecipeTableState("recipes"));
        expect(result.current.filters).toEqual({ category_slug: "edp", size: undefined });
        expect(result.current.queryParams).toMatchObject({ category_slug: "edp" });
        act(() => { result.current.applyFilters({ category_slug: "edt", size: 100 }); });
        const applyCall = navigateMock.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        expect(applyCall.search(routeSearch)).toMatchObject({ recipes_category_slug: "edt", recipes_size: 100, recipes_page: 1, missing_size: 50 });
        act(() => { result.current.resetFilters(); });
        const resetCall = navigateMock.mock.calls[1]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        const reset = resetCall.search(routeSearch);
        expect(reset).toMatchObject({ recipes_page: 1, missing_size: 50 });
        expect(reset.recipes_category_slug).toBeUndefined();
        expect(reset.recipes_size).toBeUndefined();
    });

    it("applies and resets the FG status filter per tab and returns to page 1", () => {
        routeSearch = { recipes_page: 3, recipes_fg_status: "DISCONTINUE", missing_fg_status: "ACTIVE" };
        const { result } = renderHook(() => useRecipeTableState("recipes"));
        expect(result.current.filters).toEqual({ category_slug: undefined, size: undefined, fg_status: "DISCONTINUE" });
        expect(result.current.queryParams).toMatchObject({ fg_status: "DISCONTINUE" });
        act(() => { result.current.applyFilters({ fg_status: "FAVOURITE" }); });
        const applyCall = navigateMock.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        expect(applyCall.search(routeSearch)).toMatchObject({ recipes_fg_status: "FAVOURITE", recipes_page: 1, missing_fg_status: "ACTIVE" });
        act(() => { result.current.resetFilters(); });
        const resetCall = navigateMock.mock.calls[1]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        const reset = resetCall.search(routeSearch);
        expect(reset).toMatchObject({ recipes_page: 1, missing_fg_status: "ACTIVE" });
        expect(reset.recipes_fg_status).toBeUndefined();
    });

    it("resets to page 1 after a debounced user search change", () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useRecipeTableState());
        act(() => { result.current.setSearch("abc"); });
        act(() => { vi.advanceTimersByTime(600); });
        const navigateCall = navigateMock.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        expect(navigateCall).toBeDefined();
        expect(navigateCall.search({ page: 3, take: 25 })).toMatchObject({ recipes_page: 1, recipes_search: "abc" });
        vi.useRealTimers();
    });

    it("cancels a pending search reset when browser navigation changes the URL page", () => {
        vi.useFakeTimers();
        const { result, rerender } = renderHook(() => useRecipeTableState());
        act(() => { result.current.setSearch("abc"); });
        routeSearch = { page: 2, take: 25 };
        rerender();
        act(() => { vi.advanceTimersByTime(600); });
        expect(navigateMock).not.toHaveBeenCalled();
        vi.useRealTimers();
    });

    it("changes missing pagination without changing recipe pagination", () => {
        routeSearch = { recipes_page: 4, missing_page: 2 };
        const { result } = renderHook(() => useRecipeTableState("missing"));
        act(() => { result.current.setPage(3); });
        const call = navigateMock.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        expect(call.search(routeSearch)).toMatchObject({ recipes_page: 4, missing_page: 3 });
        expect(result.current.queryParams.recipe_state).toBe("without_recipe");
    });

    it("bounds repeated page correction for the same fresh total", () => {
        routeSearch = { recipes_page: 4, recipes_take: 25, missing_page: 2 };
        const { result } = renderHook(() => useRecipeTableState("recipes"));
        act(() => { result.current.correctPage(26); result.current.correctPage(26); });
        expect(navigateMock).toHaveBeenCalledTimes(1);
        const call = navigateMock.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> };
        expect(call.search(routeSearch)).toMatchObject({ recipes_page: 2, missing_page: 2 });
    });

    it("with params only: fetches list, skips detail", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("with fgSlug only: fetches detail, skips list", async () => {
        const { result } = renderHook(() => useRecipe(undefined, "fg-a"), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(listMock).not.toHaveBeenCalled();
    });

    it("regression: manual refetch() with only params set never calls detail queryFn", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        vi.clearAllMocks();
        await result.current.refetch();
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("exposes a dedicated detail hook for frontend-dev-flow READ split", async () => {
        const { result } = renderHook(() => useRecipeDetail("fg-a"), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.data?.fg_slug).toBe("fg-a");
        expect(detailMock).toHaveBeenCalledWith("fg-a");
        expect(listMock).not.toHaveBeenCalled();
    });
});


describe("recipe editor regressions", () => {
    const recipe = {
        fg_slug: "fg-a", fg_code: "A", fg_name: "FG A", fg_unit: null,
        description: null, items: [], item_count: 0, updated_by: null,
        updated_at: new Date("2026-09-30T00:00:00Z"),
    };
    function setup() {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 900_000 } } });
        const provider = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        return { client, provider };
    }

    it("fetches current detail even when the cached recipe is fresh", async () => {
        const { client, provider } = setup();
        client.setQueryData(["forecast.recipes", "fg-a"], recipe);
        detailMock.mockClear();
        detailMock.mockResolvedValue({ ...recipe, description: "Latest" });
        const { result } = renderHook(() => useRecipeDetail("fg-a"), { wrapper: provider });
        await waitFor(() => expect(result.current.data?.description).toBe("Latest"));
        expect(detailMock).toHaveBeenCalledWith("fg-a");
    });

    it.each(["save", "delete"] as const)("invalidates cached Forecast RM after %s", async (action) => {
        const { client, provider } = setup();
        const key = ["forecast-rm", "list", { page: 1 }];
        client.setQueryData(key, { items: [] });
        const listKey = ["forecast.recipes", { horizon: 1 }];
        const materialKey = ["forecast.recipe.bom", "material", "rm-a", { horizon: 4 }];
        client.setQueryData(listKey, {});
        client.setQueryData(materialKey, {});
        vi.mocked(recipeService.upsert).mockResolvedValue(recipe);
        vi.mocked(recipeService.destroy).mockResolvedValue({ message: "Deleted" });
        const { result } = renderHook(() => ({ form: useFormRecipe(), action: useActionRecipe() }), { wrapper: provider });
        await act(async () => {
            if (action === "save") await result.current.form.upsert.mutateAsync({ fgSlug: "fg-a", body: { items: [{ rm_slug: "rm-a", quantity: 1 }] } });
            else await result.current.action.destroy.mutateAsync("fg-a");
        });
        expect(client.getQueryState(key)?.isInvalidated).toBe(true);
        expect(client.getQueryState(listKey)?.isInvalidated).toBe(true);
        expect(client.getQueryState(materialKey)?.isInvalidated).toBe(true);
    });
});


it("reports a failed recipe deletion to the error store", async () => {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const provider = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    vi.mocked(recipeService.destroy).mockRejectedValue(new ApiClientError(403, "Tidak diizinkan"));
    const { result } = renderHook(() => useActionRecipe(), { wrapper: provider });
    await act(async () => { await result.current.destroy.mutateAsync("fg-a").catch(() => {}); });
    expect(store.get(errorAtom).message).toBe("Tidak diizinkan");
});
