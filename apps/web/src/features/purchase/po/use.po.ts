import type {
    RequestPurchaseOrderTermDocumentDTO,
    RequestPurchaseOrderTermDocumentDeleteDTO,
    ResponsePurchaseOrderTermDocumentDTO,
    ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { skipToken, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { ResponsePurchaseOrderProdevSourceDTO } from "@erp/shared/purchase/po/po-prodev-source.schema";
import type { QueryPurchaseOrderItemOptionsDTO } from "@erp/shared/purchase/po/item-options.schema";
import { useAtomValue, useStore } from "jotai";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import {
    PURCHASE_ORDER_ERROR_CODE,
    type QueryPurchaseOrderDTO,
    type QueryPurchaseOrderLineDTO,
    type RequestPurchaseOrderDTO,
    type RequestPurchaseOrderFinancialsDTO,
    type RequestPurchaseOrderPaymentCancelDTO,
    type RequestPurchaseOrderPaymentCreateDTO,
    type ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderCorrectionDTO, RequestPurchaseOrderSubmitDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { PurchaseOrderPaymentStatusDTO } from "@erp/shared/enums";
import type { RequestPurchaseApprovalPolicyDTO, ResponsePurchaseApprovalPolicyDTO } from "@erp/shared/purchase/po/settings.schema";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { purchaseOrderCommandIdentity } from "./use.po-command";
import { isApprovalPolicyConflict } from "./po-approval-policy";
import { isPoNumberTakenError } from "./po-amend-payload";
import { poQueries, purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";
import type { PaginatedResponse } from "@erp/shared";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "./candidates/candidates.queries";
import { useDebounce } from "@/shared/hooks";
import { currentUserAtom } from "@/features/auth/auth.store";
import { readPurchaseOrderViewMode, writePurchaseOrderViewMode, type PurchaseOrderViewMode } from "./po-view-mode";

type DeleteDraftResult = { deleted_slug: string; matched_version: number };
type DeleteDraftVariables = { slug: string; expected_version: number; reason?: string | null; identity?: string; onSend?: () => void };

/** The identity of a delete changed before its request left: nothing went out (P2-R1-F5). */
export class PoDeleteIdentityChangedError extends Error {
    constructor() {
        super("The identity that confirmed the delete is not the current one.");
        this.name = "PoDeleteIdentityChangedError";
    }
}

/**
 * `exceptDetailSlug`: a PO that the server no longer has keeps its cached detail. A refetch of it answers 404, and the
 * detail page would replace the open dialog with its load error.
 */
const invalidatePurchaseAndForecast = async (queryClient: ReturnType<typeof useQueryClient>, exceptDetailSlug?: string): Promise<void> => {
    const keptDetailKey = exceptDetailSlug === undefined ? null : purchasePoKeys.detail(exceptDetailSlug);
    await Promise.all([
        queryClient.invalidateQueries({
            queryKey: purchasePoKeys.all,
            type: "all",
            ...(keptDetailKey === null ? {} : { predicate: (query: { queryKey: readonly unknown[] }) => !keptDetailKey.every((part, index) => query.queryKey[index] === part) }),
        }),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: [...forecastRmKeys.all, "workorders"], type: "all" }),
        // A PO write changes a blocker, the totals, or the history of a Recommendation unit (BR16, BR22).
        invalidateRecommendationReads(queryClient),
    ]);
};

/** Read the policy again, also when no screen observes it now: a stale revision must never be sent twice. */
const refreshApprovalPolicy = (queryClient: ReturnType<typeof useQueryClient>): Promise<unknown> =>
    queryClient.query(poQueries.approvalPolicy()).catch(() => undefined);

/**
 * One idempotency key per dialog open for submit and approve (FS10, AC18). `keyFor(payloadId)` returns the same key
 * for a retry of the same payload (also after a network error) and a new key when the payload changes;
 * `reset` renews it after a success; opening the dialog again renews it too.
 */
export function useDecisionIdempotencyKey(open: boolean) {
    const keyRef = useRef<string>(crypto.randomUUID());
    const payloadRef = useRef<string | null>(null);
    const reset = useCallback(() => {
        keyRef.current = crypto.randomUUID();
        payloadRef.current = null;
    }, []);
    useEffect(() => {
        if (open) reset();
    }, [open, reset]);
    const keyFor = useCallback((payloadId: string): string => {
        if (payloadRef.current !== null && payloadRef.current !== payloadId) keyRef.current = crypto.randomUUID();
        payloadRef.current = payloadId;
        return keyRef.current;
    }, []);
    return { keyFor, reset };
}

/* ─── READ ──────────────────────────────────────────────────────────────── */

/**
 * Server flag `po_approval_enabled`. `poApprovalEnabled` falls back to `true` (approval on) for display only.
 * `isReady` is true once the server answered: an action that depends on the mode (submit or publish) must wait for it.
 * `enabled` is the caller's purchase read permission, so a user without it never calls the route.
 */
export function usePurchaseSettings(enabled: boolean) {
    const query = useQuery({ ...poQueries.settings(), enabled });
    return {
        poApprovalEnabled: query.data?.po_approval_enabled ?? true,
        isReady: query.data !== undefined,
        isLoading: query.isLoading,
        isError: query.isError,
        refetch: query.refetch,
    };
}

/**
 * Saved approval policy with its revision. The revision goes back with a submit or a settings write.
 * `policy` stays `undefined` while loading and after an error: an unknown mode is never guessed.
 */
export function usePurchaseApprovalPolicy(enabled: boolean) {
    const query = useQuery({ ...poQueries.approvalPolicy(), enabled });
    return {
        policy: query.data,
        isReady: query.data !== undefined,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}

/**
 * Number of POs waiting for a decision, for the sidebar inbox. Runs only for a user who can approve.
 * `count` is `null` until a successful answer: loading and error are not a zero count.
 */
export function usePendingApprovalCount(enabled: boolean) {
    const query = useQuery({ ...poQueries.approvals({ page: 1, take: 1 }), enabled, staleTime: 60_000 });
    return { count: query.data?.total ?? null, status: query.status };
}

/** Combined list + detail read with skipToken gating per frontend-api-client. */
export function usePurchaseOrder(query?: QueryPurchaseOrderDTO, slug?: string | null) {
    const listActive = query !== undefined && !slug;
    const detailActive = Boolean(slug);
    const list = useQuery({
        queryKey: poQueries.list(query ?? {}).queryKey,
        queryFn: listActive ? poQueries.list(query ?? {}).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: poQueries.detail(slug ?? "").queryKey,
        queryFn: detailActive ? poQueries.detail(slug!).queryFn : skipToken,
    });
    return {
        data: listActive ? list.data : detail.data,
        list: list.data,
        detail: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (listActive) await list.refetch();
            if (detailActive) await detail.refetch();
        },
    };
}

/** Infinite scroll queries for Per PO list (AC4). */
export function usePurchaseOrderInfinite(query: Omit<QueryPurchaseOrderDTO, "page" | "take"> = {}) {
    return useInfiniteQuery(poQueries.feed(query));
}

/** Infinite scroll queries for Per Item list (AC4). */
export function usePurchaseOrderLinesInfinite(query: Omit<QueryPurchaseOrderLineDTO, "page" | "take">) {
    return useInfiniteQuery(poQueries.linesFeed(query));
}

/**
 * The item options of the PO line picker (BR1, BR6, BR12). It stays idle until a supplier is chosen. The search is
 * debounced by the caller; this hook sends what it gets.
 */
export function usePurchaseOrderItemOptions({ supplierSlug, search, take, enabled = true }: {
    supplierSlug: string | undefined;
    search?: string;
    take?: number;
    enabled?: boolean;
}) {
    const query: QueryPurchaseOrderItemOptionsDTO = {
        supplier_slug: supplierSlug ?? "",
        take: take ?? 50,
        ...(search ? { search } : {}),
    };
    const options = poQueries.itemOptions(query);
    const result = useQuery({
        ...options,
        queryFn: enabled && supplierSlug ? options.queryFn : skipToken,
    });
    return {
        options: result.data?.items ?? [],
        isSuccess: result.isSuccess,
        isLoading: result.isLoading,
        isFetching: result.isFetching,
        isError: result.isError,
        error: result.error,
        refetch: result.refetch,
    };
}

/** Rows + pagination envelope for a PO list page. */
export function usePurchaseOrderQuery(query: QueryPurchaseOrderDTO) {
    const queryResult = useQuery(poQueries.list(query));
    return {
        data: queryResult.data?.items ?? [],
        meta: queryResult.data,
        isLoading: queryResult.isLoading,
        isError: queryResult.isError,
        isFetching: queryResult.isFetching,
        refetch: queryResult.refetch,
    };
}

export function usePurchaseOrderApprovalQuery(query: import("@erp/shared/purchase/po/po.schema").QueryPurchaseOrderApprovalDTO) {
    const queryResult = useQuery(poQueries.approvals(query));
    return {
        data: queryResult.data?.items ?? [],
        meta: queryResult.data,
        isLoading: queryResult.isLoading,
        isError: queryResult.isError,
        isFetching: queryResult.isFetching,
        refetch: queryResult.refetch,
    };
}


/** Lifecycle per-item rows + pagination envelope. Mounted only in the item view. */
export function usePurchaseOrderLinesQuery(query: QueryPurchaseOrderLineDTO) {
    const queryResult = useQuery(poQueries.lines(query));
    return {
        data: queryResult.data?.items ?? [],
        meta: queryResult.data,
        isLoading: queryResult.isLoading,
        isError: queryResult.isError,
        isFetching: queryResult.isFetching,
        refetch: queryResult.refetch,
    };
}

/** Per-user list view preference ("po" | "item"), persisted in localStorage. */
export function usePurchaseOrderViewMode(): readonly [PurchaseOrderViewMode, (mode: PurchaseOrderViewMode) => void] {
    const userId = useAtomValue(currentUserAtom)?.id ?? null;
    const [state, setState] = useState(() => ({ userId, mode: readPurchaseOrderViewMode(userId) }));
    if (state.userId !== userId) {
        // Another user signed in on this browser: adopt their stored preference.
        setState({ userId, mode: readPurchaseOrderViewMode(userId) });
    }
    const setMode = useCallback((mode: PurchaseOrderViewMode) => {
        writePurchaseOrderViewMode(userId, mode);
        setState({ userId, mode });
    }, [userId]);
    return [state.mode, setMode] as const;
}

/** Detail read, disabled when the PO is inactive. */
export function usePurchaseOrderApprovalPreview(slug: string, version: number, enabled: boolean) {
    return useQuery({ ...poQueries.approvalPreview(slug, version), enabled });
}

export function usePurchaseOrderDetail(slug: string | null) {
    const options = poQueries.detail(slug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: slug === null ? skipToken : options.queryFn,
    });
}

// The endpoint takes up to 100 slugs, but the slugs go in a GET URL. A chunk of 50 keeps the URL short for proxies.
const MAX_PRODEV_SOURCE_SLUGS = 50;

export type PurchaseOrderProdevProjection = ResponsePurchaseOrderProdevSourceDTO["items"][number]["projections"][number];

const combineProdevSources = (
    results: UseQueryResult<ResponsePurchaseOrderProdevSourceDTO>[],
): ReadonlyMap<string, readonly PurchaseOrderProdevProjection[]> =>
    new Map(results.flatMap((result) => result.data?.items ?? []).map((item) => [item.po_item_slug, item.projections]));

/**
 * The Prodev Projections behind PO lines, for the "Termasuk Prodev" label (BR11). One call per page of line
 * slugs, never one per row. A failed call leaves its lines without a label: the label is a note, not data
 * the PO screen needs.
 */
export function usePurchaseOrderProdevSources(pages: ReadonlyArray<readonly string[]>) {
    const chunks = pages.flatMap((page) =>
        Array.from({ length: Math.ceil(page.length / MAX_PRODEV_SOURCE_SLUGS) }, (_, index) =>
            page.slice(index * MAX_PRODEV_SOURCE_SLUGS, (index + 1) * MAX_PRODEV_SOURCE_SLUGS),
        ),
    );
    return useQueries({
        queries: chunks.map((slugs) => poQueries.prodevSources(slugs)),
        combine: combineProdevSources,
    });
}

/** Scope halaman daftar PO. UI-only — bukan bagian wire contract. */
export type PurchaseOrderListMode = "draft" | "lifecycle";

type LifecycleStatus = Extract<
    QueryPurchaseOrderDTO["status"],
    "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
>;

/** Lifecycle list query → strict line query (drops draft scope, pins the exact lifecycle status). */
export const toPurchaseOrderLineQuery = (
    query: QueryPurchaseOrderDTO,
    status: LifecycleStatus,
): QueryPurchaseOrderLineDTO => ({
    ...(query.search === undefined ? {} : { search: query.search }),
    status,
    ...(query.category === undefined ? {} : { category: query.category }),
    ...(query.supplier_slug === undefined ? {} : { supplier_slug: query.supplier_slug }),
    ...(query.item_id === undefined ? {} : { item_id: query.item_id }),
    ...(query.po_month === undefined ? {} : { po_month: query.po_month }),
    ...(query.po_year === undefined ? {} : { po_year: query.po_year }),
    ...(query.page === undefined ? {} : { page: query.page }),
    ...(query.take === undefined ? {} : { take: query.take }),
    ...(query.sort_by === undefined ? {} : { sort_by: query.sort_by }),
    ...(query.sort_order === undefined ? {} : { sort_order: query.sort_order }),
    ...(query.payment_status === undefined ? {} : { payment_status: query.payment_status }),
});

type PurchaseOrderTableStateBase = {
    search: string;
    setSearch: (value: string) => void;
    supplierSlug: string | undefined;
    setSupplierSlug: (slug: string | null) => void;
    // The route's `validateSearch` parses `po_month`/`po_year` into numbers
    // before this hook sees them, so table state uses their runtime shape.
    poMonth: number | undefined;
    poYear: number | undefined;
    // Derived from poMonth/poYear (both-or-neither) — the single source both
    // MonthPicker consumers (filters bar, candidates card) read from.
    period: { month: number; year: number } | undefined;
    setPoPeriod: (month: number | null, year: number | null) => void;
    applyFilters: (next: {
        supplierSlug?: string | null;
        poMonth?: number | null;
        poYear?: number | null;
        paymentStatus?: PurchaseOrderPaymentStatusDTO | null;
    }) => void;
    paymentStatus: PurchaseOrderPaymentStatusDTO | undefined;
    page: number;
    setPage: (page: number) => void;
    take: number;
    setTake: (take: number) => void;
};

export type PurchaseOrderTableState = PurchaseOrderTableStateBase & (
    | { mode: "draft"; queryParams: QueryPurchaseOrderDTO }
    | {
        mode: "lifecycle";
        status: LifecycleStatus;
        setStatus: (status: LifecycleStatus) => void;
        queryParams: QueryPurchaseOrderDTO & { status: LifecycleStatus };
    }
);

type PurchaseOrderTableStateParams =
    | {
        mode: "draft";
        searchValues: Partial<QueryPurchaseOrderDTO>;
        onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void;
    }
    | {
        mode: "lifecycle";
        searchValues: QueryPurchaseOrderDTO & { status: LifecycleStatus };
        onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void;
    };

type PurchaseOrderTablePatch = Partial<QueryPurchaseOrderDTO>;

type PurchaseOrderTableStateDraft = Extract<PurchaseOrderTableState, { mode: "draft" }>;
type PurchaseOrderTableStateLifecycle = Extract<PurchaseOrderTableState, { mode: "lifecycle" }>;

/**
 * URL-backed table state for the PO list. Callers bind `queryParams` to the
 * route search so debounced filters and pagination stay shareable.
 */
export function usePurchaseOrderTableState(params: PurchaseOrderTableStateParams & { mode: "draft" }): PurchaseOrderTableStateDraft;
export function usePurchaseOrderTableState(params: PurchaseOrderTableStateParams & { mode: "lifecycle" }): PurchaseOrderTableStateLifecycle;
export function usePurchaseOrderTableState(params: PurchaseOrderTableStateParams): PurchaseOrderTableState {
    const { searchValues, onPatch } = params;
    const page: number = Number(searchValues.page ?? 1);
    const take: number = Number(searchValues.take ?? 25);
    const [search, setSearch] = useState(searchValues.search ?? "");
    const debouncedSearch = useDebounce(search, 500);
    const lastCommittedSearch = useRef(searchValues.search);

    const patch = useCallback(
        (next: PurchaseOrderTablePatch) => onPatch({ ...next, page: 1 }),
        [onPatch],
    );

    useEffect(() => {
        const committedSearch = debouncedSearch || undefined;
        if (committedSearch !== lastCommittedSearch.current) {
            lastCommittedSearch.current = committedSearch;
            patch({ search: committedSearch });
        }
    }, [debouncedSearch, patch]);

    useEffect(() => {
        if (searchValues.search !== lastCommittedSearch.current) {
            lastCommittedSearch.current = searchValues.search;
            setSearch(searchValues.search ?? "");
        }
    }, [searchValues.search]);

    const poMonth = searchValues.po_month === undefined ? undefined : Number(searchValues.po_month);
    const poYear = searchValues.po_year === undefined ? undefined : Number(searchValues.po_year);
    // The period filter is both-or-neither: a lone month or year never reaches
    // the outgoing query params.
    const periodMonth = poMonth !== undefined && poYear !== undefined ? poMonth : undefined;
    const periodYear = poMonth !== undefined && poYear !== undefined ? poYear : undefined;

    const commonState: PurchaseOrderTableStateBase = {
        search,
        setSearch,
        supplierSlug: searchValues.supplier_slug,
        setSupplierSlug: useCallback((slug) => patch({ supplier_slug: slug ?? undefined }), [patch]),
        poMonth,
        poYear,
        paymentStatus: params.mode === "draft" && "payment_status" in searchValues ? searchValues.payment_status : undefined,
        period: poMonth !== undefined && poYear !== undefined ? { month: poMonth, year: poYear } : undefined,
        setPoPeriod: useCallback((month, year) => patch({ po_month: month ?? undefined, po_year: year ?? undefined }), [patch]),
        applyFilters: useCallback(
            (next) =>
                patch({
                    supplier_slug: next.supplierSlug ?? undefined,
                    po_month: next.poMonth ?? undefined,
                    po_year: next.poYear ?? undefined,
                    payment_status: next.paymentStatus ?? undefined,
                }),
            [patch],
        ),
        page,
        setPage: useCallback((p: number) => onPatch({ page: p }), [onPatch]),
        take,
        setTake: useCallback((t: number) => patch({ take: t }), [patch]),
    };

    if (params.mode === "lifecycle") {
        const status = params.searchValues.status;
        return {
            ...commonState,
            mode: "lifecycle",
            status,
            setStatus: (nextStatus: LifecycleStatus) => onPatch({ status: nextStatus, page: 1 }),
            queryParams: {
                ...params.searchValues,
                page,
                take,
                status,
                po_month: periodMonth,
                po_year: periodYear,
                sort_by: params.searchValues.sort_by ?? "po_date",
                sort_order: params.searchValues.sort_order ?? "desc",
            },
        };
    }

    return {
        ...commonState,
        mode: "draft",
        queryParams: {
            ...params.searchValues,
            page,
            take,
            po_month: periodMonth,
            po_year: periodYear,
            status: undefined,
            scope: "draft",
            sort_by: params.searchValues.sort_by ?? "po_date",
            sort_order: params.searchValues.sort_order ?? "desc",
        },
    };
}

/* ─── WRITE ─────────────────────────────────────────────────────────────── */

/**
 * Draft create/replace/delete mutations. Create keeps one idempotency key per form open (FS10, po-draft-idempotency
 * BR10): the editor mounts the hook per open, a retry of the same payload reuses the key, and a changed payload, a
 * success, or a 409 `IDEMPOTENCY_CONFLICT` gets a new key. Replace sends no key; it keeps `expected_version`.
 */
export function useFormPurchaseOrder() {
    const queryClient = useQueryClient();
    const store = useStore();
    const invalidate = useCallback(() => invalidatePurchaseAndForecast(queryClient), [queryClient]);
    const keyRef = useRef<string>(crypto.randomUUID());
    const lastPayloadRef = useRef<string | null>(null);
    const resetKey = useCallback(() => {
        keyRef.current = crypto.randomUUID();
        lastPayloadRef.current = null;
    }, []);

    const create = useMutation<ResponsePurchaseOrderDTO, ApiClientError, Omit<RequestPurchaseOrderDTO, "idempotency_key">>({
        mutationFn: (body) => {
            const payload = JSON.stringify(body);
            if (lastPayloadRef.current !== null && lastPayloadRef.current !== payload) keyRef.current = crypto.randomUUID();
            lastPayloadRef.current = payload;
            return poService.createDraft({ ...body, idempotency_key: keyRef.current });
        },
        onSuccess: () => {
            resetKey();
            void invalidate();
        },
        onError: (error) => {
            // The server stored this key for another body; the next save must be a new request.
            if (error.status === 409 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) resetKey();
        },
    });
    const replace = useMutation<
        ResponsePurchaseOrderDTO,
        ApiClientError,
        { slug: string; body: RequestPurchaseOrderDTO }
    >({
        mutationFn: ({ slug, body }) => poService.replaceDraft(slug, body),
        onSuccess: (_data, { slug }) => {
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            void invalidate();
        },
        onError: (error, { slug }) => {
            if (error.status === 409) {
                void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            }
        },
    });
    const updateFinancials = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderFinancialsDTO }>({
        mutationFn: ({ slug, body }) => poService.updateDraftFinancials(slug, body),
        // The response is the new draft: the recap that follows reads its version from the cache, not from a later refetch (review F4).
        onSuccess: (data, { slug }) => {
            queryClient.setQueryData(purchasePoKeys.detail(slug), data);
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            void invalidate();
        },
    });
    // `reason` is required for a Recommendation draft (BR17); a lost answer reaches the dialog as the unknown-outcome error (DS-M07).
    // `identity`: the session that confirmed the delete (FS12). The send and every resend check it right before the request goes out,
    // so a send that waited offline never goes out under a session that began meanwhile (P2-R1-F5). `onSend`: the request leaves now.
    const remove = useMutation<DeleteDraftResult, ApiClientError, DeleteDraftVariables>({
        mutationFn: ({ slug, expected_version, reason, identity, onSend }) => {
            const isCurrent = identity === undefined ? undefined : () => authScopeFromStore(store) === identity;
            if (isCurrent && !isCurrent()) throw new PoDeleteIdentityChangedError();
            onSend?.();
            return poService.deleteDraft(slug, reason === undefined || reason === null ? { expected_version } : { expected_version, reason }, isCurrent);
        },
        onSuccess: () => void invalidate(),
        // A 404 after "Kirim Ulang" means the first request committed: the lists must stop showing the draft.
        onError: (error, { slug }) => {
            if (error.status === 404) void invalidatePurchaseAndForecast(queryClient, slug);
        },
    });
    /**
     * DS-M07 "Periksa Data" after a lost delete answer: does the server still hold the draft? A read that bypasses the detail
     * cache. A hit stores the fresh detail in the cache, so the next confirmation reads its version and status (P2-R1-F2).
     */
    const probeDraft = useCallback(async (slug: string): Promise<{ state: "EXISTS"; po: ResponsePurchaseOrderDTO } | { state: "GONE" }> => {
        try {
            const po = await poService.detail(slug);
            queryClient.setQueryData(purchasePoKeys.detail(slug), po);
            return { state: "EXISTS", po };
        } catch (error) {
            if (!(error instanceof ApiClientError) || error.status !== 404) throw error;
            void invalidatePurchaseAndForecast(queryClient, slug);
            return { state: "GONE" };
        }
    }, [queryClient]);

    return { create, replace, updateFinancials, remove, probeDraft };
}

/**
 * Apply the PO approval mode (Pengaturan System). A saved change replaces the cached policy and refreshes everything
 * that reads the mode. A stale revision refetches only the policy: the form keeps its proposed mode and reason,
 * and no list or setting cache treats the rejected write as saved.
 */
export function useFormPurchaseApprovalPolicy() {
    const queryClient = useQueryClient();
    return useMutation<ResponsePurchaseApprovalPolicyDTO, ApiClientError, RequestPurchaseApprovalPolicyDTO>({
        mutationFn: (body) => poService.updateApprovalPolicy(body),
        onSuccess: async (policy) => {
            queryClient.setQueryData(purchasePoKeys.approvalPolicy(), policy);
            await queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
        },
        onError: (error) => {
            if (error.status === 409) void refreshApprovalPolicy(queryClient);
        },
    });
}

/** Lifecycle actions: submit, approve, correction, amend, cancel. */
export function useActionPurchaseOrder() {
    const queryClient = useQueryClient();
    const invalidate = useCallback(() => invalidatePurchaseAndForecast(queryClient), [queryClient]);
    const refreshAfterConflict = useCallback(
        async (slug: string): Promise<ResponsePurchaseOrderDTO> => {
            await queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            return queryClient.fetchQuery(poQueries.detail(slug));
        },
        [queryClient],
    );

    const submit = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderSubmitDTO }>({
        mutationFn: ({ slug, body }) => poService.submitPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            if (isApprovalPolicyConflict(error)) {
                // The mode changed after the buyer opened the action: read the new mode and the draft, then ask again (BR19).
                void refreshApprovalPolicy(queryClient);
                void queryClient.invalidateQueries({ queryKey: purchasePoKeys.settings() });
            }
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });
    const approve = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderApproveDTO }>({
        mutationFn: ({ slug, body }) => poService.approvePurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => { if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined); },
        // Version or rate conflicts both need a fresh preview before the next confirm.
        onSettled: (_data, _error, { slug }) => void queryClient.invalidateQueries({ queryKey: purchasePoKeys.approvalPreview(slug) }),
    });
    const requestCorrection = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderCorrectionDTO }>({
        mutationFn: ({ slug, body }) => poService.requestPurchaseOrderCorrection(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => { if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined); },
    });
    const amend = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: RequestPurchaseOrderAmendDTO }>({
        mutationFn: ({ slug, body }) => poService.amendPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            // A taken PO number keeps the form as typed; the field shows the message (AC22).
            if (error.status === 409 && !isPoNumberTakenError(error)) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });
    const cancel = useMutation<
        ResponsePurchaseOrderDTO,
        ApiClientError,
        {
            slug: string;
            body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">>;
        }
    >({
        mutationFn: ({ slug, body }) => poService.cancelPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });

    return { submit, approve, requestCorrection, amend, cancel, refreshAfterConflict };
}

export type PurchaseOrderPaymentCommand = { body: Omit<RequestPurchaseOrderPaymentCreateDTO, "idempotency_key"> };
type PurchaseOrderPaymentTarget = { slug: string };

// A resend answered with one of these codes is a confirmed rejection: the key ends and the dialog shows the message.
// VALIDATION_ERROR and PURCHASE_ORDER_INVALID_STATUS are not listed: the backend answers a non-payable PO with 422
// VALIDATION_ERROR, and a 422 can come before the replay check, so it must keep the uncertain state (FS12).
const PAYMENT_POST_REPLAY_CODES = ["STALE_PURCHASE_ORDER_VERSION"] as const;

/**
 * Record a payment on the S11 outcome layer (FS10, FS12, AB2). The dialog mounts the hook per open, so one open holds one
 * attempt slot: a retry of the same payload and `Kirim Ulang` reuse its idempotency key, and a changed payload gets a new
 * key. A confirmed save refreshes the detail and reports the result to the page (`onRefreshResult`, DS-M07); a 409
 * refreshes it too, so the next attempt sends the current version.
 */
export function useFormPurchaseOrderPayment(slug: string, onRefreshResult?: (fresh: boolean) => void) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<PurchaseOrderPaymentCommand, string, PurchaseOrderPaymentTarget>();
    const readIdentity = useCallback(() => purchaseOrderCommandIdentity(authScopeFromStore(store), slug), [store, slug]);
    const markOtherReadsStale = useCallback(() => {
        for (const queryKey of [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]) {
            void queryClient.invalidateQueries({ queryKey, type: "all", refetchType: "none" });
        }
    }, [queryClient]);
    const outcome = useCommandOutcome<PurchaseOrderPaymentCommand, ResponsePurchaseOrderDTO, string, PurchaseOrderPaymentTarget>({
        execute: (command, key, isCurrent) => poService.recordPurchaseOrderPayment(slug, { ...command.body, idempotency_key: key }, isCurrent),
        readIdentity,
        slot,
        target: { slug },
        postReplayCodes: PAYMENT_POST_REPLAY_CODES,
        refreshQueryKeys: [purchasePoKeys.detail(slug)],
        onCommit: markOtherReadsStale,
        onRefreshResult,
    });
    const refreshOn409 = useCallback((error: unknown): void => {
        if (error instanceof ApiClientError && error.status === 409) {
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            void queryClient.query(poQueries.detail(slug)).catch(() => undefined);
        }
    }, [queryClient, slug]);
    const { submit: submitOutcome, resend: resendOutcome } = outcome;
    const submit = useCallback(
        (command: PurchaseOrderPaymentCommand) => submitOutcome(command).catch((error: unknown) => { refreshOn409(error); throw error; }),
        [submitOutcome, refreshOn409],
    );
    const resend = useCallback(
        () => resendOutcome().catch((error: unknown) => { refreshOn409(error); throw error; }),
        [resendOutcome, refreshOn409],
    );
    return { ...outcome, submit, resend };
}

export type PurchaseOrderPaymentCancelCommand = { body: Omit<RequestPurchaseOrderPaymentCancelDTO, "idempotency_key"> };
type PurchaseOrderPaymentCancelTarget = { slug: string; paymentSlug: string };

/**
 * Cancel one payment on the S11 outcome layer (AC8b, BE-SEC-04). The dialog mounts the hook per open: one open holds one
 * attempt slot, so a retry of the same note and `Kirim Ulang` reuse the cancel key, and a changed note gets a new key.
 * A confirmed cancel refreshes the detail and reports the result (`onRefreshResult`, DS-M07); a 409 refreshes it too.
 */
export function useFormPurchaseOrderPaymentCancel(slug: string, paymentSlug: string, onRefreshResult?: (fresh: boolean) => void) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<PurchaseOrderPaymentCancelCommand, string, PurchaseOrderPaymentCancelTarget>();
    const readIdentity = useCallback(() => purchaseOrderCommandIdentity(authScopeFromStore(store), slug), [store, slug]);
    const markOtherReadsStale = useCallback(() => {
        for (const queryKey of [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]) {
            void queryClient.invalidateQueries({ queryKey, type: "all", refetchType: "none" });
        }
    }, [queryClient]);
    const outcome = useCommandOutcome<PurchaseOrderPaymentCancelCommand, ResponsePurchaseOrderDTO, string, PurchaseOrderPaymentCancelTarget>({
        execute: (command, key, isCurrent) => poService.cancelPurchaseOrderPayment(slug, paymentSlug, { ...command.body, idempotency_key: key }, isCurrent),
        readIdentity,
        slot,
        target: { slug, paymentSlug },
        postReplayCodes: PAYMENT_POST_REPLAY_CODES,
        refreshQueryKeys: [purchasePoKeys.detail(slug)],
        onCommit: markOtherReadsStale,
        onRefreshResult,
    });
    const refreshOn409 = useCallback((error: unknown): void => {
        if (error instanceof ApiClientError && error.status === 409) {
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            void queryClient.query(poQueries.detail(slug)).catch(() => undefined);
        }
    }, [queryClient, slug]);
    const { submit: submitOutcome, resend: resendOutcome } = outcome;
    const submit = useCallback(
        (command: PurchaseOrderPaymentCancelCommand) => submitOutcome(command).catch((error: unknown) => { refreshOn409(error); throw error; }),
        [submitOutcome, refreshOn409],
    );
    const resend = useCallback(
        () => resendOutcome().catch((error: unknown) => { refreshOn409(error); throw error; }),
        [resendOutcome, refreshOn409],
    );
    return { ...outcome, submit, resend };
}

export type PurchaseOrderReadData =
    | PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>
    | ResponsePurchaseOrderDTO
    | null;

export function useActionPurchaseOrderTermDocument() {
    const queryClient = useQueryClient();
    const refresh = (slug: string) => void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
    const upload = useMutation<ResponsePurchaseOrderTermDocumentDTO, ApiClientError, { slug: string; termSlug: string; file: File } & RequestPurchaseOrderTermDocumentDTO>({
        mutationFn: ({ slug, termSlug, ...input }) => poService.uploadTermDocument(slug, termSlug, input),
        onSuccess: (_data, { slug }) => refresh(slug),
    });
    const remove = useMutation<ResponsePurchaseOrderTermDocumentDTO, ApiClientError, { slug: string; termSlug: string; documentSlug: string; body: RequestPurchaseOrderTermDocumentDeleteDTO }>({
        mutationFn: ({ slug, termSlug, documentSlug, body }) => poService.deleteTermDocument(slug, termSlug, documentSlug, body),
        onSuccess: (_data, { slug }) => refresh(slug),
    });
    const download = useMutation<ResponsePurchaseOrderTermDocumentDownloadDTO, ApiClientError, { slug: string; termSlug: string; documentSlug: string }>({
        mutationFn: ({ slug, termSlug, documentSlug }) => poService.getTermDocumentDownload(slug, termSlug, documentSlug),
    });
    return { upload, remove, download };
}
