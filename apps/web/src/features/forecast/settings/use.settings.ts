import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, skipToken } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom, useStore } from "jotai";
import { z } from "zod";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import {
    type ForecastHistoryActionDTO,
    type ForecastHistoryEntityDTO,
} from "@erp/shared";
import {
    QueryForecastGroupSchema,
    type QueryForecastGroupDTO,
    type RequestForecastGroupDTO,
    type ResponseForecastGroupDTO,
} from "@erp/shared/forecast/settings/group.schema";
import {
    QueryForecastHistorySchema,
    type QueryForecastHistoryDTO,
    type RequestForecastHistoryClearDTO,
} from "@erp/shared/forecast/settings/history.schema";
import type {
    RequestForecastBootstrapCandidateDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastBootstrapConfirmDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    QueryForecastFgOptionDTO,
} from "@erp/shared/forecast/settings/fg-option.schema";
import type { ResponseForecastPercentageDTO } from "@erp/shared/forecast/settings/percentage.schema";
import type { RequestForecastHorizonDTO, RequestForecastSettingDTO, ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import type { ResponseForecastCountDTO } from "@erp/shared/forecast/forecast.schema";
import {
    QueryRmAnchorGroupSchema,
    type QueryRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";
import {
    QueryRmForecastBufferSchema,
    type QueryRmForecastBufferDTO,
} from "@erp/shared/forecast/rm/buffer.schema";
import { settingsQueries, settingsKeys } from "./settings.queries";
import * as settingsService from "./settings.service";
import { refreshMeFeatures } from "@/features/auth/auth.shell";
import { RM_ISSUANCE_QUERY_ROOT } from "@/features/inventory/issuance/rm/issuance.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";

const ROUTE_PATH = "/forecast/settings" as const;
const ROUTE_ID = "/(application)/forecast/settings" as const;

function invalidateForecastData(qc: ReturnType<typeof useQueryClient>) {
    void qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" });
    void qc.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" });
    void qc.invalidateQueries({
        predicate: (query) =>
            query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
        type: "all",
    });
}

/* ─── WORKSPACE SECTION (FE-only URL state) ────────────────────────────────── */

export const FORECAST_SETTINGS_SECTION_VALUES = ["global", "groups", "growth", "history", "anchor", "buffer"] as const;
export type ForecastSettingsSection = (typeof FORECAST_SETTINGS_SECTION_VALUES)[number];

const sectionSchema = z.enum(FORECAST_SETTINGS_SECTION_VALUES);

// URL search fields are picked from the shared query contracts (with URL-style
// optionality) so frontend validation can never drift weaker than the shared
// wire schema — including the history date-range rule delegated below.
// Pagination defaults are omitted at the shared URL level so each section
// applies its own section-specific default (anchor: 20 per ui.md, history: 25).
const sharedPaginationSearchFields = z.object({
    page: QueryRmAnchorGroupSchema.shape.page.unwrap().removeDefault().optional(),
    take: QueryRmAnchorGroupSchema.shape.take.unwrap().removeDefault().optional(),
});

const sharedAnchorSearchFields = z
    .object({
        search: QueryRmAnchorGroupSchema.shape.search,
    })
    .partial();

const sharedBufferSearchFields = z
    .object({
        is_active: QueryRmForecastBufferSchema.shape.is_active,
    })
    .partial();

const sharedHistorySearchFields = z
    .object({
        entity_type: QueryForecastHistorySchema.shape.entity_type,
        action: QueryForecastHistorySchema.shape.action,
        group_id: QueryForecastHistorySchema.shape.group_id,
        actor: QueryForecastHistorySchema.shape.actor,
        start_date: QueryForecastHistorySchema.shape.start_date,
        end_date: QueryForecastHistorySchema.shape.end_date,
    })
    .partial();

/**
 * Validated URL search for the single `/forecast/settings` workspace. `section`
 * holds the active panel; the remaining keys echo the shared table-state query
 * params used by the groups, FG-options, history, and anchor panels.
 */
export const ForecastSettingsSearchSchema = z
    .object({
        section: sectionSchema.catch("global").optional(),
        ...sharedPaginationSearchFields.shape,
        ...sharedAnchorSearchFields.shape,
        ...sharedBufferSearchFields.shape,
        ...sharedHistorySearchFields.shape,
    })
    .superRefine((value, ctx) => {
        if (value.section === "groups" && value.search !== undefined) {
            const groupSearchResult = QueryForecastGroupSchema.shape.search.safeParse(value.search);
            if (!groupSearchResult.success) {
                for (const issue of groupSearchResult.error.issues) {
                    ctx.addIssue({ ...issue, path: ["search"] });
                }
            }
        }
        if (!value.start_date || !value.end_date) return;
        const result = QueryForecastHistorySchema.safeParse({
            start_date: value.start_date,
            end_date: value.end_date,
        });
        if (!result.success) {
            for (const issue of result.error.issues) {
                ctx.addIssue({ code: "custom", message: issue.message });
            }
        }
    });
export type ForecastSettingsRouteSearch = z.output<typeof ForecastSettingsSearchSchema>;

/** Resolve an arbitrary `?section=` value to a known panel, defaulting to `global`. */
export function resolveSettingsSection(value: unknown): ForecastSettingsSection {
    const parsed = sectionSchema.safeParse(value);
    return parsed.success ? parsed.data : "global";
}

/** Typed access to the validated workspace search state. */
export function useSettingsSearch() {
    return useSearch({ from: ROUTE_ID });
}

/* ─── READ ─────────────────────────────────────────────────────────────────── */

export function useGlobalSettings(allowed = true) {
    const options = settingsQueries.global();
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

export function useRunForecastSettings(open: boolean) {
    return useQuery({
        ...settingsQueries.global(),
        // A run can change from one FG to its entire group. Refresh the
        // singleton settings before presenting that scope on every open.
        staleTime: 0,
        refetchOnMount: "always",
        enabled: open,
    });
}

export function useGroups(params: QueryForecastGroupDTO) {
    return useQuery(settingsQueries.groups(params));
}

export function useGroup(id: string | undefined) {
    return useQuery({
        ...settingsQueries.group(id ?? ""),
        queryFn: id ? settingsQueries.group(id).queryFn : skipToken,
    });
}

export function useFgOptions(params: QueryForecastFgOptionDTO) {
    return useQuery({
        ...settingsQueries.fgOptions(params),
        queryFn: params.search ? settingsQueries.fgOptions(params).queryFn : skipToken,
    });
}

export function usePercentages(params: { year: number }) {
    return useQuery(settingsQueries.percentages(params));
}

export function useHistory(params: QueryForecastHistoryDTO) {
    return useQuery(settingsQueries.history(params));
}

/* ─── ACTION: SHARED FORECAST FG HORIZON ────────────────────────────────────── */

export function useActionForecastHorizon() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseForecastSettingDTO, ApiClientError, RequestForecastHorizonDTO>({
        mutationKey: [...settingsKeys.all, "horizon", "update"],
        mutationFn: (body) => settingsService.updateForecastHorizon(body),
        onSuccess: (data) => {
            // Patch the cache first so the select shows the saved value at once; the horizon then
            // changes the months of the Forecast FG list, so its queries refetch.
            qc.setQueryData<ResponseForecastSettingDTO>(settingsKeys.global(), data);
            invalidateForecastData(qc);
            setNotif({ title: "Horizon Forecast FG", message: `Horizon disimpan: ${data.fg_horizon_months} bulan. Berlaku untuk semua user.` });
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan horizon Forecast FG" }),
    });
}

/* ─── WRITE: GLOBAL SETTINGS ────────────────────────────────────────────────── */

export function useFormSettingsGlobal() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const store = useStore();
    // BR4, BR5: FG Forecast decides the RM Issuance menu. The flag comes from `/api/auth/me`, so a confirmed save reads it again.
    // A failed read is not a failed save (DS-M07): the success toast stays, no error toast shows, and the panel offers "Muat Ulang".
    const [menuRefreshFailed, setMenuRefreshFailed] = useState(false);
    const latestRefresh = useRef(0);

    const reloadMenu = useCallback(async (): Promise<void> => {
        const attempt = ++latestRefresh.current;
        try {
            await refreshMeFeatures(store, qc);
            if (attempt === latestRefresh.current) setMenuRefreshFailed(false);
        } catch {
            if (attempt === latestRefresh.current) setMenuRefreshFailed(true);
        }
    }, [store, qc]);

    const mutation = useMutation<ResponseForecastSettingDTO, ApiClientError, RequestForecastSettingDTO>({
        mutationFn: (body) => settingsService.updateGlobalSettings(body),
        onSuccess: () => {
            setNotif({ title: "Pengaturan Forecast", message: "Pengaturan global berhasil disimpan" });
            qc.invalidateQueries({ queryKey: settingsKeys.global(), type: "all" });
            invalidateForecastData(qc);
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
            // The RM Issuance list and rekap of the other mode must not show again from the cache.
            qc.invalidateQueries({ queryKey: [...RM_ISSUANCE_QUERY_ROOT], type: "all" });
            void reloadMenu();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan pengaturan global" }),
    });

    return { ...mutation, menuRefreshFailed, reloadMenu };
}

/* ─── WRITE: GROUP FORM (create/update/delete) ─────────────────────────────── */

export function useFormSettingsGroup() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const invalidateGroupKeys = useCallback(() => {
        qc.invalidateQueries({ queryKey: [...settingsKeys.all, "groups"], type: "all" });
        qc.invalidateQueries({ queryKey: [...settingsKeys.all, "group"], type: "all" });
        invalidateForecastData(qc);
        // Every group mutation also appends ForecastConfigHistory rows server-side.
        qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
    }, [qc]);

    const create = useMutation<
        ResponseForecastGroupDTO,
        ApiClientError,
        Omit<RequestForecastGroupDTO, "version">
    >({
        mutationFn: (body) => settingsService.createGroup(body),
        onSuccess: () => {
            setNotif({ title: "Buat Grup FG", message: "Grup berhasil dibuat" });
            invalidateGroupKeys();
        },
        onError: (err) => setError({ message: err.message || "Gagal membuat grup" }),
    });

    const update = useMutation<
        ResponseForecastGroupDTO,
        ApiClientError,
        { id: string; body: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">> }
    >({
        mutationFn: ({ id, body }) => settingsService.updateGroup(id, body),
        onSuccess: () => {
            setNotif({ title: "Update Grup FG", message: "Grup berhasil diperbarui" });
            invalidateGroupKeys();
        },
        onError: (err) => {
            if (err instanceof ApiClientError && err.status === 409) return;
            setError({ message: err.message || "Gagal memperbarui grup" });
        },
    });

    const remove = useMutation<void, ApiClientError, { id: string }>({
        mutationFn: ({ id }) => settingsService.deleteGroup(id).then(() => undefined),
        onSuccess: () => {
            setNotif({ title: "Hapus Grup FG", message: "Grup berhasil dihapus" });
            invalidateGroupKeys();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus grup" }),
    });

    return { create, update, remove };
}

/* ─── WRITE: PERCENTAGES ───────────────────────────────────────────────────── */

export function useFormSettingsPercentages() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const mutation = useMutation<
        ResponseForecastPercentageDTO[],
        ApiClientError,
        { year: number; values: Array<{ month: number; value: number | null }>; reason?: string }
    >({
        mutationFn: (body) => settingsService.updatePercentages(body),
        onSuccess: () => {
            setNotif({ title: "Growth Bulanan", message: "Growth bulanan berhasil disimpan" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "percentages"], type: "all" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
            invalidateForecastData(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan growth bulanan" }),
    });

    return mutation;
}

/* ─── ACTION: BOOTSTRAP (preview/confirm) ──────────────────────────────────── */

export function useActionSettingsBootstrap() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const preview = useMutation<
        ResponseForecastBootstrapDTO,
        ApiClientError,
        { search?: string }
    >({
        mutationFn: (body) => settingsService.previewBootstrap(body),
        onError: (err) => setError({ message: err.message || "Gagal memuat saran grup" }),
    });

    const confirm = useMutation<
        ResponseForecastBootstrapConfirmDTO,
        ApiClientError,
        { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string }
    >({
        mutationFn: (body) => settingsService.confirmBootstrap(body),
        onSuccess: () => {
            setNotif({ title: "Konfirmasi Bootstrap", message: "Grup berhasil dibuat dari saran" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "groups"], type: "all" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
            invalidateForecastData(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal mengonfirmasi saran grup" }),
    });

    return { preview, confirm };
}

/* ─── ACTION: CLEAR HISTORY ─────────────────────────────────────────────────── */

export function useActionClearHistory() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseForecastCountDTO, ApiClientError, RequestForecastHistoryClearDTO>({
        mutationFn: (body) => settingsService.clearHistory(body),
        onSuccess: (result) => {
            setNotif({ title: "Riwayat Konfigurasi", message: `${result.count} riwayat berhasil dihapus` });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus riwayat konfigurasi" }),
    });
}

/* ─── TABLE STATE: GROUPS ──────────────────────────────────────────────────── */

export function useGroupTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<ForecastSettingsRouteSearch>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput, debounced: debouncedSearch } =
        useDebouncedUrlInput(search.search ?? "", commitSearch);

    const queryParams = useMemo<QueryForecastGroupDTO>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
        debouncedSearch,
    };
}

/* ─── TABLE STATE: ANCHOR GROUPS ────────────────────────────────────────────── */

export function useAnchorGroupTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<ForecastSettingsRouteSearch>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput, debounced: debouncedSearch } =
        useDebouncedUrlInput(search.search ?? "", commitSearch);

    const queryParams = useMemo<QueryRmAnchorGroupDTO>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 20,
            search: search.search || undefined,
        }),
        [search.page, search.take, search.search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
        debouncedSearch,
    };
}

/* ─── TABLE STATE: BUFFER RM ────────────────────────────────────────────────── */

export function useBufferTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<ForecastSettingsRouteSearch>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput } =
        useDebouncedUrlInput(search.search ?? "", commitSearch);

    const queryParams = useMemo<QueryRmForecastBufferDTO>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 20,
            search: search.search || undefined,
            is_active: search.is_active,
        }),
        [search.page, search.take, search.search, search.is_active],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setIsActive: (is_active: boolean | undefined) => patch({ is_active, page: 1 }),
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}

/* ─── TABLE STATE: HISTORY ─────────────────────────────────────────────────── */

export function useHistoryTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<ForecastSettingsRouteSearch>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitActor = useCallback((value: string) => {
        void patch({ actor: value || undefined, page: 1 });
    }, [patch]);
    const { value: actorInput, setValue: setActorInput } =
        useDebouncedUrlInput(search.actor ?? "", commitActor);

    const queryParams = useMemo<QueryForecastHistoryDTO>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            entity_type: search.entity_type,
            action: search.action,
            group_id: search.group_id,
            actor: search.actor,
            start_date: search.start_date,
            end_date: search.end_date,
        }),
        [search],
    );

    const setEntityType = useCallback(
        (entity_type: ForecastHistoryEntityDTO | undefined) => patch({ entity_type, page: 1 }),
        [patch],
    );
    const setAction = useCallback(
        (action: ForecastHistoryActionDTO | undefined) => patch({ action, page: 1 }),
        [patch],
    );
    const setDateRange = useCallback(
        (range: { from?: string; to?: string }) =>
            patch({
                start_date: range.from || undefined,
                end_date: range.to || undefined,
                page: 1,
            }),
        [patch],
    );
    const resetFilters = useCallback(() => {
        setActorInput("");
        patch({
            entity_type: undefined,
            action: undefined,
            group_id: undefined,
            actor: undefined,
            start_date: undefined,
            end_date: undefined,
            page: 1,
        });
    }, [patch]);

    const hasFilters = Boolean(
        search.entity_type ||
            search.action ||
            search.group_id ||
            search.actor ||
            search.start_date ||
            search.end_date,
    );

    return {
        queryParams,
        actor: actorInput,
        setActor: setActorInput,
        setEntityType,
        setAction,
        setDateRange,
        resetFilters,
        hasFilters,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}

/* ─── QUERY WRAPPERS ───────────────────────────────────────────────────────── */

export function useGroupsQuery(params: QueryForecastGroupDTO) {
    const query = useGroups(params);
    return {
        data: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}

export function useFgOptionsQuery(params: QueryForecastFgOptionDTO) {
    const query = useFgOptions(params);
    return {
        data: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}

export function useHistoryQuery(params: QueryForecastHistoryDTO) {
    const query = useHistory(params);
    return {
        data: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}
