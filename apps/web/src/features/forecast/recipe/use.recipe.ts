import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useAuthQuery } from "@/features/auth/use.auth";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { forecastRmKeys } from "../rm/rm.queries";
import { recipeQueries } from "./recipe.queries";
import * as recipeService from "./recipe.service";
import {
    type RequestFGRecipeDTO,
    type ResponseFGRecipeDTO,
    type QueryFGRecipeDTO,
    type QueryFGRecipeExportDTO,
    type ResponseFGRecipeReportDTO,
    QueryFGRecipeExportSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";
import { singleRecipeReport, writeRecipePrint } from "./recipe-print";

import { RecipePageSearchSchema, patchRecipeTableSearch, recipeTableQuery, type RecipeFilterValues, type RecipeTableScope } from "./recipe-search";

const ROUTE_ID = "/(application)/forecast/recipe/";
const ROUTE_PATH = "/forecast/recipe";

export function useRecipe(params?: QueryFGRecipeDTO, fgSlug?: string) {
    const isListActive = !!(params && !fgSlug);
    const isDetailActive = !!(fgSlug && !params);
    const list = useQuery({
        ...recipeQueries.list(params ?? {}),
        queryFn: params && !fgSlug ? recipeQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: recipeQueries.detail(fgSlug ?? "").queryKey,
        queryFn: fgSlug && !params ? recipeQueries.detail(fgSlug).queryFn : skipToken,
    });
    return {
        recipes: list.data,
        recipe: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useRecipeDetail(fgSlug: string | null) {
    const options = recipeQueries.detail(fgSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: fgSlug === null ? skipToken : options.queryFn,
        refetchOnMount: "always",
    });
}

export function useFormRecipe() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const upsert = useMutation<ResponseFGRecipeDTO, ApiClientError, { fgSlug: string; body: RequestFGRecipeDTO }>({
        mutationKey: ["recipe", "upsert"],
        mutationFn: ({ fgSlug, body }) => recipeService.upsert(fgSlug, body),
        onSuccess: () => {
            setNotif({ title: "Simpan Resep", message: "Resep berhasil disimpan" });
            void invalidateRecipeBom(qc);
            void qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
        },
    });

    return { upsert };
}

export function useActionRecipe() {
    const setError = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const destroy = useMutation<{ message: string }, ApiClientError, string>({
        mutationKey: ["recipe", "destroy"],
        mutationFn: (fgSlug) => recipeService.destroy(fgSlug),
        onError: (err) => setError({ message: err.message || "Gagal menghapus resep" }),
        onSuccess: () => {
            setNotif({ title: "Hapus Resep", message: "Resep berhasil dihapus" });
            void invalidateRecipeBom(qc);
            void qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
        },
    });

    return { destroy };
}

export function useRecipeTableState(scope: RecipeTableScope = "recipes") {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const pageSearch = RecipePageSearchSchema.parse(useSearch({ from: ROUTE_ID }));
    const search = recipeTableQuery(pageSearch, scope);
    const patch = useCallback(
        (next: Partial<QueryFGRecipeDTO>) =>
            navigate({ search: (prev) => patchRecipeTableSearch(RecipePageSearchSchema.parse(prev), scope, next) }),
        [navigate, scope],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const searchChangedByUser = useRef(false);
    const debouncedSearch = useDebounce(searchInput, 500);
    const urlSearch = search.search ?? "";
    const urlPage = search.page ?? 1;
    useEffect(() => {
        setSearchInput(urlSearch);
        searchChangedByUser.current = false;
    }, [urlSearch, urlPage, search.take, search.sortBy, search.sortOrder]);
    useEffect(() => {
        if (!searchChangedByUser.current) return;
        searchChangedByUser.current = false;
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const onSearchChange = useCallback((value: string) => {
        searchChangedByUser.current = true;
        setSearchInput(value);
    }, []);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: NonNullable<QueryFGRecipeDTO["sortBy"]>) => {
        patch({ sortBy: key, sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const filters = useMemo<RecipeFilterValues>(() => ({ category_slug: search.category_slug, size: search.size, fg_status: search.fg_status }), [search.category_slug, search.size, search.fg_status]);
    const applyFilters = useCallback(
        (next: RecipeFilterValues) => patch({ category_slug: next.category_slug, size: next.size, fg_status: next.fg_status, page: 1 }),
        [patch],
    );
    const resetFilters = useCallback(() => patch({ category_slug: undefined, size: undefined, fg_status: undefined, page: 1 }), [patch]);

    const queryParams = useMemo<QueryFGRecipeDTO>(() => ({
        start_month: search.start_month, start_year: search.start_year, horizon: search.horizon,
        recipe_state: scope === "recipes" ? "with_recipe" : "without_recipe",
        take: search.take ?? 25,
        page: search.page ?? 1,
        search: search.search ?? undefined,
        category_slug: search.category_slug, size: search.size, fg_status: search.fg_status,
        sortBy, sortOrder,
    }), [search, sortBy, sortOrder, scope]);

    const correction = useRef<string | null>(null);
    const correctPage = useCallback((total: number) => {
        const page = queryParams.page ?? 1;
        const maxPage = Math.max(1, Math.ceil(total / (queryParams.take ?? 25)));
        if (page <= maxPage) { correction.current = null; return; }
        const key = `${page}:${maxPage}:${queryParams.take}`;
        if (correction.current === key) return;
        correction.current = key;
        void patch({ page: maxPage });
    }, [queryParams.page, queryParams.take, patch]);

    return {
        pageSearch, search: searchInput, setSearch: onSearchChange, sortBy, sortOrder, onSort, queryParams, correctPage,
        filters, applyFilters, resetFilters,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

export function useRecipeQuery(params: QueryFGRecipeDTO) {
    const q = useRecipe(params);
    return { data: q.recipes?.items ?? [], meta: q.recipes, ...q };
}

export function useActionRecipeExport() {
    const setError = useSetAtom(errorAtom);
    const { user } = useAuthQuery();
    const busy = useRef(false);
    const [pending, setPending] = useState(false);
    const csv = useMutation<Blob, ApiClientError, QueryFGRecipeExportDTO>({ mutationKey: ["recipe", "export"], mutationFn: query => recipeService.exportCsv(query) });
    const report = useMutation<ResponseFGRecipeReportDTO[], ApiClientError, QueryFGRecipeExportDTO>({ mutationKey: ["recipe", "print"], mutationFn: query => recipeService.exportRows(query) });
    const detail = useMutation<ResponseFGRecipeDTO, ApiClientError, string>({ mutationKey: ["recipe", "print-single"], mutationFn: slug => recipeService.detail(slug) });
    const fail = useCallback((cause: unknown) => setError({ message: cause instanceof Error ? cause.message : "Gagal menyiapkan laporan." }), [setError]);
    const params = useCallback((query: QueryFGRecipeDTO) => QueryFGRecipeExportSchema.parse({ recipe_state: query.recipe_state, search: query.search, category_slug: query.category_slug, size: query.size, fg_status: query.fg_status, sortBy: query.sortBy, sortOrder: query.sortOrder }), []);
    const download = async (query: QueryFGRecipeDTO) => {
        if (busy.current) return;
        busy.current = true; setPending(true);
        try {
            const filter = params(query);
            const blob = await csv.mutateAsync(filter);
            const url = URL.createObjectURL(blob);
            try {
                const link = document.createElement("a"); link.href = url;
                link.download = filter.recipe_state === "with_recipe" ? "recipes.csv" : "fg-belum-ada-recipes.csv";
                link.click();
            } finally { URL.revokeObjectURL(url); }
        } catch (cause) { fail(cause); }
        finally { busy.current = false; setPending(false); }
    };
    const print = useCallback(async (query: QueryFGRecipeDTO | string) => {
        if (busy.current) return;
        busy.current = true; setPending(true);
        let win: Window | null = null;
        try {
            win = window.open("", "_blank");
            if (!win) throw new Error("Popup diblokir. Izinkan popup untuk mencetak laporan.");
            if (typeof query === "string") {
                const recipe = await detail.mutateAsync(query);
                writeRecipePrint(win, singleRecipeReport(recipe), "with_recipe", `Resep ${recipe.fg_code} — ${recipe.fg_name}`, user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined);
            } else {
                const filter = params(query); const rows = await report.mutateAsync(filter);
                writeRecipePrint(win, rows, filter.recipe_state, filter.recipe_state === "with_recipe" ? "Daftar Resep" : "FG Tanpa Resep", user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined);
            }
        } catch (cause) { win?.close(); fail(cause); }
        finally { busy.current = false; setPending(false); }
    }, [detail.mutateAsync, report.mutateAsync, params, fail, user]);
    const printList = useCallback((query: QueryFGRecipeDTO) => print(query), [print]);
    const printSingle = useCallback((slug: string) => print(slug), [print]);
    return { pending, download, printList, printSingle };
}
