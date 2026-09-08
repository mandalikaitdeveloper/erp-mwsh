import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type {
    QueryPurchaseOrderDTO,
    RequestPurchaseOrderDTO,
    RequestPurchaseOrderPaymentTermPayDTO,
    ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderPaymentStatusDTO } from "@erp/shared/enums";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import type { QueryPurchaseOrderOpenLinesDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { poQueries, purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";
import type { PaginatedResponse } from "@erp/shared";
import { forecastRmKeys } from "../../forecast/rm/rm.queries";
import { candidatesKeys } from "./candidates/candidates.queries";
import { useDebounce } from "@/shared/hooks";

type DeleteDraftResult = { deleted_slug: string; matched_version: number };

const invalidatePurchaseAndForecast = async (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: [...forecastRmKeys.all, "workorders"], type: "all" }),
    ]);
};

/* ─── READ ──────────────────────────────────────────────────────────────── */

/** Blocking, list-first read used by loaders/table pages. */
export function usePurchaseOrder(query: QueryPurchaseOrderDTO) {
    const data = useQuery(poQueries.list(query));
    return {
        data: data.data,
        isLoading: data.isLoading,
        isError: data.isError,
        isFetching: data.isFetching,
        refetch: data.refetch,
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

/** Rows + pagination envelope for the flat RM+PO Open page list. */
export function usePurchaseOrderOpenLinesQuery(query: QueryPurchaseOrderOpenLinesDTO) {
    const queryResult = useQuery(poQueries.openLines(query));
    return {
        data: queryResult.data?.items ?? [],
        meta: queryResult.data,
        isLoading: queryResult.isLoading,
        isError: queryResult.isError,
        isFetching: queryResult.isFetching,
        refetch: queryResult.refetch,
    };
}

/** Detail read, disabled when the PO is inactive. */
export function usePurchaseOrderDetail(slug: string | null) {
    const options = poQueries.detail(slug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: slug === null ? skipToken : options.queryFn,
    });
}

/** Open-by-RM aggregate, disabled unless the RM is seeded. */
export function usePurchaseOpenByRm(rmSlug: string | null) {
    const options = poQueries.openByRm(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

/** Scope halaman daftar PO. UI-only — bukan bagian wire contract. */
export type PurchaseOrderListMode = "open" | "draft" | "lifecycle";

type LifecycleStatus = Extract<
    QueryPurchaseOrderDTO["status"],
    "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
>;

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
    | { mode: "open"; queryParams: QueryPurchaseOrderOpenLinesDTO }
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
        mode: "open";
        searchValues: QueryPurchaseOrderOpenLinesDTO;
        onPatch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void;
    }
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

// Every patchable field overlaps between the Open-line and PO-document query
// DTOs, so one shared next shape keeps the two `onPatch` callers type-safe.
type PurchaseOrderTablePatch = Partial<QueryPurchaseOrderOpenLinesDTO> & Partial<QueryPurchaseOrderDTO>;

type PurchaseOrderTableStateOpen = Extract<PurchaseOrderTableState, { mode: "open" }>;
type PurchaseOrderTableStateDraft = Extract<PurchaseOrderTableState, { mode: "draft" }>;
type PurchaseOrderTableStateLifecycle = Extract<PurchaseOrderTableState, { mode: "lifecycle" }>;

/**
 * URL-backed table state for the PO list. Callers bind `queryParams` to the
 * route search so debounced filters and pagination stay shareable. Open mode
 * has no status state at all: open-ness is implied by the endpoint.
 */
export function usePurchaseOrderTableState(params: PurchaseOrderTableStateParams & { mode: "open" }): PurchaseOrderTableStateOpen;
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

    if (params.mode === "open") {
        return {
            ...commonState,
            mode: "open",
            queryParams: {
                category: params.searchValues.category,
                search: params.searchValues.search,
                supplier_slug: params.searchValues.supplier_slug,
                po_month: periodMonth,
                po_year: periodYear,
                page,
                take,
                sort_by: params.searchValues.sort_by ?? "po_date",
                sort_order: params.searchValues.sort_order ?? "desc",
            },
        };
    }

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
            // Draft mode pins DRAFT; the Open endpoint derives open-ness itself.
            status: "DRAFT",
            sort_by: params.searchValues.sort_by ?? "po_date",
            sort_order: params.searchValues.sort_order ?? "desc",
        },
    };
}

/* ─── WRITE ─────────────────────────────────────────────────────────────── */

/** Draft create/replace/delete mutations. */
export function useFormPurchaseOrder() {
    const queryClient = useQueryClient();
    const invalidate = useCallback(() => invalidatePurchaseAndForecast(queryClient), [queryClient]);

    const create = useMutation<ResponsePurchaseOrderDTO, ApiClientError, RequestPurchaseOrderDTO>({
        mutationFn: (body) => poService.createDraft(body),
        onSuccess: () => void invalidate(),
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
    const updateFinancials = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: Pick<RequestPurchaseOrderDTO, "expected_version" | "charges" | "payment_terms"> }>({
        mutationFn: ({ slug, body }) => poService.updateDraftFinancials(slug, body),
        onSuccess: (_data, { slug }) => { void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) }); void invalidate(); },
    });
    const remove = useMutation<DeleteDraftResult, ApiClientError, { slug: string; expected_version: number }>({
        mutationFn: ({ slug, expected_version }) => poService.deleteDraft(slug, { expected_version }),
        onSuccess: () => void invalidate(),
    });

    return { create, replace, updateFinancials, remove };
}

/** Lifecycle actions: order, amend, cancel. */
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

    const order = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; body: { expected_version: number } }>({
        mutationFn: ({ slug, body }) => poService.orderPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });
    const amend = useMutation<
        ResponsePurchaseOrderDTO,
        ApiClientError,
        {
            slug: string;
            body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> &
                Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">;
        }
    >({
        mutationFn: ({ slug, body }) => poService.amendPurchaseOrder(slug, body),
        onSuccess: () => void invalidate(),
        onError: (error, { slug }) => {
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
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

    return { order, amend, cancel, refreshAfterConflict };
}

export function useActionPurchaseOrderPayTerm() {
    const queryClient = useQueryClient();
    const invalidate = useCallback(() => invalidatePurchaseAndForecast(queryClient), [queryClient]);
    const refreshAfterConflict = useCallback(async (slug: string): Promise<ResponsePurchaseOrderDTO> => {
        await queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
        return queryClient.fetchQuery(poQueries.detail(slug));
    }, [queryClient]);
    const payTerm = useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug: string; termSlug: string; body: RequestPurchaseOrderPaymentTermPayDTO }>({
        mutationFn: ({ slug, termSlug, body }) => poService.payPurchaseOrderPaymentTerm(slug, termSlug, body),
        onSuccess: (_data, { slug }) => { void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) }); void invalidate(); },
        onError: (error, { slug }) => { if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined); },
    });
    return { payTerm, refreshAfterConflict };
}

export type PurchaseOrderReadData =
    | PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>
    | ResponsePurchaseOrderDTO
    | ResponsePurchaseOrderOpenByRmDTO
    | null;
