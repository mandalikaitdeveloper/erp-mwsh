import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as outletCountService from "./outlet-count.service";
import type {
    QueryOutletCountDTO,
    RequestAddItemRowDTO,
    RequestApplyPOSImportDTO,
    RequestOutletCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseOutletCountDTO,
    ResponseOutletCountItemDTO,
    ResponsePOSApplyDTO,
    ResponsePOSPreviewDTO,
} from "./outlet-count.schema";

const ROUTE_ID = "/(application)/inventory/count/outlet/";
const ROUTE_PATH = "/inventory/count/outlet/";
const QK = ["outlet-count"] as const;

// ── READ ────────────────────────────────────────────────────────────────────
export function useOutletCount(params?: QueryOutletCountDTO) {
    const q = useQuery({
        queryKey: [...QK, "list", params],
        queryFn: params ? () => outletCountService.list(params) : skipToken,
    });
    return { sessions: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useOutletCountDetail(id: number | undefined) {
    const valid = typeof id === "number" && id > 0;
    const q = useQuery({
        queryKey: [...QK, "detail", id ?? 0],
        queryFn: valid ? () => outletCountService.detail(id!) : skipToken,
    });
    return { session: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

// ── WRITE ────────────────────────────────────────────────────────────────────
export function useFormOutletCount() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: QK, type: "all" });

    const create = useMutation<ResponseOutletCountDTO, ApiClientError, RequestOutletCountDTO>({
        mutationFn: (body) => outletCountService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Opname Dibuat", message: `Session ${data.doc_number} (DRAFT)` });
            invalidate();
        },
    });

    const setItemQty = useMutation<
        ResponseOutletCountItemDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestSetItemQtyDTO }
    >({
        mutationFn: ({ id, itemId, body }) => outletCountService.setItemQty(id, itemId, body),
        onSuccess: invalidate,
    });

    const addItemRow = useMutation<
        ResponseOutletCountItemDTO,
        ApiClientError,
        { id: number; body: RequestAddItemRowDTO }
    >({
        mutationFn: ({ id, body }) => outletCountService.addItemRow(id, body),
        onSuccess: () => {
            setNotif({ title: "Item Ditambah", message: "FG ditambahkan ke session" });
            invalidate();
        },
    });

    return { create, setItemQty, addItemRow };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionOutletCount() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: QK, type: "all" });
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
    };

    const start = useMutation<ResponseOutletCountDTO, ApiClientError, number>({
        mutationFn: (id) => outletCountService.start(id),
        onSuccess: () => {
            setNotif({ title: "Counting Dimulai", message: "Session berstatus COUNTING" });
            invalidate();
        },
    });

    const moveToReconciling = useMutation<ResponseOutletCountDTO, ApiClientError, number>({
        mutationFn: (id) => outletCountService.moveToReconciling(id),
        onSuccess: () => {
            setNotif({ title: "Lanjut ke Rekonsiliasi", message: "Upload CSV POS MOKA" });
            invalidate();
        },
    });

    const previewPOS = useMutation<ResponsePOSPreviewDTO, ApiClientError, { id: number; file: File }>({
        mutationFn: ({ id, file }) => outletCountService.previewPOS(id, file),
    });

    const applyPOS = useMutation<
        ResponsePOSApplyDTO,
        ApiClientError,
        { id: number; body: RequestApplyPOSImportDTO }
    >({
        mutationFn: ({ id, body }) => outletCountService.applyPOS(id, body),
        onSuccess: () => {
            setNotif({ title: "POS Applied", message: "Data rekonsiliasi tersimpan" });
            invalidate();
        },
    });

    const submit = useMutation<ResponseOutletCountDTO, ApiClientError, number>({
        mutationFn: (id) => outletCountService.submit(id),
        onSuccess: () => {
            setNotif({ title: "Submitted", message: "Session menunggu review manager" });
            invalidate();
        },
    });

    const approveItem = useMutation<
        ResponseOutletCountItemDTO,
        ApiClientError,
        { id: number; itemId: number }
    >({
        mutationFn: ({ id, itemId }) => outletCountService.approveItem(id, itemId),
        onSuccess: invalidate,
    });

    const rejectItem = useMutation<
        ResponseOutletCountItemDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestRejectItemDTO }
    >({
        mutationFn: ({ id, itemId, body }) => outletCountService.rejectItem(id, itemId, body),
        onSuccess: invalidate,
    });

    const approveAll = useMutation<ResponseOutletCountDTO, ApiClientError, number>({
        mutationFn: (id) => outletCountService.approveAll(id),
        onSuccess: () => {
            setNotif({ title: "Opname Disetujui", message: "Stock CORRECTION ter-commit" });
            invalidate();
        },
    });

    const returnForRecount = useMutation<ResponseOutletCountDTO, ApiClientError, number>({
        mutationFn: (id) => outletCountService.returnForRecount(id),
        onSuccess: () => {
            setNotif({ title: "Return for Recount", message: "Session kembali ke COUNTING (revisi+)" });
            invalidate();
        },
    });

    const cancel = useMutation<
        ResponseOutletCountDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => outletCountService.cancel(id, body),
        onSuccess: () => {
            setNotif({ title: "Opname Dibatalkan", message: "Stock tidak ter-mutate" });
            invalidate();
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, number>({
        mutationFn: (id) => outletCountService.exportCsv(id),
        onSuccess: (blob, id) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `opname-outlet-${id}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        },
    });

    return {
        start,
        moveToReconciling,
        previewPOS,
        applyPOS,
        submit,
        approveItem,
        rejectItem,
        approveAll,
        returnForRecount,
        cancel,
        exportCsv,
    };
}

// ── TableState ────────────────────────────────────────────────────────────────
export function useOutletCountTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryOutletCountDTO>) =>
            navigate({ search: (prev: QueryOutletCountDTO) => ({ ...prev, ...next }) }),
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
                sortBy: key as QueryOutletCountDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, status: undefined, location_id: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryOutletCountDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            status: search.status,
            location_id: search.location_id,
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
        setStatus: (s: QueryOutletCountDTO["status"]) => patch({ status: s, page: 1 }),
        patch,
    };
}

// ── QueryWrapper ──────────────────────────────────────────────────────────────
export function useOutletCountQuery(params: QueryOutletCountDTO) {
    const q = useOutletCount(params);
    return { data: q.sessions?.data ?? [], meta: q.sessions, ...q };
}
