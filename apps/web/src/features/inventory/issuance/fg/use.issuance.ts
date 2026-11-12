import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { RequestFGIssuanceReportSchema, RequestFGIssuanceRekapReportSchema, type RequestFGIssuanceReportDTO, type RequestFGIssuanceRekapReportDTO } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { useEffect, useCallback, useMemo } from "react";
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { issuanceQueries, ISSUANCE_QUERY_ROOT } from "./issuance.queries";
import { channelQueries } from "../channel/channel.queries";
import * as issuanceService from "./issuance.service";
import type {
    QueryFGIssuanceDTO,
    QueryFGIssuanceRekapDTO,
    RequestFGIssuanceDTO,
    RequestFGIssuanceLockDTO,
    ResponseFGIssuanceLockDTO,
} from "@erp/shared/inventory/issuance/fg/issuance.schema";
import type { IssuanceBulkSaveResult, IssuanceListResult, IssuanceRekapResult } from "./issuance.service";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";
import type { Option } from "@/components/ui/form/select";

const LIST_ROUTE_ID = "/(application)/inventory/issuance/fg/";
const LIST_ROUTE_PATH = "/inventory/issuance/fg/";
const REKAP_ROUTE_ID = "/(application)/inventory/issuance/fg/rekap/";
const REKAP_ROUTE_PATH = "/inventory/issuance/fg/rekap/";

export function useIssuanceList(params: QueryFGIssuanceDTO) {
    return useQuery(issuanceQueries.list(params));
}

export function useIssuanceRekap(params: QueryFGIssuanceRekapDTO | undefined) {
    return useQuery(issuanceQueries.rekap(params));
}

export function useFormIssuance() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: [...ISSUANCE_QUERY_ROOT], type: "all" });

    const saveBulk = useMutation<IssuanceBulkSaveResult, ApiClientError, RequestFGIssuanceDTO>({
        mutationKey: ["inventory.fg.issuance", "save"],
        mutationFn: (body) => issuanceService.saveBulk(body),
        onSuccess: () => {
            setNotif({ title: "Simpan Pengeluaran", message: "Data pengeluaran FG berhasil disimpan" });
            invalidate();
        },
    });

    return { saveBulk };
}

export function useActionIssuance() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: [...ISSUANCE_QUERY_ROOT], type: "all" });

    const lock = useMutation<ResponseFGIssuanceLockDTO, ApiClientError, RequestFGIssuanceLockDTO>({
        mutationKey: ["inventory.fg.issuance", "lock"],
        mutationFn: (body) => issuanceService.lock(body),
        onSuccess: (data) => {
            setNotif({
                title: data.affected > 0 ? "Kunci Pengeluaran" : "Tidak Ada Perubahan",
                message: `${data.affected} baris terpengaruh`,
            });
            invalidate();
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryFGIssuanceDTO>({
        mutationKey: ["inventory.fg.issuance", "export"],
        mutationFn: (params) => issuanceService.exportCsv(params),
        onError: (error) => {
            setError({ message: error.message });
        },
    });

    const exportRekapCsv = useMutation<Blob, ApiClientError, QueryFGIssuanceRekapDTO>({
        mutationKey: ["inventory.fg.issuance", "export-rekap"],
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

export function useIssuanceTableState() {
    const navigate = useNavigate({ from: LIST_ROUTE_PATH });
    const search = useSearch({ from: LIST_ROUTE_ID }) as QueryFGIssuanceDTO;
    const patch = useCallback(
        (next: Partial<QueryFGIssuanceDTO>) =>
            navigate({
                from: LIST_ROUTE_PATH,
                search: (prev: QueryFGIssuanceDTO) => ({ ...prev, ...next }),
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
                sortBy: key as QueryFGIssuanceDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryFGIssuanceDTO>(
        () => ({
            take: search.take ?? 10,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            fg_slug: search.fg_slug ?? undefined,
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
            search: undefined, channel_code: undefined, fg_slug: undefined,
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
        hasActiveFilters: !!searchInput || !!search.channel_code || !!search.fg_slug
            || !!search.start_year || !!search.start_month || !!search.end_year || !!search.end_month,
        channel_code: search.channel_code ?? undefined,
    };
}

export function useIssuanceQuery(params: QueryFGIssuanceDTO) {
    const q = useIssuanceList(params);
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

export function useIssuanceRekapTableState() {
    const navigate = useNavigate({ from: REKAP_ROUTE_PATH });
    const search = useSearch({ from: REKAP_ROUTE_ID }) as QueryFGIssuanceRekapDTO;
    const patch = useCallback(
        (next: Partial<QueryFGIssuanceRekapDTO>) =>
            navigate({
                from: REKAP_ROUTE_PATH,
                search: (prev: QueryFGIssuanceRekapDTO) => ({ ...prev, ...next }),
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
                sortBy: key as QueryFGIssuanceRekapDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryFGIssuanceRekapDTO>(() => {
        const year = search.year ?? fallback.year;
        const month = search.month ?? fallback.month;
        return {
            year,
            month,
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            fg_slug: search.fg_slug ?? undefined,
            sortBy,
            sortOrder,
        };
    }, [search, sortBy, sortOrder, fallback.year, fallback.month]);

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, fg_slug: undefined, page: 1 });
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
        hasActiveFilters: !!searchInput || !!search.fg_slug,
    };
}

export function useIssuanceRekapQuery(params: QueryFGIssuanceRekapDTO) {
    const q = useIssuanceRekap(params);
    return {
        data: (q.data as IssuanceRekapResult | undefined)?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}

export type { IssuanceListResult, IssuanceRekapResult };


export function buildIssuanceReportRequest(params: QueryFGIssuanceDTO, scope: "ALL" | "SELECTED", selectedIds: readonly string[], columnIds?: readonly string[]): RequestFGIssuanceReportDTO {
    const { page: _page, take: _take, ...query } = params;
    const body = { scope, query, ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}) };
    const columns = columnIds?.filter(key => RequestFGIssuanceReportSchema.safeParse({ ...body, columns: [key] }).success);
    return RequestFGIssuanceReportSchema.parse({ ...body, ...(columns?.length ? { columns } : {}) });
}
export function buildIssuanceRekapReportRequest(params: QueryFGIssuanceRekapDTO, scope: "ALL" | "SELECTED", selectedIds: readonly string[], columnIds?: readonly string[]): RequestFGIssuanceRekapReportDTO {
    const { page: _page, take: _take, ...query } = params;
    const body = { scope, query, ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}) };
    const columns = columnIds?.filter(key => RequestFGIssuanceRekapReportSchema.safeParse({ ...body, columns: [key] }).success);
    return RequestFGIssuanceRekapReportSchema.parse({ ...body, ...(columns?.length ? { columns } : {}) });
}
export function useActionIssuanceReport() {
    return useActionTableReport({ csv: (body: RequestFGIssuanceReportDTO) => {
        const { columns: _columns, ...request } = body;
        return issuanceService.exportReportCsv(request);
    }, report: issuanceService.report, filename: "pengeluaran-fg.csv" });
}
export function useActionIssuanceRekapReport() {
    return useActionTableReport({ csv: issuanceService.exportRekapReportCsv, report: issuanceService.rekapReport, filename: "rekap-pengeluaran-fg.csv" });
}
