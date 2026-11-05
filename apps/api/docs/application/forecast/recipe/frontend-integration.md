# Recipes frontend integration

Recipe CRUD contract commit: `f73ca66`; BOM contract commit: `711da8f9`; canonical imports: `@erp/shared/forecast/recipe/recipe.schema` and `@erp/shared/forecast/recipe/import/import.schema`, plus `@erp/shared/forecast/recipe/materials/materials.schema`. No frontend wire mirror.

| Method | Path (relative to base) | Permission | Success | Input |
| --- | --- | --- | --- | --- |
| GET | / | read | 200 | QueryFGRecipeSchema + optional `start_month`/`start_year`/`horizon`; items may include `calculation` |
| GET | /lookup/materials | write | 200 | QueryFGRecipeSchema |
| GET | /materials/:rm_slug | read | 200 | ParamRecipeMaterialSchema + QueryRecipeMaterialSchema; commercial fields require `inventory:rm:read` |
| GET | /:fg_slug | read | 200 | ParamFGRecipeSchema |
| PUT | /:fg_slug | write | 200 | RequestFGRecipeSchema |
| DELETE | /:fg_slug | write | 200 | ParamFGRecipeSchema |
| GET | /export/csv | read | 200 CSV attachment | QueryFGRecipeExportSchema |
| GET | /export/print | read | 200 JSON report rows | QueryFGRecipeExportSchema |
| POST | /import/preview | write | 201 | multipart file (CSV) |
| GET | /import/preview/:import_id | write | 200 | UUID |
| POST | /import/execute | write | 202 | RequestFGRecipeImportSchema |
| GET | /import/status/:import_id | write | 200 | UUID |

Recipes list and material routes require forecast:recipe:read. The list prefetches both scoped queries; the import child requires forecast:recipe:write. Scoped URL fields recipes_* and missing_* are FE-only, with legacy flat links mapped into recipes.

List/count/detail and CSV/print browsing omit `DISCONTINUE` and `NEW_LAUNCHING`
FGs. Opening their detail directly returns404; no recipe data is deleted.
Material calculations and RM/Recommendation allocations consume ACTIVE and FAVOURITE FG. NEW_LAUNCHING stays excluded until the Prodev module.

BOM calculations (implemented): `GET /` items carry an optional `calculation` (`ResponseFGRecipeBOMSchema`) with four history months, horizon Forecast, Safety Stock, and per-ingredient requirements matched by `line_index`. `GET /materials/:rm_slug` returns `ResponseRecipeMaterialSchema`; import `QueryRecipeMaterialSchema`/`ResponseRecipeMaterialSchema` from `@erp/shared/forecast/recipe/materials/materials.schema`. The material response is a discriminated union on `commercial_access`: when false, no `commercial` field is present. Cache keys must include anchor, horizon, scope, and slug.

```mermaid
flowchart LR
  Route --> Factory[Shared query factory]
  Factory --> Transport[apiFetch or apiFetchBlob]
  Transport --> API
  API --> Contract[Shared Zod parsing]
  Contract --> Hook
  Hook --> Invalidation[Recipes and Forecast RM invalidation]
```

Export filters include scope/search/category_slug/size/sort only; search matches FG code/name or recipe RM name/barcode. Popups open synchronously, receive canonical escaped HTML, and close on failure. Import mutation responses from previous wizard generations cannot advance a restarted wizard. Status polls every second until terminal and invalidates both recipe and Forecast RM projections once per mounted hook/import ID. Reload does not restore the current wizard import ID; queue plus Redis result/group-state idempotency applies when the same UUID is submitted via API. No import-specific Prisma table or migration is required.

## Actual transport and hooks

### recipe.service.ts

```ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryFGRecipeDTO,
    RequestFGRecipeDTO,
    ResponseFGRecipeDTO,
    ResponseFGRecipeMaterialOptionDTO,
    QueryFGRecipeExportDTO,
    ResponseFGRecipeReportDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";
import {
    QueryFGRecipeSchema,
    QueryFGRecipeExportSchema,
    ResponseFGRecipeReportSchema,
    ResponseFGRecipeSchema,
    ResponseFGRecipeListSchema,
    ResponseFGRecipeMaterialListSchema,
    ResponseFGRecipeDeleteSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";

type QueryParams = Record<string, string | number | boolean | null | undefined>;

const BASE = "/forecast/recipe";

const toParams = (query: QueryFGRecipeDTO): QueryParams => ({
    search: query.search,
    recipe_state: query.recipe_state,
    page: query.page != null ? Number(query.page) : undefined,
    take: query.take != null ? Number(query.take) : undefined,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    ...(query.start_month === undefined ? {} : { start_month: query.start_month }),
    ...(query.start_year === undefined ? {} : { start_year: query.start_year }),
    ...(query.horizon === undefined ? {} : { horizon: query.horizon }),
});

export const list = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> =>
    ResponseFGRecipeListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: toParams(params) }));

export const materials = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const query = QueryFGRecipeSchema.parse(params);
    const response: unknown = await apiFetch<unknown>(
        `${BASE}/lookup/materials`,
        { searchParams: toParams(query) },
    );
    return ResponseFGRecipeMaterialListSchema.parse(response);
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
    ResponseFGRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`));

export const upsert = async (fgSlug: string, body: RequestFGRecipeDTO): Promise<ResponseFGRecipeDTO> =>
    ResponseFGRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`, { method: "PUT", json: body }));

export const destroy = async (fgSlug: string): Promise<{ message: string }> =>
    ResponseFGRecipeDeleteSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`, { method: "DELETE" }));

export const exportCsv = (query: QueryFGRecipeExportDTO): Promise<Blob> => {
    const validated = QueryFGRecipeExportSchema.parse(query);
    return apiFetchBlob(`${BASE}/export/csv`, {
        searchParams: {
            recipe_state: validated.recipe_state,
            search: validated.search,
            sortBy: validated.sortBy,
            sortOrder: validated.sortOrder,
        },
        headers: { Accept: "text/csv" },
    });
};

export const exportRows = async (query: QueryFGRecipeExportDTO): Promise<ResponseFGRecipeReportDTO[]> => {
    const validated = QueryFGRecipeExportSchema.parse(query);
    const response: unknown = await apiFetch<unknown>(`${BASE}/export/print`, {
        searchParams: {
            recipe_state: validated.recipe_state,
            search: validated.search,
            sortBy: validated.sortBy,
            sortOrder: validated.sortOrder,
        },
    });
    return ResponseFGRecipeReportSchema.array().parse(response);
};
```

### recipe.queries.ts

```ts
import { queryOptions } from "@tanstack/react-query";
import * as recipeService from "./recipe.service";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const recipeQueries = {
    list: (params: QueryFGRecipeDTO) =>
        queryOptions({
            queryKey: ["forecast.recipes", params],
            queryFn: () => recipeService.list(params),
        }),
    detail: (fgSlug: string) =>
        queryOptions({
            queryKey: ["forecast.recipes", fgSlug],
            queryFn: () => recipeService.detail(fgSlug),
        }),
    materials: (params: QueryFGRecipeDTO) => {
        const queryKey: readonly [string, QueryFGRecipeDTO] = ["forecast.recipe.materials", params];
        return queryOptions({
            queryKey,
            queryFn: () => recipeService.materials(params),
        });
    },
};
```

### use.recipe.ts

```ts
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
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

import { RecipePageSearchSchema, patchRecipeTableSearch, recipeTableQuery, type RecipeTableScope } from "./recipe-search.schema";

const ROUTE_ID = "/(application)/forecast/recipe/";
const ROUTE_PATH = "/forecast/recipe";

export function useRecipe(params?: QueryFGRecipeDTO, fgSlug?: string) {
    const list = useQuery({
        queryKey: recipeQueries.list(params ?? {}).queryKey,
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
        refetch: async () => { await Promise.all([list.refetch(), detail.refetch()]); },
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
            void qc.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" });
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
            void qc.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" });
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

    const queryParams = useMemo<QueryFGRecipeDTO>(() => ({
        recipe_state: scope === "recipes" ? "with_recipe" : "without_recipe",
        take: search.take ?? 25,
        page: search.page ?? 1,
        search: search.search ?? undefined,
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
        search: searchInput, setSearch: onSearchChange, sortBy, sortOrder, onSort, queryParams, correctPage,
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
    const busy = useRef(false);
    const [pending, setPending] = useState(false);
    const csv = useMutation<Blob, ApiClientError, QueryFGRecipeExportDTO>({ mutationKey: ["recipe", "export"], mutationFn: query => recipeService.exportCsv(query) });
    const report = useMutation<ResponseFGRecipeReportDTO[], ApiClientError, QueryFGRecipeExportDTO>({ mutationKey: ["recipe", "print"], mutationFn: query => recipeService.exportRows(query) });
    const detail = useMutation<ResponseFGRecipeDTO, ApiClientError, string>({ mutationKey: ["recipe", "print-single"], mutationFn: slug => recipeService.detail(slug) });
    const fail = useCallback((cause: unknown) => setError({ message: cause instanceof Error ? cause.message : "Gagal menyiapkan laporan." }), [setError]);
    const params = useCallback((query: QueryFGRecipeDTO) => QueryFGRecipeExportSchema.parse({ recipe_state: query.recipe_state, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder }), []);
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
                writeRecipePrint(win, singleRecipeReport(recipe), "with_recipe", `Resep ${recipe.fg_code} — ${recipe.fg_name}`);
            } else {
                const filter = params(query); const rows = await report.mutateAsync(filter);
                writeRecipePrint(win, rows, filter.recipe_state, filter.recipe_state === "with_recipe" ? "Daftar Resep" : "FG Tanpa Resep");
            }
        } catch (cause) { win?.close(); fail(cause); }
        finally { busy.current = false; setPending(false); }
    }, [detail.mutateAsync, report.mutateAsync, params, fail]);
    const printList = useCallback((query: QueryFGRecipeDTO) => print(query), [print]);
    const printSingle = useCallback((slug: string) => print(slug), [print]);
    return { pending, download, printList, printSingle };
}
```

### recipe-search.schema.ts

```ts
import { z } from "zod";
import { QueryFGRecipeSchema, type QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

const fields = QueryFGRecipeSchema.shape;
const pageFields = z.object({
  recipes_search: fields.search, recipes_page: fields.page, recipes_take: fields.take,
  recipes_sortBy: fields.sortBy, recipes_sortOrder: fields.sortOrder,
  missing_search: fields.search, missing_page: fields.page, missing_take: fields.take,
  missing_sortBy: fields.sortBy, missing_sortOrder: fields.sortOrder,
});

export const RecipePageSearchSchema = z.preprocess((input) => {
  const parsed = z.record(z.string(), z.unknown()).safeParse(input);
  if (!parsed.success) return input;
  const value = parsed.data;
  return {
    ...value,
    recipes_search: value.recipes_search ?? value.search,
    recipes_page: value.recipes_page ?? value.page,
    recipes_take: value.recipes_take ?? value.take,
    recipes_sortBy: value.recipes_sortBy ?? value.sortBy,
    recipes_sortOrder: value.recipes_sortOrder ?? value.sortOrder,
  };
}, pageFields);

export type RecipePageSearch = z.output<typeof RecipePageSearchSchema>;
export type RecipeTableScope = "recipes" | "missing";

export const recipeTableQuery = (search: RecipePageSearch, scope: RecipeTableScope): QueryFGRecipeDTO =>
  QueryFGRecipeSchema.parse(scope === "recipes" ? {
    recipe_state: "with_recipe", search: search.recipes_search, page: search.recipes_page,
    take: search.recipes_take, sortBy: search.recipes_sortBy, sortOrder: search.recipes_sortOrder,
  } : {
    recipe_state: "without_recipe", search: search.missing_search, page: search.missing_page,
    take: search.missing_take, sortBy: search.missing_sortBy, sortOrder: search.missing_sortOrder,
  });

export const patchRecipeTableSearch = (
  current: RecipePageSearch, scope: RecipeTableScope, patch: Partial<QueryFGRecipeDTO>,
): RecipePageSearch => {
  const next = { ...current };
  if (scope === "recipes") {
    if (Object.hasOwn(patch, "search")) next.recipes_search = patch.search;
    if (Object.hasOwn(patch, "page")) next.recipes_page = patch.page;
    if (Object.hasOwn(patch, "take")) next.recipes_take = patch.take;
    if (Object.hasOwn(patch, "sortBy")) next.recipes_sortBy = patch.sortBy;
    if (Object.hasOwn(patch, "sortOrder")) next.recipes_sortOrder = patch.sortOrder;
  } else {
    if (Object.hasOwn(patch, "search")) next.missing_search = patch.search;
    if (Object.hasOwn(patch, "page")) next.missing_page = patch.page;
    if (Object.hasOwn(patch, "take")) next.missing_take = patch.take;
    if (Object.hasOwn(patch, "sortBy")) next.missing_sortBy = patch.sortBy;
    if (Object.hasOwn(patch, "sortOrder")) next.missing_sortOrder = patch.sortOrder;
  }
  return RecipePageSearchSchema.parse(next);
};
```

### import/import.service.ts

```ts
import { apiFetch } from "@/lib/api";
import {
  ResponseEnqueueFGRecipeImportSchema,
  ResponseFGRecipeImportPreviewSchema,
  ResponseFGRecipeImportStatusSchema,
  type RequestFGRecipeImportDTO,
  type ResponseEnqueueFGRecipeImportDTO,
  type ResponseFGRecipeImportPreviewDTO,
  type ResponseFGRecipeImportStatusDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";

const BASE = "/forecast/recipe/import";

export const preview = async (file: File): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const formData = new FormData();
  formData.append("file", file);
  const response: unknown = await apiFetch<unknown>(`${BASE}/preview`, { method: "POST", formData });
  return ResponseFGRecipeImportPreviewSchema.parse(response);
};

export const getPreview = async (importId: string): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/preview/${importId}`);
  return ResponseFGRecipeImportPreviewSchema.parse(response);
};

export const execute = async (body: RequestFGRecipeImportDTO): Promise<ResponseEnqueueFGRecipeImportDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/execute`, { method: "POST", json: body });
  return ResponseEnqueueFGRecipeImportSchema.parse(response);
};

export const getStatus = async (importId: string): Promise<ResponseFGRecipeImportStatusDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/status/${importId}`);
  return ResponseFGRecipeImportStatusSchema.parse(response);
};
```

### import/import.queries.ts

```ts
import { queryOptions, skipToken } from "@tanstack/react-query";
import * as service from "./import.service";
import { ApiClientError } from "@/lib/api";

export const recipeImportQueries = {
    preview: (id: string) => queryOptions({
        queryKey: ["forecast.recipe.import", "preview", id],
        queryFn: id ? () => service.getPreview(id) : skipToken,
        retry: false,
    }),
    status: (id: string) => queryOptions({
        queryKey: ["forecast.recipe.import", "status", id],
        queryFn: id ? () => service.getStatus(id) : skipToken,
        retry: false,
        refetchInterval: query => {
            if (!id || query.state.data?.state === "completed" || query.state.data?.state === "failed") return false;
            const error = query.state.error;
            if (error instanceof ApiClientError && [401, 403, 429].includes(error.status)) return false;
            return 1000;
        },
    }),
};
```

### import/use.import.ts

```ts
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import type { RecipeImportModeDTO, RequestFGRecipeImportDTO, ResponseFGRecipeImportPreviewDTO, ResponseEnqueueFGRecipeImportDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { forecastRmKeys } from "../../rm/rm.queries";
import { recipeImportQueries } from "./import.queries";
import * as service from "./import.service";

export function useActionRecipeImport() {
    const preview = useMutation<ResponseFGRecipeImportPreviewDTO, ApiClientError, File>({ mutationKey: ["forecast.recipe.import", "preview"], mutationFn: file => service.preview(file) });
    const execute = useMutation<ResponseEnqueueFGRecipeImportDTO, ApiClientError, RequestFGRecipeImportDTO>({ mutationKey: ["forecast.recipe.import", "execute"], mutationFn: body => service.execute(body) });
    return { preview, execute };
}

export function useRecipeImportPreview(id: string) {
    return useQuery(recipeImportQueries.preview(id));
}

export function useRecipeImportStatus(id: string) {
    const query = useQuery(recipeImportQueries.status(id));
    const client = useQueryClient();
    const invalidated = useRef(new Set<string>());
    const done = query.data?.state === "completed";
    const failed = query.data?.state === "failed";
    useEffect(() => {
        if (!id || (!done && !failed) || invalidated.current.has(id)) return;
        invalidated.current.add(id);
        void client.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" });
        void client.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
    }, [id, done, failed, client]);
    return { ...query, done, failed, progress: query.data?.progress ?? 0, result: query.data?.result };
}

export function useRecipeImportWizard() {
    const actions = useActionRecipeImport();
    const [step, setStep] = useState<"upload" | "preview" | "execute" | "result">("upload");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<ResponseFGRecipeImportPreviewDTO | null>(null);
    const [mode, setMode] = useState<RecipeImportModeDTO | null>(null);
    const [submittedId, setSubmittedId] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const generation = useRef(0);
    const busy = useRef(false);
    const status = useRecipeImportStatus(submittedId);
    useEffect(() => { if (submittedId && (status.done || status.failed)) setStep("result"); }, [submittedId, status.done, status.failed]);
    const restart = () => {
        generation.current++; busy.current = false; setPending(false);
        setFile(null); setPreview(null); setMode(null); setSubmittedId(""); setError(null); setStep("upload");
        actions.preview.reset(); actions.execute.reset();
    };
    const selectFile = (next: File | null) => { restart(); setFile(next); };
    const upload = async () => {
        if (!file || busy.current) return;
        if (!file.name.toLowerCase().endsWith(".csv") || file.size > 10 * 1024 * 1024 || file.size === 0) { setError("Pilih file CSV berisi data, maksimal 10 MiB."); return; }
        const token = generation.current; busy.current = true; setPending(true); setError(null);
        try {
            const next = await actions.preview.mutateAsync(file);
            if (token !== generation.current) return;
            setPreview(next); setStep("preview");
        } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : "Gagal memproses file."); }
        finally { if (token === generation.current) { busy.current = false; setPending(false); } }
    };
    const execute = async () => {
        if (!preview || !mode || preview.valid_fg === 0 || busy.current || submittedId) return;
        const token = generation.current; busy.current = true; setPending(true); setError(null);
        try {
            const response = await actions.execute.mutateAsync({ import_id: preview.import_id, mode });
            if (token !== generation.current) return;
            setSubmittedId(response.import_id); setStep("execute");
        } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : "Gagal menjalankan import."); }
        finally { if (token === generation.current) { busy.current = false; setPending(false); } }
    };
    return { step, file, preview, mode, setMode, importId: preview?.import_id ?? "", status, error, pending, restart, selectFile, upload, execute };
}
```

## Integration evidence

Real serialized preview/enqueue/status and report responses parse shared schemas in `import.routes.test.ts` (4 tests, 24 assertions pass on 2026-10-01). [UIT matrix](../../../../../../docs/testing/forecast-recipe-fe-uit.md) records browser prerequisites/results. [Scope rules and errors](README.md) own backend edge cases.

## Material detail transport

The material route validates the same explicit anchor/horizon as the list and parses
serialized data with the canonical shared response schema. Browser acceptance remains
skipped by user choice; HTTP/schema integration is covered by BE route tests.

```ts
import { apiFetch } from "@/lib/api";
import { ResponseRecipeMaterialSchema, type QueryRecipeMaterialDTO, type ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";

export const detail = async (rmSlug: string, params: QueryRecipeMaterialDTO): Promise<ResponseRecipeMaterialDTO> =>
  ResponseRecipeMaterialSchema.parse(await apiFetch<unknown>(
    `/forecast/recipe/materials/${encodeURIComponent(rmSlug)}`, { searchParams: params },
  ));
```

### BOM review corrections (2026-10-06)

Authorized material responses include nullable `commercial.currency` from the canonical supplier currency enum. Format the native `commercial.price` in that currency; display unavailable when price or currency is null. USD 10 stays USD 10. Restricted actors receive no commercial object, including currency.

Recipe lists and material detail use scoped `staleTime: 0` and `refetchOnWindowFocus: true`; hooks retain factory options. Forecast job status invalidates both BOM namespaces and Forecast read views on completed or failed terminal transitions, including retries and job changes. Failed runs can retain previously committed chunks.

The updated material response requires `commercial.currency` when commercial access is granted. Deploy the API contract before the updated frontend; old API responses without currency fail the new shared response parser.

### Legacy BOM visual alignment

Material detail follows the legacy layout: material/code and authorized supplier/category/source in the header, horizon plus full period range, left inventory/progress/requirement-gap cards and status callout, then material information. The right panel contains allocation rows and monthly totals, with muted issuance history and emphasized Forecast columns. Cards stack on mobile; the table scrolls horizontally. Incomplete values and restricted commercial data retain their existing behavior. Legacy version/explode timestamps are not displayed because the canonical response does not supply them.

### Superseding legacy correction

Effective BOM horizon is at least four months (requested 1–3 normalize to 4); routes replace URL horizon with the effective value. Sales and Forecast occupy grouped columns; expanded material rows group Needs Buy by month alongside BOM quantity and Safety. API performs rounding/flooring; FE formats only. Missing Forecast is zero, Safety derives from latest three actual issuance months, and ACTIVE and FAVOURITE FG contribute. RM stock is exact selected-month stock clamped to zero. See README legacy formula section for full rules and unavailable production bookings.
