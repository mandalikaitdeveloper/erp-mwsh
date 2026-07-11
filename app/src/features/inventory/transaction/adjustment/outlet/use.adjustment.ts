import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as adjustmentService from "./adjustment.service";
import type {
    QueryAdjustmentDTO,
    RequestAdjustmentDTO,
    RequestAdjustmentItemDTO,
    RequestReasonDTO,
    RequestUpdateAdjustmentItemDTO,
    ResponseAdjustmentDTO,
} from "./adjustment.schema";

const ROUTE_ID = "/(application)/inventory/transaction/adjustment/outlet/";
const ROUTE_PATH = "/inventory/transaction/adjustment/outlet/";
const QK = ["inventory.transaction.adjustment.outlet"] as const;

// ── READ ────────────────────────────────────────────────────────────────────
export function useAdjustment(params?: QueryAdjustmentDTO) {
    const q = useQuery({
        queryKey: [...QK, "list", params],
        queryFn: params ? () => adjustmentService.list(params) : skipToken,
    });
    return { sessions: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useAdjustmentDetail(id: number | undefined) {
    const valid = typeof id === "number" && id > 0;
    const q = useQuery({
        queryKey: [...QK, "detail", id ?? 0],
        queryFn: valid ? () => adjustmentService.detail(id!) : skipToken,
    });
    return { session: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

// ── WRITE ────────────────────────────────────────────────────────────────────
export function useFormAdjustment() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: QK, type: "all" });

    const create = useMutation<ResponseAdjustmentDTO, ApiClientError, RequestAdjustmentDTO>({
        mutationFn: (body) => adjustmentService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Adjustment Dibuat", message: `Sesi ${data.code} (DRAFT)` });
            invalidate();
        },
    });

    const addItem = useMutation<
        ResponseAdjustmentDTO,
        ApiClientError,
        { id: number; body: RequestAdjustmentItemDTO }
    >({
        mutationFn: ({ id, body }) => adjustmentService.addItem(id, body),
        onSuccess: () => {
            setNotif({ title: "Item Ditambah", message: "Item ditambahkan ke sesi" });
            invalidate();
        },
    });

    const updateItem = useMutation<
        ResponseAdjustmentDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestUpdateAdjustmentItemDTO }
    >({
        mutationFn: ({ id, itemId, body }) => adjustmentService.updateItem(id, itemId, body),
        onSuccess: invalidate,
    });

    const removeItem = useMutation<
        { success: true },
        ApiClientError,
        { id: number; itemId: number }
    >({
        mutationFn: ({ id, itemId }) => adjustmentService.removeItem(id, itemId),
        onSuccess: () => {
            setNotif({ title: "Item Dihapus", message: "Item dihapus dari sesi" });
            invalidate();
        },
    });

    return { create, addItem, updateItem, removeItem };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionAdjustment() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: QK, type: "all" });
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
    };
    // Approve commits FG stock movements at the outlet location — refresh the FG
    // stock + movement monitoring views (outlet inventory is finished goods; there
    // is no separate outlet monitoring feature).
    const invalidateFgStock = () => {
        qc.invalidateQueries({ queryKey: ["monitoring.fg.stock"], type: "all" });
        qc.invalidateQueries({ queryKey: ["monitoring.fg.stock.summary"], type: "all" });
        qc.invalidateQueries({ queryKey: ["monitoring.fg.movement"], type: "all" });
    };

    const submit = useMutation<ResponseAdjustmentDTO, ApiClientError, number>({
        mutationFn: (id) => adjustmentService.submit(id),
        onSuccess: () => {
            setNotif({ title: "Disubmit", message: "Sesi menunggu approval manager" });
            invalidate();
        },
    });

    const approve = useMutation<ResponseAdjustmentDTO, ApiClientError, number>({
        mutationFn: (id) => adjustmentService.approve(id),
        onSuccess: () => {
            setNotif({ title: "Disetujui", message: "Stock movement ter-commit" });
            invalidate();
            invalidateFgStock();
        },
    });

    const reject = useMutation<
        ResponseAdjustmentDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => adjustmentService.reject(id, body),
        onSuccess: () => {
            setNotif({ title: "Ditolak", message: "Sesi ditolak — dapat direvisi" });
            invalidate();
        },
    });

    const revise = useMutation<ResponseAdjustmentDTO, ApiClientError, number>({
        mutationFn: (id) => adjustmentService.revise(id),
        onSuccess: () => {
            setNotif({ title: "Direvisi", message: "Sesi kembali ke DRAFT (revisi+)" });
            invalidate();
        },
    });

    const cancel = useMutation<
        ResponseAdjustmentDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => adjustmentService.cancel(id, body),
        onSuccess: () => {
            setNotif({ title: "Dibatalkan", message: "Stock tidak ter-mutate" });
            invalidate();
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, { id: number; code: string }>({
        mutationFn: ({ id }) => adjustmentService.exportCsv(id),
        onSuccess: (blob, { code }) => {
            const now = new Date();
            const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `adjustment-outlet-${code}-${ts}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        },
    });

    return { submit, approve, reject, revise, cancel, exportCsv };
}

// ── TableState ────────────────────────────────────────────────────────────────
export function useAdjustmentTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryAdjustmentDTO>) =>
            navigate({ search: (prev: QueryAdjustmentDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "created_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) =>
            patch({
                sortBy: key as QueryAdjustmentDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, status: undefined, location_id: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryAdjustmentDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            status: search.status,
            location_id: search.location_id,
            period: search.period,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setStatus: (s: QueryAdjustmentDTO["status"]) => patch({ status: s, page: 1 }),
        patch,
    };
}

// ── QueryWrapper ──────────────────────────────────────────────────────────────
export function useAdjustmentQuery(params: QueryAdjustmentDTO) {
    const q = useAdjustment(params);
    return { data: q.sessions?.data ?? [], meta: q.sessions, ...q };
}
