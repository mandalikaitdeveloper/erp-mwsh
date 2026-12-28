import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import {
    DISCONTINUE_FG_SORT_KEYS,
    DISCONTINUE_MATERIAL_SORT_KEYS,
    type QueryDiscontinueFgDTO,
    type QueryDiscontinuePeriodDTO,
    type RequestDiscontinueAnchorSaveDTO,
    type ResponseDiscontinueAnchorResetDTO,
    type ResponseDiscontinueFgDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import type { ApiClientError } from "@/lib/api";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { errorAtom, notificationAtom } from "@/shared/store";
import { DISCONTINUE_KEY, discontinueQueries } from "./discontinue.queries";
import * as discontinueService from "./discontinue.service";
import type { DiscontinueSearch, DiscontinueTab } from "./discontinue-search.schema";
import { toFgQuery, toMaterialQuery } from "./discontinue-state";

const ROUTE_ID = "/(application)/forecast/discontinue";
const ROUTE_PATH = "/forecast/discontinue";

// 1. READ — a null input keeps the query idle (inactive tab, no FG chosen)
export const useDiscontinueFg = (params: QueryDiscontinueFgDTO | null) => useQuery(discontinueQueries.fgList(params));

export const useDiscontinueLoss = (fgItemId: string | null, period: QueryDiscontinuePeriodDTO) =>
    useQuery(discontinueQueries.loss(fgItemId, period));

// 2. WRITE — anchor upsert. The dialog maps field errors with handleApiFormError.
export function useFormDiscontinueAnchor() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const save = useMutation<ResponseDiscontinueFgDTO, ApiClientError, RequestDiscontinueAnchorSaveDTO>({
        mutationKey: [DISCONTINUE_KEY, "anchor", "save"],
        mutationFn: (body) => discontinueService.saveAnchor(body),
        onSuccess: () => {
            setNotif({ title: "Anchor Discontinue", message: "Anchor berhasil disimpan" });
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
        },
    });
    return { save };
}

// 3. ACTION — anchor reset (hard delete on the server)
export function useActionDiscontinueAnchorReset() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseDiscontinueAnchorResetDTO, ApiClientError, { fgItemId: string; period: QueryDiscontinuePeriodDTO }>({
        mutationKey: [DISCONTINUE_KEY, "anchor", "reset"],
        mutationFn: ({ fgItemId, period }) => discontinueService.resetAnchor(fgItemId, period),
        onSuccess: () => {
            setNotif({ title: "Anchor Discontinue", message: "Anchor berhasil direset" });
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
        },
        onError: (error) => setError({ message: error.message || "Gagal mereset anchor" }),
    });
}

// 4. TABLE STATE — URL-based: the tab, the period, and the list state of the active tab (FD04)
export function useDiscontinueTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<DiscontinueSearch>) =>
            navigate({ from: ROUTE_PATH, search: (prev: DiscontinueSearch) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value.trim() || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const fgQuery = useMemo(() => (search.tab === "fg" ? toFgQuery(search) : null), [search]);
    const materialQuery = useMemo(() => (search.tab === "material" ? toMaterialQuery(search) : null), [search]);
    const sortBy = (fgQuery ?? materialQuery)?.sortBy;
    // One object per period, so memoized columns that depend on it do not rebuild on every render.
    const period = useMemo(() => ({ month: search.month, year: search.year }), [search.month, search.year]);

    const onSort = useCallback((key: string) => {
        const accepted: readonly NonNullable<DiscontinueSearch["sortBy"]>[] = search.tab === "fg" ? DISCONTINUE_FG_SORT_KEYS : DISCONTINUE_MATERIAL_SORT_KEYS;
        const next = accepted.find((item) => item === key);
        if (!next) return;
        void patch({
            sortBy: next,
            order: sortBy === next && search.order === "asc" ? "desc" : "asc",
            page: 1,
        });
    }, [search.tab, search.order, sortBy, patch]);

    return {
        tab: search.tab,
        period,
        search: searchInput,
        setSearch: setSearchInput,
        fgQuery,
        materialQuery,
        sortBy,
        order: search.order,
        onSort,
        // The Priority filter belongs to the material tab only (AC3), so a tab change drops it with the search.
        setTab: (tab: DiscontinueTab): void => void patch({ tab, page: 1, search: undefined, priority: undefined, sortBy: undefined, order: "asc" }),
        priority: search.priority,
        setPriority: (priority: DiscontinueSearch["priority"]): void => void patch({ priority, page: 1 }),
        // One reset for the filters of the material tab: the search box and the Priority (the tab and the period stay).
        resetFilters: (): void => {
            setSearchInput("");
            void patch({ search: undefined, priority: undefined, page: 1 });
        },
        setPeriod: (period: QueryDiscontinuePeriodDTO): void => void patch({ ...period, page: 1 }),
        setPage: (page: number): void => void patch({ page }),
        setPageSize: (take: number): void => void patch({ take, page: 1 }),
    };
}
