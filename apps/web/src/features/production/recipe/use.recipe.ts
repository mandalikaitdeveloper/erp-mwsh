import { useCallback, useRef } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import {
    type QueryProductionRecipeComponentDTO,
    type QueryProductionRecipeDTO,
    type QueryProductionRecipeLookupDTO,
    type RequestSaveProductionRecipeDTO,
    type ResponseProductionRecipeDeleteDTO,
    type ResponseProductionRecipeDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { PRODUCTION_RECIPE_KEY, productionRecipeQueries } from "./recipe.queries";
import * as recipeService from "./recipe.service";
import {
    RecipePageSearchSchema,
    patchRecipeTableSearch,
    recipeFilterValues,
    recipeTableQuery,
    type RecipeFilterValues,
    type RecipeTablePatch,
    type RecipeTableScope,
} from "./recipe-search";

// BR13: 20 batches of 50 rows, 1,000 rows at most. The infinite query has no `maxPages`: it would drop the first batch.
export const RECIPE_MAX_PAGES = 20;

const RECIPE_ROUTE_PATH = "/production/recipe/";

type ListParams = Omit<QueryProductionRecipeDTO, "page" | "take">;

export function useRecipeList(params: ListParams) {
    const query = useInfiniteQuery(productionRecipeQueries.infiniteList(params));
    const pages = query.data?.pages ?? [];
    const items = pages.flatMap((page) => page.items);
    const atCap = pages.length >= RECIPE_MAX_PAGES;
    const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
    // A second press before React renders isFetchingNextPage would cancel and restart the fetch (L255).
    const nextPageInFlight = useRef(false);

    // Stops at the cap: the screen then asks the user to narrow the filter (BR13).
    const loadMore = useCallback(() => {
        if (atCap || !hasNextPage || isFetchingNextPage || nextPageInFlight.current) return;
        nextPageInFlight.current = true;
        void fetchNextPage().finally(() => {
            nextPageInFlight.current = false;
        });
    }, [atCap, hasNextPage, isFetchingNextPage, fetchNextPage]);

    return {
        items,
        total: pages.at(-1)?.total ?? 0,
        loaded: items.length,
        hasNextPage,
        isFetchingNextPage,
        atCap,
        loadMore,
        isLoading: query.isLoading,
        isError: query.isError,
        refetch: query.refetch,
    };
}

// skipToken inside the factory: no request while the sheet has no item.
export function useRecipeDetail(itemId: string | null) {
    return useQuery(productionRecipeQueries.detail(itemId));
}

export function useRecipeComponentDetail(itemId: string | null, params: QueryProductionRecipeComponentDTO) {
    return useQuery(productionRecipeQueries.componentDetail(itemId, params));
}

export function useRecipeComponentLookup(params: QueryProductionRecipeLookupDTO) {
    return useQuery(productionRecipeQueries.lookupComponents(params));
}

export function useFormRecipe() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const save = useMutation<ResponseProductionRecipeDTO, ApiClientError, { itemId: string; body: RequestSaveProductionRecipeDTO }>({
        mutationFn: ({ itemId, body }) => recipeService.save(itemId, body),
        onSuccess: () => {
            setNotif({ title: "Simpan Resep", message: "Resep berhasil disimpan" });
            void qc.invalidateQueries({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
        },
    });

    return { save };
}

export function useActionRecipe() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const destroy = useMutation<ResponseProductionRecipeDeleteDTO, ApiClientError, string>({
        mutationFn: (itemId) => recipeService.destroy(itemId),
        onSuccess: () => {
            setNotif({ title: "Hapus Resep", message: "Resep berhasil dihapus" });
            void qc.invalidateQueries({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
        },
    });

    return { destroy };
}

// URL state of the list (FD04). `search` follows the URL with a debounce; the page never enters the URL (BR13).
export function useRecipeTableState(scope: RecipeTableScope) {
    const navigate = useNavigate({ from: RECIPE_ROUTE_PATH });
    const search = RecipePageSearchSchema.parse(useSearch({ strict: false }));
    const query = recipeTableQuery(search, scope);

    const patch = useCallback((next: RecipeTablePatch) => {
        void navigate({ search: (prev) => patchRecipeTableSearch(RecipePageSearchSchema.parse(prev), scope, next) });
    }, [navigate, scope]);

    const searchInput = useDebouncedUrlInput(query.search ?? "", (value) => patch({ search: value || undefined }));

    const onSort = useCallback((key: NonNullable<QueryProductionRecipeDTO["sortBy"]>) => {
        patch({ sortBy: key, sortOrder: query.sortBy === key && query.sortOrder === "asc" ? "desc" : "asc" });
    }, [patch, query.sortBy, query.sortOrder]);

    const applyFilters = useCallback((next: RecipeFilterValues) => patch(next), [patch]);
    const resetFilters = useCallback(() => patch({ category_id: undefined, size: undefined, status: undefined }), [patch]);

    const setTab = useCallback((tab: "recipes" | "missing") => {
        void navigate({ search: (prev) => ({ ...RecipePageSearchSchema.parse(prev), tab }) });
    }, [navigate]);

    return {
        query,
        filters: recipeFilterValues(search, scope),
        search: searchInput,
        onSort,
        applyFilters,
        resetFilters,
        setTab,
    };
}
