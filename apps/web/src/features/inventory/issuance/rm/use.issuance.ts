import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { RequestRMIssuanceReportSchema, RequestRMIssuanceRekapReportSchema, type RequestRMIssuanceReportDTO, type RequestRMIssuanceRekapReportDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { useEffect, useCallback, useMemo } from "react";
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom, useStore } from "jotai";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { disableRmIssuance, refreshMeFeatures } from "@/features/auth/auth.shell";
import type { RefreshSession } from "@/features/auth/auth.refresh-lock";
import { currentRefreshSession } from "@/features/auth/auth.refresh-session";
import { rmIssuanceQueries, RM_ISSUANCE_QUERY_ROOT } from "./issuance.queries";
import { isRmIssuanceDisabledError, RM_ISSUANCE_DISABLED_TOAST } from "./issuance-mode";
import { channelQueries } from "../channel/channel.queries";
import * as issuanceService from "./issuance.service";
import type {
    QueryRMIssuanceDTO,
    QueryRMIssuanceRekapDTO,
    RequestRMIssuanceDTO,
    RequestRMIssuanceLockDTO,
    ResponseRMIssuanceLockDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";
import type { RMIssuanceBulkSaveResult, RMIssuanceListResult, RMIssuanceRekapResult } from "./issuance.service";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";
import type { Option } from "@/components/ui/form/select";

const LIST_ROUTE_ID = "/(application)/inventory/issuance/rm/";
const LIST_ROUTE_PATH = "/inventory/issuance/rm/";
const REKAP_ROUTE_ID = "/(application)/inventory/issuance/rm/rekap/";
const REKAP_ROUTE_PATH = "/inventory/issuance/rm/rekap/";

export function useRMIssuanceList(params: QueryRMIssuanceDTO) {
    return useQuery(rmIssuanceQueries.list(params));
}

export function useRMIssuanceRekap(params: QueryRMIssuanceRekapDTO | undefined) {
    return useQuery(rmIssuanceQueries.rekap(params));
}

/**
 * Reaction to "RM Issuance is off" (BR3, BR4, N6). A 409 `RM_ISSUANCE_DISABLED` of a write (`fromError`, with the toast) or a
 * worker status of the same name (`fromWorker`) is authoritative: the flag turns false at once, so the pages show the info
 * page, and `/api/auth/me` is read again under the session guard. A failed read keeps the false value.
 *
 * The rejection belongs to the session that started the request (N6). `begin` reads that session when the write or the status
 * request starts; `fromError` and `fromWorker` take it back and do nothing when that session is no longer the live one.
 */
export function useRmIssuanceDisabled() {
    const store = useStore();
    const qc = useQueryClient();
    const setError = useSetAtom(errorAtom);

    /** Call it in the step that starts a write or a status request, and pass the result to `fromError` or `fromWorker`. */
    const begin = useCallback((): RefreshSession => currentRefreshSession(store), [store]);

    const fromWorker = useCallback(
        (requestedBy: RefreshSession | undefined) => {
            if (!requestedBy || !disableRmIssuance(store, qc, requestedBy)) return;
            void refreshMeFeatures(store, qc).catch(() => undefined);
        },
        [store, qc],
    );

    /** Returns true when `error` was the rejection; any other error is left to the caller. */
    const fromError = useCallback(
        (error: unknown, requestedBy: RefreshSession | undefined): boolean => {
            if (!isRmIssuanceDisabledError(error)) return false;
            // A rejection of a session that is gone is no message for the session that is live now.
            if (requestedBy?.isCurrent()) setError({ message: RM_ISSUANCE_DISABLED_TOAST });
            fromWorker(requestedBy);
            return true;
        },
        [setError, fromWorker],
    );

    return { begin, fromError, fromWorker };
}

export function useFormRMIssuance() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const disabled = useRmIssuanceDisabled();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: [...RM_ISSUANCE_QUERY_ROOT], type: "all" });

    const saveBulk = useMutation<RMIssuanceBulkSaveResult, ApiClientError, RequestRMIssuanceDTO, RefreshSession>({
        mutationKey: ["inventory.rm.issuance", "save"],
        mutationFn: (body) => issuanceService.saveBulk(body),
        onMutate: () => disabled.begin(),
        onSuccess: () => {
            setNotif({ title: "Simpan Pengeluaran", message: "Data pengeluaran RM berhasil disimpan" });
            invalidate();
        },
        onError: (error, _body, requestedBy) => {
            disabled.fromError(error, requestedBy);
        },
    });

    return { saveBulk };
}

export function useActionRMIssuance() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const disabled = useRmIssuanceDisabled();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: [...RM_ISSUANCE_QUERY_ROOT], type: "all" });

    const lock = useMutation<ResponseRMIssuanceLockDTO, ApiClientError, RequestRMIssuanceLockDTO, RefreshSession>({
        mutationKey: ["inventory.rm.issuance", "lock"],
        mutationFn: (body) => issuanceService.lock(body),
        onMutate: () => disabled.begin(),
        onSuccess: (data) => {
            setNotif({
                title: data.affected > 0 ? "Kunci Pengeluaran" : "Tidak Ada Perubahan",
                message: `${data.affected} baris terpengaruh`,
            });
            invalidate();
        },
        onError: (error, _body, requestedBy) => {
            disabled.fromError(error, requestedBy);
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryRMIssuanceDTO>({
        mutationKey: ["inventory.rm.issuance", "export"],
        mutationFn: (params) => issuanceService.exportCsv(params),
        onError: (error) => {
            setError({ message: error.message });
        },
    });

    const exportRekapCsv = useMutation<Blob, ApiClientError, QueryRMIssuanceRekapDTO>({
        mutationKey: ["inventory.rm.issuance", "export-rekap"],
        mutationFn: (params) => issuanceService.exportRekapCsv(params),
        onError: (error) => {
            setError({ message: error.message });
        },
    });

    return { lock, exportCsv, exportRekapCsv };
}

export function useActiveChannels() {
    const q = useInfiniteQuery(channelQueries.all({ is_active: true }));
    useEffect(() => {
        if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
    }, [q.fetchNextPage, q.hasNextPage, q.isFetchingNextPage]);
    const options = useMemo<Option[]>(
        () =>
            (q.data?.pages.flatMap((page) => page.items) ?? []).map((c: ResponseIssuanceChannelDTO) => ({
                value: c.code,
                label: c.name,
            })),
        [q.data],
    );
    return { options, isLoading: q.isLoading || q.isFetchingNextPage, isError: q.isError };
}

export function useAllChannels() {
    const q = useInfiniteQuery(channelQueries.all());
    useEffect(() => {
        if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
    }, [q.fetchNextPage, q.hasNextPage, q.isFetchingNextPage]);
    const channels = useMemo(
        () => q.data?.pages.flatMap((page) => page.items) ?? [],
        [q.data],
    );
    return { channels, isLoading: q.isLoading || q.isFetchingNextPage, isError: q.isError };
}

export function useRMIssuanceTableState() {
    const navigate = useNavigate({ from: LIST_ROUTE_PATH });
    const search = useSearch({ from: LIST_ROUTE_ID }) as QueryRMIssuanceDTO;
    const patch = useCallback(
        (next: Partial<QueryRMIssuanceDTO>) =>
            navigate({
                from: LIST_ROUTE_PATH,
                search: (prev: QueryRMIssuanceDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "total_qty";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryRMIssuanceDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryRMIssuanceDTO>(
        () => ({
            take: search.take ?? 10,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            rm_slug: search.rm_slug ?? undefined,
            channel_code: search.channel_code ?? undefined,
            start_month: search.start_month ?? undefined,
            start_year: search.start_year ?? undefined,
            end_month: search.end_month ?? undefined,
            end_year: search.end_year ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined, channel_code: undefined, rm_slug: undefined,
            start_year: undefined, start_month: undefined, end_year: undefined, end_month: undefined,
            page: 1,
        });
    };

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        queryParams,
        patch,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setChannel: (code: string | undefined) => patch({ channel_code: code, page: 1 }),
        setStartPeriod: (year: number, month: number) => patch({ start_year: year, start_month: month, page: 1 }),
        setEndPeriod: (year: number, month: number) => patch({ end_year: year, end_month: month, page: 1 }),
        resetFilters,
        hasActiveFilters: !!searchInput || !!search.channel_code || !!search.rm_slug
            || !!search.start_year || !!search.start_month || !!search.end_year || !!search.end_month,
        channel_code: search.channel_code ?? undefined,
    };
}

export function useRMIssuanceQuery(params: QueryRMIssuanceDTO) {
    const q = useRMIssuanceList(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}

function defaultRekapPeriod(): { year: number; month: number } {
    return latestClosedPeriod();
}

export function useRMIssuanceRekapTableState() {
    const navigate = useNavigate({ from: REKAP_ROUTE_PATH });
    const search = useSearch({ from: REKAP_ROUTE_ID }) as QueryRMIssuanceRekapDTO;
    const patch = useCallback(
        (next: Partial<QueryRMIssuanceRekapDTO>) =>
            navigate({
                from: REKAP_ROUTE_PATH,
                search: (prev: QueryRMIssuanceRekapDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const fallback = defaultRekapPeriod();
    const sortBy = search.sortBy ?? "total_qty";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryRMIssuanceRekapDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryRMIssuanceRekapDTO>(() => {
        const year = search.year ?? fallback.year;
        const month = search.month ?? fallback.month;
        return {
            year,
            month,
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            rm_slug: search.rm_slug ?? undefined,
            sortBy,
            sortOrder,
        };
    }, [search, sortBy, sortOrder, fallback.year, fallback.month]);

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, rm_slug: undefined, page: 1 });
    };

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        queryParams,
        patch,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setPeriod: (year: number, month: number) => patch({ year, month, page: 1 }),
        resetFilters,
        hasActiveFilters: !!searchInput || !!search.rm_slug,
    };
}

export function useRMIssuanceRekapQuery(params: QueryRMIssuanceRekapDTO) {
    const q = useRMIssuanceRekap(params);
    return {
        data: (q.data as RMIssuanceRekapResult | undefined)?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}

export type { RMIssuanceListResult, RMIssuanceRekapResult };


export function buildIssuanceReportRequest(params: QueryRMIssuanceDTO, scope: "ALL" | "SELECTED", selectedIds: readonly string[], columnIds?: readonly string[]): RequestRMIssuanceReportDTO {
    const { page: _page, take: _take, ...query } = params;
    const body = { scope, query, ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}) };
    const columns = columnIds?.filter(key => RequestRMIssuanceReportSchema.safeParse({ ...body, columns: [key] }).success);
    return RequestRMIssuanceReportSchema.parse({ ...body, ...(columns?.length ? { columns } : {}) });
}
export function buildIssuanceRekapReportRequest(params: QueryRMIssuanceRekapDTO, scope: "ALL" | "SELECTED", selectedIds: readonly string[], columnIds?: readonly string[]): RequestRMIssuanceRekapReportDTO {
    const { page: _page, take: _take, ...query } = params;
    const body = { scope, query, ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}) };
    const columns = columnIds?.filter(key => RequestRMIssuanceRekapReportSchema.safeParse({ ...body, columns: [key] }).success);
    return RequestRMIssuanceRekapReportSchema.parse({ ...body, ...(columns?.length ? { columns } : {}) });
}
export function useActionIssuanceReport() {
    return useActionTableReport({ csv: (body: RequestRMIssuanceReportDTO) => {
        const { columns: _columns, ...request } = body;
        return issuanceService.exportReportCsv(request);
    }, report: issuanceService.report, filename: "pengeluaran-rm.csv" });
}
export function useActionIssuanceRekapReport() {
    return useActionTableReport({ csv: issuanceService.exportRekapReportCsv, report: issuanceService.rekapReport, filename: "rekap-pengeluaran-rm.csv" });
}
