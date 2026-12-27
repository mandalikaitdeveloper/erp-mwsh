import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import type { StockDomainDTO, StockOpnameStatusDTO } from "@erp/shared";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import {
    QueryStockOpnameItemSchema,
    type QueryStockOpnameCorrectionDTO,
    type QueryStockOpnameItemOptionDTO,
    type RequestAddStockOpnameItemDTO,
    type RequestStockOpnameCorrectionsDTO,
    type ResponseAddStockOpnameItemDTO,
    type ResponseStockOpnameCorrectionsDTO,
    QueryStockOpnameSchema,
    type QueryStockOpnameDTO,
    type QueryStockOpnameItemDTO,
    type RequestCancelStockOpnameDTO,
    type RequestCreateStockOpnameDTO,
    type RequestReturnStockOpnameDTO,
    type RequestSaveStockOpnameCountsDTO,
    type RequestStockOpnameToleranceDTO,
    type RequestUpdateStockOpnameDTO,
    type ResponsePostStockOpnameDTO,
    type ResponseStockOpnameCountsPreviewDTO,
    type ResponseStockOpnameDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/stock/tab/tab.queries";
import { warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { warehouseMyTasksKeys } from "@/features/warehouse/my-tasks/my-tasks.queries";
import { STOCK_OPNAME_KEY, STOCK_OPNAME_LIST_TAKE, stockOpnameQueries } from "./stock-opname.queries";
import * as stockOpnameService from "./stock-opname.service";
import { WAREHOUSE_KEY, WAREHOUSE_STOCK_KEY } from "../warehouse.queries";

const LIST_ROUTE_ID = "/(application)/warehouse/stock-opname/";
const LIST_ROUTE_PATH = "/warehouse/stock-opname/";
const DETAIL_ROUTE_ID = "/(application)/warehouse/stock-opname/$slug/";
const DETAIL_ROUTE_PATH = "/warehouse/stock-opname/$slug/";

// Shared FS10 idempotency lifecycle: one UUID per dialog open, reused on identical retry,
// rotated when the payload changes, and reset after success.
function useIdempotencyKey(open?: boolean) {
    const [key, setKey] = useState<string>(() => crypto.randomUUID());
    const keyRef = useRef<string>(key);
    const prevOpenRef = useRef<boolean | undefined>(open);
    const lastPayloadRef = useRef<string | null>(null);

    const resetKey = useCallback(() => {
        const next = crypto.randomUUID();
        keyRef.current = next;
        setKey(next);
        lastPayloadRef.current = null;
        return next;
    }, []);

    useEffect(() => {
        if (open && !prevOpenRef.current) {
            resetKey();
        }
        prevOpenRef.current = open;
    }, [open, resetKey]);

    const resolveKey = useCallback((payloadWithoutKey: unknown, callerKey?: string) => {
        const serialized = JSON.stringify(payloadWithoutKey);
        let activeKey = callerKey || keyRef.current;
        if (lastPayloadRef.current !== null && lastPayloadRef.current !== serialized) {
            activeKey = crypto.randomUUID();
            keyRef.current = activeKey;
            setKey(activeKey);
        }
        lastPayloadRef.current = serialized;
        return activeKey;
    }, []);

    return { key, resetKey, resolveKey };
}

// 1. READ — combined list + detail gated with skipToken (FD10)
export function useStockOpname(params?: Partial<QueryStockOpnameDTO>, slug?: string) {
    const listActive = params !== undefined && !slug;
    const detailActive = Boolean(slug) && params === undefined;

    const listQuery = useQuery({
        queryKey: stockOpnameQueries.list(params ?? {}).queryKey,
        queryFn: listActive ? stockOpnameQueries.list(params ?? {}).queryFn : skipToken,
        staleTime: stockOpnameQueries.list(params ?? {}).staleTime,
    });

    const detailQuery = useQuery({
        queryKey: stockOpnameQueries.detail(slug ?? "").queryKey,
        queryFn: detailActive && slug ? stockOpnameQueries.detail(slug).queryFn : skipToken,
        staleTime: stockOpnameQueries.detail(slug ?? "").staleTime,
    });

    return {
        opnames: listQuery.data,
        opname: detailQuery.data,
        isLoading: listQuery.isLoading || detailQuery.isLoading,
        isError: listQuery.isError || detailQuery.isError,
        isFetching: listQuery.isFetching || detailQuery.isFetching,
        error: listQuery.error ?? detailQuery.error,
        refetch: async () => {
            if (listActive) await listQuery.refetch();
            if (detailActive) await detailQuery.refetch();
        },
    };
}

export function useStockOpnameQuery(params: Partial<QueryStockOpnameDTO>) {
    const q = useStockOpname(params);
    return {
        data: q.opnames?.items ?? [],
        meta: q.opnames,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        error: q.error,
        refetch: q.refetch,
    };
}

export function useStockOpnameItems(
    slug: string,
    params: Omit<Partial<QueryStockOpnameItemDTO>, "page" | "take"> = {},
    options?: { enabled?: boolean; counting?: boolean },
) {
    const active = Boolean(slug) && options?.enabled !== false;
    const baseOpts = stockOpnameQueries.items(slug, params, {
        staleTime: options?.counting ? 0 : 30_000,
    });
    const query = useInfiniteQuery({
        ...baseOpts,
        queryFn: active ? baseOpts.queryFn : skipToken,
    });

    const items = useMemo(
        () => query.data?.pages.flatMap((page) => page.items) ?? [],
        [query.data],
    );
    const total = query.data?.pages[0]?.total ?? 0;
    const loadedPages = query.data?.pages.length ?? 0;

    return {
        items,
        total,
        loadedPages,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        fetchNextPage: query.fetchNextPage,
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        isError: query.isError,
        error: query.error,
        refetch: async () => {
            if (active) await query.refetch();
        },
    };
}

// Approve dialog list: every extreme item, all pages kept (BR32, N4).
export function useStockOpnameExtremeItems(slug: string, options?: { enabled?: boolean }) {
    const active = Boolean(slug) && options?.enabled !== false;
    const baseOpts = stockOpnameQueries.extremeItems(slug);
    const query = useInfiniteQuery({
        ...baseOpts,
        queryFn: active ? baseOpts.queryFn : skipToken,
    });

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);

    return {
        items,
        total: query.data?.pages[0]?.total ?? 0,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        fetchNextPage: query.fetchNextPage,
        isLoading: query.isLoading,
        isError: query.isError,
        error: query.error,
    };
}

export function useStockOpnamePicOptions(warehouseSlug: string, search?: string) {
    const active = warehouseSlug.trim().length > 0;
    const opts = stockOpnameQueries.picOptions({ warehouse: warehouseSlug, search });
    return useQuery({
        queryKey: opts.queryKey,
        queryFn: active ? opts.queryFn : skipToken,
        staleTime: opts.staleTime,
    });
}

// 2. WRITE — warehouse tolerance. Plan create and edit are outcome hooks (FS12) below.
export function useFormStockOpnameTolerance() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const update = useMutation<
        ResponseWarehouseDTO,
        ApiClientError,
        { warehouseSlug: string; body: RequestStockOpnameToleranceDTO }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "tolerance"],
        mutationFn: ({ warehouseSlug, body }) => stockOpnameService.updateTolerance(warehouseSlug, body),
        onSuccess: () => {
            setNotif({ title: "Toleransi SO", message: "Toleransi SO diperbarui" });
            void Promise.all([
                qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" }),
                qc.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" }),
                qc.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }),
            ]);
        },
    });

    return { update };
}

// 3. ACTION — lifecycle transitions, counts, CSV, decisions (FS10 for post and approve)
export function useActionStockOpname(options?: { postOpen?: boolean; approveOpen?: boolean }) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const postKey = useIdempotencyKey(options?.postOpen);
    const approveKey = useIdempotencyKey(options?.approveOpen);

    const invalidateOpname = () =>
        Promise.all([
            qc.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" }),
            qc.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }),
        ]);
    const invalidateAfterPost = () =>
        Promise.all([
            qc.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" }),
            qc.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }),
            qc.invalidateQueries({ queryKey: [WAREHOUSE_STOCK_KEY], type: "all" }),
            qc.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }),
            qc.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }),
            qc.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" }),
        ]);

    const start = useMutation<ResponseStockOpnameDTO, ApiClientError, string>({
        mutationKey: [STOCK_OPNAME_KEY, "start"],
        mutationFn: (slug) => stockOpnameService.start(slug),
        onSuccess: (data) => {
            void qc.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" });
            void qc.invalidateQueries({ queryKey: warehouseQueries.detail(data.warehouse.slug).queryKey, type: "all" });
            setNotif({ title: "Stock Opname", message: "Stock opname dimulai" });
            void invalidateOpname();
        },
    });

    const saveCounts = useMutation<
        ResponseStockOpnameDTO,
        ApiClientError,
        { slug: string; body: RequestSaveStockOpnameCountsDTO }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "save-counts"],
        mutationFn: ({ slug, body }) => stockOpnameService.saveCounts(slug, body),
        onSuccess: () => {
            setNotif({ title: "Stock Opname", message: "Hitungan disimpan" });
            void invalidateOpname();
        },
    });

    const downloadTemplate = useMutation<Blob, ApiClientError, string>({
        mutationKey: [STOCK_OPNAME_KEY, "download-template"],
        mutationFn: (slug) => stockOpnameService.downloadTemplate(slug),
    });

    const previewCounts = useMutation<
        ResponseStockOpnameCountsPreviewDTO,
        ApiClientError,
        { slug: string; file: File }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "preview-counts"],
        mutationFn: ({ slug, file }) => stockOpnameService.previewCounts(slug, file),
    });

    const finish = useMutation<ResponseStockOpnameDTO, ApiClientError, string>({
        mutationKey: [STOCK_OPNAME_KEY, "finish"],
        mutationFn: (slug) => stockOpnameService.finish(slug),
        onSuccess: () => {
            setNotif({ title: "Stock Opname", message: "Hitung selesai" });
            void invalidateOpname();
        },
    });

    const post = useMutation<
        ResponsePostStockOpnameDTO,
        ApiClientError,
        { slug: string; idempotency_key?: string }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "post"],
        mutationFn: ({ slug, idempotency_key }) => {
            const activeKey = postKey.resolveKey({ slug }, idempotency_key);
            return stockOpnameService.post(slug, { idempotency_key: activeKey });
        },
        onSuccess: () => {
            setNotif({ title: "Stock Opname", message: "Stock opname diposting" });
            postKey.resetKey();
            void invalidateAfterPost();
        },
    });

    const approve = useMutation<
        ResponsePostStockOpnameDTO,
        ApiClientError,
        { slug: string; idempotency_key?: string; extreme_confirmed_count?: number }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "approve"],
        mutationFn: ({ slug, idempotency_key, extreme_confirmed_count }) => {
            const activeKey = approveKey.resolveKey({ slug, extreme_confirmed_count }, idempotency_key);
            return stockOpnameService.approve(slug, {
                idempotency_key: activeKey,
                ...(extreme_confirmed_count === undefined ? {} : { extreme_confirmed_count }),
            });
        },
        onSuccess: () => {
            setNotif({ title: "Stock Opname", message: "Stock opname disetujui dan diposting" });
            approveKey.resetKey();
            void invalidateAfterPost();
        },
        // The server count of extreme items differs from the confirmed one: reload the summary, the items, and the list (AC49).
        onError: (error) => {
            if (apiErrorCode(error) === "STOCK_OPNAME_EXTREME_UNCONFIRMED") void invalidateOpname();
        },
    });

    const returnOpname = useMutation<
        ResponseStockOpnameDTO,
        ApiClientError,
        { slug: string; body: RequestReturnStockOpnameDTO }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "return"],
        mutationFn: ({ slug, body }) => stockOpnameService.returnOpname(slug, body),
        onSuccess: () => {
            setNotif({ title: "Stock Opname", message: "Stock opname dikembalikan" });
            void invalidateOpname();
        },
    });

    const cancel = useMutation<
        ResponseStockOpnameDTO,
        ApiClientError,
        { slug: string; body: RequestCancelStockOpnameDTO }
    >({
        mutationKey: [STOCK_OPNAME_KEY, "cancel"],
        mutationFn: ({ slug, body }) => stockOpnameService.cancel(slug, body),
        onSuccess: (data) => {
            void qc.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" });
            void qc.invalidateQueries({ queryKey: warehouseQueries.detail(data.warehouse.slug).queryKey, type: "all" });
            setNotif({ title: "Stock Opname", message: "Stock opname dibatalkan" });
            void invalidateOpname();
        },
    });

    return {
        start,
        saveCounts,
        downloadTemplate,
        previewCounts,
        finish,
        post,
        approve,
        returnOpname,
        cancel,
        postIdempotencyKey: postKey.key,
        resetPostIdempotencyKey: postKey.resetKey,
        approveIdempotencyKey: approveKey.key,
        resetApproveIdempotencyKey: approveKey.resetKey,
    };
}

// 4. TABLE STATE — list page, URL-based (FD04)
export function useStockOpnameTableState() {
    const navigate = useNavigate({ from: LIST_ROUTE_PATH });
    const search = QueryStockOpnameSchema.parse(useSearch({ from: LIST_ROUTE_ID }));

    const patch = useCallback(
        (next: Partial<QueryStockOpnameDTO>) =>
            navigate({
                from: LIST_ROUTE_PATH,
                search: (prev: QueryStockOpnameDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value.trim() || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(
        search.search ?? "",
        commitSearch,
    );

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";

    const onSort = useCallback(
        (key: QueryStockOpnameDTO["sortBy"]) => {
            void patch({
                sortBy: key,
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = useCallback(() => {
        setSearchInput("");
        void patch({
            search: undefined,
            warehouse: undefined,
            status: undefined,
            stock_period: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    }, [patch, setSearchInput]);

    const queryParams = useMemo<QueryStockOpnameDTO>(
        () => ({
            search: search.search ?? undefined,
            warehouse: search.warehouse ?? undefined,
            status: search.status ?? undefined,
            stock_period: search.stock_period ?? undefined,
            view: search.view ?? undefined,
            page: search.page ?? 1,
            take: search.take ?? STOCK_OPNAME_LIST_TAKE,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    const hasActiveFilters = Boolean(
        searchInput.trim() || search.warehouse || search.status || search.stock_period,
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        warehouse: search.warehouse,
        setWarehouse: (warehouse: string | undefined) => void patch({ warehouse, page: 1 }),
        status: search.status,
        setStatus: (status: StockOpnameStatusDTO | undefined) => void patch({ status, page: 1 }),
        stockPeriod: search.stock_period,
        setStockPeriod: (stock_period: string | undefined) => void patch({ stock_period, page: 1 }),
        // AC26, N7: the tab sets view=my_tasks; "Semua" passes undefined and removes it from the URL.
        view: search.view,
        setView: (view: QueryStockOpnameDTO["view"]) => void patch({ view, page: 1 }),
        sortBy,
        sortOrder,
        onSort,
        setPage: (page: number) => void patch({ page }),
        setPageSize: (take: number) => void patch({ take, page: 1 }),
        resetFilters,
        hasActiveFilters,
        queryParams,
    };
}

// 5. TABLE STATE — detail item table, URL-based filters and sort (Mode 3 infinite + virtual: no page in URL, FD04)
export function useStockOpnameItemTableState(slug: string, domain?: StockDomainDTO) {
    const navigate = useNavigate({ from: DETAIL_ROUTE_PATH });
    const search = QueryStockOpnameItemSchema.parse(useSearch({ from: DETAIL_ROUTE_ID }));

    const patch = useCallback(
        (next: Partial<Omit<QueryStockOpnameItemDTO, "page" | "take">>) =>
            navigate({
                from: DETAIL_ROUTE_PATH,
                params: { slug },
                search: (prev: QueryStockOpnameItemDTO) => ({
                    ...prev,
                    ...next,
                    page: 1,
                }),
            }),
        [navigate, slug],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value.trim() || undefined });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(
        search.search ?? "",
        commitSearch,
    );

    const defaultSort = domain === "ITEM" ? "group" : "code";
    const sortBy = search.sortBy ?? defaultSort;
    const sortOrder = search.sortOrder ?? "asc";

    const onSort = useCallback(
        (key: QueryStockOpnameItemDTO["sortBy"]) => {
            void patch({
                sortBy: key,
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = useCallback(() => {
        setSearchInput("");
        void patch({
            search: undefined,
            outside_only: false,
            uncounted_only: false,
            extreme_only: false,
            sortBy: defaultSort,
            sortOrder: "asc",
        });
    }, [patch, setSearchInput, defaultSort]);

    const queryParams = useMemo<Omit<QueryStockOpnameItemDTO, "page" | "take">>(
        () => ({
            search: search.search ?? undefined,
            outside_only: search.outside_only ?? false,
            uncounted_only: search.uncounted_only ?? false,
            extreme_only: search.extreme_only ?? false,
            sortBy,
            sortOrder,
        }),
        [search.search, search.outside_only, search.uncounted_only, search.extreme_only, sortBy, sortOrder],
    );

    const hasActiveFilters = Boolean(searchInput.trim() || search.outside_only || search.uncounted_only || search.extreme_only);

    return {
        search: searchInput,
        setSearch: setSearchInput,
        outsideOnly: search.outside_only ?? false,
        setOutsideOnly: (outside_only: boolean) => void patch({ outside_only }),
        uncountedOnly: search.uncounted_only ?? false,
        setUncountedOnly: (uncounted_only: boolean) => void patch({ uncounted_only }),
        extremeOnly: search.extreme_only ?? false,
        setExtremeOnly: (extreme_only: boolean) => void patch({ extreme_only }),
        sortBy,
        sortOrder,
        onSort,
        resetFilters,
        hasActiveFilters,
        queryParams,
    };
}

export function useStockOpnameItemOptions(slug: string, params: Partial<QueryStockOpnameItemOptionDTO> = {}) {
    const options = stockOpnameQueries.itemOptions(slug, params);
    return useQuery({ ...options, queryFn: slug ? options.queryFn : skipToken });
}

export function useStockOpnameCorrections(slug: string, params: Partial<QueryStockOpnameCorrectionDTO> = {}) {
    const options = stockOpnameQueries.corrections(slug, params);
    return useQuery({ ...options, queryFn: slug ? options.queryFn : skipToken });
}

type PlanCreateAttempt = Omit<RequestCreateStockOpnameDTO, "idempotency_key">;
type PlanUpdateAttempt = RequestUpdateStockOpnameDTO;
type AddAttempt = Omit<RequestAddStockOpnameItemDTO, "idempotency_key">;
type CorrectionAttempt = Omit<RequestStockOpnameCorrectionsDTO, "idempotency_key">;
type ReturnedSaveAttempt = Omit<Extract<RequestSaveStockOpnameCountsDTO, { items: { line_id: string }[] }>, "idempotency_key">;

export type StockOpnamePlanCreateSlot = CommandAttemptSlot<PlanCreateAttempt, string | null, string>;
export type StockOpnamePlanUpdateSlot = CommandAttemptSlot<PlanUpdateAttempt, string | null, string>;
export type StockOpnameAddSlot = CommandAttemptSlot<AddAttempt, string | null, string>;
export type StockOpnameCorrectionSlot = CommandAttemptSlot<CorrectionAttempt, string | null, string>;
export type StockOpnameReturnedSaveSlot = CommandAttemptSlot<ReturnedSaveAttempt, string | null, string>;

/**
 * One attempt slot per write command (FS12). The detail page calls this once and passes each slot to every surface that
 * sends the command, so an uncertain attempt outlives the dialog or bar that started it and no command has two slots.
 */
export function useStockOpnameCommandSlots() {
    const add = useCommandAttemptSlot<AddAttempt, string | null, string>();
    const correction = useCommandAttemptSlot<CorrectionAttempt, string | null, string>();
    const returnedSave = useCommandAttemptSlot<ReturnedSaveAttempt, string | null, string>();
    return { add, correction, returnedSave };
}

const refreshAfterItemCommand = (client: QueryClient) => {
    void client.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
    void client.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" });
};

// Create has no record to name its target, so its attempt carries this fixed target.
const PLAN_CREATE_TARGET = "plan-create";
// Codes that plan.service `create` raises after its idempotency replay check and before any write (WAREHOUSE_INVALID,
// PJ_INVALID): a resend that gets one proves the first send did not commit. A 404, 429, and the generic 422
// VALIDATION_ERROR stay uncertain (L305).
const PLAN_CREATE_POST_REPLAY_CODES = ["STOCK_OPNAME_WAREHOUSE_INVALID", "STOCK_OPNAME_PIC_INVALID"] as const;

export function useActionCreateStockOpnamePlan(suppliedSlot?: StockOpnamePlanCreateSlot) {
    const localSlot = useCommandAttemptSlot<PlanCreateAttempt, string | null, string>();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const client = useQueryClient();
    return useCommandOutcome<PlanCreateAttempt, ResponseStockOpnameDTO, string | null, string>({
        slot: suppliedSlot ?? localSlot, target: PLAN_CREATE_TARGET,
        readIdentity: () => store.get(currentUserAtom)?.id ?? null,
        ownsAttempt: (attempt) => attempt.target === PLAN_CREATE_TARGET,
        postReplayCodes: PLAN_CREATE_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => stockOpnameService.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit: () => refreshAfterItemCommand(client),
    });
}

export function useActionUpdateStockOpnamePlan(slug: string, suppliedSlot?: StockOpnamePlanUpdateSlot) {
    const localSlot = useCommandAttemptSlot<PlanUpdateAttempt, string | null, string>();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const client = useQueryClient();
    return useCommandOutcome<PlanUpdateAttempt, ResponseStockOpnameDTO, string | null, string>({
        slot: suppliedSlot ?? localSlot, target: slug,
        readIdentity: () => store.get(currentUserAtom)?.id ?? null,
        ownsAttempt: (attempt) => attempt.target === slug,
        // The edit is a keyless PUT with no replay (plan.service `update`): a 409 or 422 on the resend does not prove the
        // first PUT was not saved. No post-replay codes, so an uncertain edit stays uncertain until "Periksa Data".
        // The edit contract has no idempotency key; the key only names the attempt in the slot.
        execute: (body, _key, isCurrent, target) => stockOpnameService.update(target, body, isCurrent),
        onCommit: () => refreshAfterItemCommand(client),
        refreshQueryKeys: () => [stockOpnameQueries.detail(slug).queryKey],
    });
}

export function useActionAddStockOpnameItem(slug: string, suppliedSlot?: StockOpnameAddSlot) {
    const localSlot = useCommandAttemptSlot<AddAttempt, string | null, string>();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const client = useQueryClient();
    return useCommandOutcome<AddAttempt, ResponseAddStockOpnameItemDTO, string | null, string>({
        slot: suppliedSlot ?? localSlot, target: slug,
        readIdentity: () => store.get(currentUserAtom)?.id ?? null,
        ownsAttempt: (attempt) => attempt.target === slug,
        execute: (body, key, isCurrent, target) => stockOpnameService.addItem(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit: () => refreshAfterItemCommand(client),
        refreshQueryKeys: () => [stockOpnameQueries.detail(slug).queryKey],
    });
}

export function useActionCorrectStockOpnameCounts(slug: string, suppliedSlot?: StockOpnameCorrectionSlot) {
    const localSlot = useCommandAttemptSlot<CorrectionAttempt, string | null, string>();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const client = useQueryClient();
    return useCommandOutcome<CorrectionAttempt, ResponseStockOpnameCorrectionsDTO, string | null, string>({
        slot: suppliedSlot ?? localSlot, target: slug,
        readIdentity: () => store.get(currentUserAtom)?.id ?? null,
        ownsAttempt: (attempt) => attempt.target === slug,
        execute: (body, key, isCurrent, target) => stockOpnameService.correctCounts(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit: () => refreshAfterItemCommand(client),
        refreshQueryKeys: () => [stockOpnameQueries.detail(slug).queryKey],
    });
}

export function useActionSaveReturnedStockOpnameCounts(slug: string, suppliedSlot?: StockOpnameReturnedSaveSlot) {
    const localSlot = useCommandAttemptSlot<ReturnedSaveAttempt, string | null, string>();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const client = useQueryClient();
    return useCommandOutcome<ReturnedSaveAttempt, ResponseStockOpnameDTO, string | null, string>({
        slot: suppliedSlot ?? localSlot, target: slug,
        readIdentity: () => store.get(currentUserAtom)?.id ?? null,
        ownsAttempt: (attempt) => attempt.target === slug,
        execute: (body, key, isCurrent, target) => stockOpnameService.saveCounts(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit: () => refreshAfterItemCommand(client),
        refreshQueryKeys: () => [stockOpnameQueries.detail(slug).queryKey],
    });
}
