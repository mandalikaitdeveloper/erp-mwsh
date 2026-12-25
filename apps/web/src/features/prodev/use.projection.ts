import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { ApiClientError } from "@/lib/api";
import * as projectionService from "./projection.service";
import { PRODEV_KEY, projectionQueries } from "./projection.queries";
import { PRODEV_OPTION_KEY } from "./option.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { parseProdevDetailSearch, type ProdevDetailSearch } from "./detail-search.schema";
import {
    QueryProdevProjectionSchema,
    type QueryProdevProjectionDTO,
    type RequestProdevProjectionDTO,
    type RequestUpdateProdevProjectionDTO,
    type ResponseProdevProjectionDeleteDTO,
    type ResponseProdevProjectionDTO,
} from "@erp/shared/prodev/projection.schema";
import type {
    RequestProdevForecastAdjustDTO,
    RequestProdevRunDTO,
    ResponseProdevForecastDTO,
    ResponseProdevRunDTO,
} from "@erp/shared/prodev/forecast.schema";
import type {
    QueryProdevRecommendationDTO,
    RequestProdevCorrectionsDTO,
    ResponseProdevCorrectionsDTO,
} from "@erp/shared/prodev/recommendation.schema";
import type {
    RequestProdevWorkOrderDiscardDTO,
    RequestProdevWorkOrderUpsertDTO,
    ResponseProdevWorkOrderDiscardDTO,
    ResponseProdevWorkOrderUpsertDTO,
} from "@erp/shared/prodev/work-order.schema";
import type { ResponseProdevFinishDTO } from "@erp/shared/prodev/finish.schema";

const NOTIF_TITLE = "Proyeksi New Launching";
const ROUTE_ID = "/(application)/prodev/";
const ROUTE_PATH = "/prodev/";

/* ─── READ HOOKS ───────────────────────────────────────────────────────────── */

/** Params no screen sends (take 1), so the inactive list observer never shares a query with a real list. */
const IDLE_LIST_PARAMS: QueryProdevProjectionDTO = { page: 1, take: 1, sortBy: "created_at", sortOrder: "desc" };

/** List (with `params`) or detail (with `id`). The inactive query stays on `skipToken`. */
export function useProdevProjection(params?: QueryProdevProjectionDTO, id?: string) {
    const listActive = params !== undefined && !id;
    const detailActive = !!id && params === undefined;
    // An inactive list observer gets its own key. On the key of the list screen it would give the shared query
    // a `skipToken` queryFn, and the refetch after a create would fail without a request (QA Q3).
    const list = useQuery({
        queryKey: projectionQueries.list(listActive ? params : IDLE_LIST_PARAMS).queryKey,
        queryFn: listActive ? projectionQueries.list(params).queryFn : skipToken,
        staleTime: 30_000,
    });
    const detail = useQuery({
        queryKey: projectionQueries.detail(id ?? "").queryKey,
        queryFn: detailActive ? projectionQueries.detail(id).queryFn : skipToken,
    });
    // The inactive query keeps a default key and can hold a cached error: read the active one only.
    const active = listActive ? list : detailActive ? detail : undefined;
    return {
        projections: list.data,
        projection: detail.data,
        isLoading: active?.isLoading ?? false,
        isError: active?.isError ?? false,
        isFetching: active?.isFetching ?? false,
        refetch: async () => {
            if (listActive) await list.refetch();
            if (detailActive) await detail.refetch();
        },
    };
}

export function useProdevSales(id: string | undefined) {
    return useQuery({
        queryKey: projectionQueries.sales(id ?? "").queryKey,
        queryFn: id ? projectionQueries.sales(id).queryFn : skipToken,
    });
}

export function useProdevBom(id: string | undefined) {
    return useQuery({
        queryKey: projectionQueries.bom(id ?? "").queryKey,
        queryFn: id ? projectionQueries.bom(id).queryFn : skipToken,
    });
}

export function useProdevForecast(id: string | undefined) {
    return useQuery({
        queryKey: projectionQueries.forecast(id ?? "").queryKey,
        queryFn: id ? projectionQueries.forecast(id).queryFn : skipToken,
    });
}

export function useProdevRecommendation(id: string | undefined, params: QueryProdevRecommendationDTO) {
    return useQuery({
        queryKey: projectionQueries.recommendation(id ?? "", params).queryKey,
        queryFn: id ? projectionQueries.recommendation(id, params).queryFn : skipToken,
        staleTime: 30_000,
    });
}

/** Paged list for the list screen: rows, the response meta, and the loading flags. */
export function useProdevProjectionQuery(params: QueryProdevProjectionDTO) {
    const q = useProdevProjection(params);
    return { data: q.projections?.items ?? [], meta: q.projections, ...q };
}

/* ─── TABLE STATE ──────────────────────────────────────────────────────────── */

export function useProdevTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryProdevProjectionSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryProdevProjectionDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryProdevProjectionDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value.trim() || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const { sortBy, sortOrder } = search;
    const onSort = useCallback(
        (key: string) => {
            if (key !== "launch" && key !== "created_at") return;
            void patch({ sortBy: key, sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryProdevProjectionDTO>(
        () => ({
            page: search.page,
            take: search.take,
            search: search.search,
            status: search.status,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        status: search.status,
        setStatus: (status: QueryProdevProjectionDTO["status"]) => patch({ status, page: 1 }),
        sortBy,
        sortOrder,
        onSort,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}

const DETAIL_ROUTE_ID = "/(application)/prodev/$id";
const DETAIL_ROUTE_PATH = "/prodev/$id";

function currentPeriod() {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
}

/**
 * The Recommendation tab state in the detail URL: page, take, search, and the Work Order period
 * (FD04). The period sets only a new Work Order, so it does not reset the page, unless a Priority filter reads it.
 */
export function useProdevRecommendationState() {
    const navigate = useNavigate({ from: DETAIL_ROUTE_PATH });
    const search = parseProdevDetailSearch(useSearch({ from: DETAIL_ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<ProdevDetailSearch>) =>
            navigate({ from: DETAIL_ROUTE_PATH, search: (prev: ProdevDetailSearch) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value.trim() || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const { page = 1, take = 25, search: committedSearch, priority, month, year } = search;
    // The filter reads the WO of the chosen period, so the request carries the whole period with it (api.md → Changed
    // behavior, P2-R4-F2). The parser keeps `priority` only with a whole period.
    const queryParams = useMemo<QueryProdevRecommendationDTO>(
        () => ({ page, take, search: committedSearch, ...(priority !== undefined ? { priority, month, year } : {}) }),
        [page, take, committedSearch, priority, month, year],
    );
    const period = useMemo(
        () => (month !== undefined && year !== undefined ? { month, year } : currentPeriod()),
        [month, year],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        period,
        priority,
        // A new filter writes the shown period with it, because the API needs both; any change goes back to page 1.
        setPriority: (next: ProdevDetailSearch["priority"]) =>
            patch(next === undefined ? { priority: undefined, page: 1 } : { priority: next, month: period.month, year: period.year, page: 1 }),
        // The period sets only a new Work Order, but with a Priority filter it changes the result set: back to page 1 (R1-R1-F9).
        setPeriod: (next: { month: number; year: number }) => patch(priority !== undefined ? { ...next, page: 1 } : next),
        setPage: (next: number) => patch({ page: next }),
        setPageSize: (next: number) => patch({ take: next, page: 1 }),
    };
}

/* ─── MUTATION HELPERS ─────────────────────────────────────────────────────── */

// One root covers list, detail, sales, BOM, forecast, and recommendation. A change to
// membership or status also changes which FG the step-2 option list offers.
function useInvalidateProdev() {
    const qc = useQueryClient();
    return useCallback(() => {
        void qc.invalidateQueries({ queryKey: [PRODEV_KEY], type: "all" });
        void qc.invalidateQueries({ queryKey: [PRODEV_OPTION_KEY], type: "all" });
    }, [qc]);
}

// A writer that changes a Prodev Recommendation unit also refreshes the Recommendation reads (T19 extension, BR14b,
// BR22): the WO upsert and discard and the corrections change its content and fingerprint; a create, a delete, and a
// finish add or remove the Sheet row of an open Projection; an update and a delete can move member items to Trash.
// The run and the forecast adjust write the Projection forecast only, so they keep `useInvalidateProdev`.
function useInvalidateProdevUnit() {
    const qc = useQueryClient();
    const invalidateProdev = useInvalidateProdev();
    return useCallback(() => {
        invalidateProdev();
        void invalidateRecommendationQueries(qc);
    }, [qc, invalidateProdev]);
}

/* ─── WRITE HOOKS ──────────────────────────────────────────────────────────── */

export function useFormProdevProjection() {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateProdevUnit();

    const create = useMutation<ResponseProdevProjectionDTO, ApiClientError, RequestProdevProjectionDTO>({
        mutationKey: [PRODEV_KEY, "create"],
        mutationFn: (body) => projectionService.create(body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Proyeksi berhasil dibuat" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseProdevProjectionDTO,
        ApiClientError,
        { id: string; body: RequestUpdateProdevProjectionDTO }
    >({
        mutationKey: [PRODEV_KEY, "update"],
        mutationFn: ({ id, body }) => projectionService.update(id, body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Proyeksi berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

type UpsertBody = Omit<RequestProdevWorkOrderUpsertDTO, "idempotency_key">;

/**
 * Upsert of draft Work Orders. One `idempotency_key` per dialog open (S11): a retry of the same
 * payload reuses it; a changed payload and a success start a new one (FS10).
 */
export function useFormProdevWorkOrder(open?: boolean) {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateProdevUnit();
    const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
    const prevOpenRef = useRef<boolean | undefined>(open);
    const lastPayloadKeyRef = useRef<string | null>(null);

    const resetIdempotencyKey = useCallback(() => {
        setIdempotencyKey(crypto.randomUUID());
        lastPayloadKeyRef.current = null;
    }, []);

    useEffect(() => {
        if (open && !prevOpenRef.current) resetIdempotencyKey();
        prevOpenRef.current = open;
    }, [open, resetIdempotencyKey]);

    const mutation = useMutation<
        ResponseProdevWorkOrderUpsertDTO,
        ApiClientError,
        { id: string; body: UpsertBody }
    >({
        mutationKey: [PRODEV_KEY, "work-order-upsert"],
        mutationFn: ({ id, body }) => {
            const payloadKey = JSON.stringify({ id, body });
            let activeKey = idempotencyKey;
            if (lastPayloadKeyRef.current !== null && lastPayloadKeyRef.current !== payloadKey) {
                activeKey = crypto.randomUUID();
                setIdempotencyKey(activeKey);
            }
            lastPayloadKeyRef.current = payloadKey;
            return projectionService.upsertWorkOrders(id, { ...body, idempotency_key: activeKey });
        },
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Draft Work Order berhasil disimpan" });
            resetIdempotencyKey();
            invalidate();
        },
    });

    return { ...mutation, idempotencyKey };
}

/* ─── ACTION HOOKS ─────────────────────────────────────────────────────────── */

export function useActionProdevProjection() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateProdev();
    const invalidateUnit = useInvalidateProdevUnit();

    const remove = useMutation<ResponseProdevProjectionDeleteDTO, ApiClientError, string>({
        mutationKey: [PRODEV_KEY, "delete"],
        mutationFn: (id) => projectionService.remove(id),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Proyeksi berhasil dihapus" });
            invalidateUnit();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus proyeksi" }),
    });

    // The run, adjust, correction, discard, and finish callers handle 409 themselves
    // (toast and reload), so these actions report no error here.
    const run = useMutation<ResponseProdevRunDTO, ApiClientError, { id: string; body: RequestProdevRunDTO }>({
        mutationKey: [PRODEV_KEY, "run"],
        mutationFn: ({ id, body }) => projectionService.run(id, body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Forecast berhasil dijalankan" });
            invalidate();
        },
    });

    const adjustForecast = useMutation<
        ResponseProdevForecastDTO,
        ApiClientError,
        { id: string; body: RequestProdevForecastAdjustDTO }
    >({
        mutationKey: [PRODEV_KEY, "adjust-forecast"],
        mutationFn: ({ id, body }) => projectionService.adjustForecast(id, body),
        onSuccess: invalidate,
    });

    const saveCorrections = useMutation<
        ResponseProdevCorrectionsDTO,
        ApiClientError,
        { id: string; body: RequestProdevCorrectionsDTO }
    >({
        mutationKey: [PRODEV_KEY, "corrections"],
        mutationFn: ({ id, body }) => projectionService.saveCorrections(id, body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Koreksi berhasil disimpan" });
            invalidateUnit();
        },
    });

    const discardWorkOrders = useMutation<
        ResponseProdevWorkOrderDiscardDTO,
        ApiClientError,
        { id: string; body: RequestProdevWorkOrderDiscardDTO }
    >({
        mutationKey: [PRODEV_KEY, "work-order-discard"],
        mutationFn: ({ id, body }) => projectionService.discardWorkOrders(id, body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Draft Work Order berhasil dibuang" });
            invalidateUnit();
        },
    });

    const finish = useMutation<ResponseProdevFinishDTO, ApiClientError, string>({
        mutationKey: [PRODEV_KEY, "finish"],
        mutationFn: (id) => projectionService.finish(id),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Proyeksi selesai" });
            invalidateUnit();
        },
    });

    return { remove, run, adjustForecast, saveCorrections, discardWorkOrders, finish };
}
