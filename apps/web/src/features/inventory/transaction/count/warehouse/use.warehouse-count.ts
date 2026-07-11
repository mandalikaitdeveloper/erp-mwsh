import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as countService from "./warehouse-count.service";
import { WAREHOUSE_COUNT_CONFIG } from "./warehouse-count.config";
import type {
    QueryWarehouseCountDTO,
    RequestAddItemRowDTO,
    RequestWarehouseCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseWarehouseCountDTO,
    WarehouseCountEntityTypeDTO,
} from "./warehouse-count.schema";

const qk = (entityType: WarehouseCountEntityTypeDTO) =>
    ["inventory.transaction.count.warehouse", entityType] as const;

// Stock master cache to invalidate when a count commits (approve mutates stock).
const STOCK_QK: Record<WarehouseCountEntityTypeDTO, string[]> = {
    FG: ["inventory.fg", "monitoring.fg.stock", "monitoring.fg.movement"],
    RM: ["inventory.rm", "monitoring.rm.stock", "monitoring.rm.movement"],
};

// ── READ ────────────────────────────────────────────────────────────────────
export function useWarehouseCount(entityType: WarehouseCountEntityTypeDTO, params?: QueryWarehouseCountDTO) {
    const q = useQuery({
        queryKey: [...qk(entityType), "list", params],
        queryFn: params ? () => countService.list({ ...params, entity_type: entityType }) : skipToken,
    });
    return { sessions: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useWarehouseCountDetail(entityType: WarehouseCountEntityTypeDTO, id: number | undefined) {
    const valid = typeof id === "number" && id > 0;
    const q = useQuery({
        queryKey: [...qk(entityType), "detail", id ?? 0],
        queryFn: valid ? () => countService.detail(id!) : skipToken,
    });
    return { session: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

// ── WRITE ────────────────────────────────────────────────────────────────────
export function useFormWarehouseCount(entityType: WarehouseCountEntityTypeDTO) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: qk(entityType), type: "all" });

    const create = useMutation<ResponseWarehouseCountDTO, ApiClientError, RequestWarehouseCountDTO>({
        mutationFn: (body) => countService.create({ ...body, entity_type: entityType }),
        onSuccess: (data) => {
            setNotif({ title: "Opname Dibuat", message: `Session ${data.doc_number} (DRAFT)` });
            invalidate();
        },
    });

    const setItemQty = useMutation<
        ResponseWarehouseCountDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestSetItemQtyDTO }
    >({
        mutationFn: ({ id, itemId, body }) => countService.setItemQty(id, itemId, body),
        onSuccess: invalidate,
    });

    const addItemRow = useMutation<
        ResponseWarehouseCountDTO,
        ApiClientError,
        { id: number; body: RequestAddItemRowDTO }
    >({
        mutationFn: ({ id, body }) => countService.addItemRow(id, body),
        onSuccess: () => {
            setNotif({ title: "Item Ditambah", message: `${WAREHOUSE_COUNT_CONFIG[entityType].entityNoun} ditambahkan ke session` });
            invalidate();
        },
    });

    const deleteItemRow = useMutation<ResponseWarehouseCountDTO, ApiClientError, { id: number; itemId: number }>({
        mutationFn: ({ id, itemId }) => countService.deleteItemRow(id, itemId),
        onSuccess: () => {
            setNotif({ title: "Item Dihapus", message: "Item dikeluarkan dari session" });
            invalidate();
        },
    });

    return { create, setItemQty, addItemRow, deleteItemRow };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionWarehouseCount(entityType: WarehouseCountEntityTypeDTO) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: qk(entityType), type: "all" });
        for (const key of STOCK_QK[entityType]) {
            qc.invalidateQueries({ queryKey: [key], type: "all" });
        }
    };

    const start = useMutation<ResponseWarehouseCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.startCount(id),
        onSuccess: () => {
            setNotif({ title: "Counting Dimulai", message: "Session berstatus COUNTING" });
            invalidate();
        },
    });

    const submit = useMutation<ResponseWarehouseCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.submit(id),
        onSuccess: () => {
            setNotif({ title: "Submitted", message: "Session menunggu review admin" });
            invalidate();
        },
    });

    const rejectItem = useMutation<
        ResponseWarehouseCountDTO,
        ApiClientError,
        { id: number; itemId: number; body: RequestRejectItemDTO }
    >({
        mutationFn: ({ id, itemId, body }) => countService.rejectItem(id, itemId, body),
        onSuccess: invalidate,
    });

    const approve = useMutation<ResponseWarehouseCountDTO, ApiClientError, number>({
        mutationFn: (id) => countService.approve(id),
        onSuccess: () => {
            setNotif({ title: "Opname Disetujui", message: "Stock CORRECTION ter-commit" });
            invalidate();
        },
    });

    const cancel = useMutation<
        ResponseWarehouseCountDTO,
        ApiClientError,
        { id: number; body: RequestReasonDTO }
    >({
        mutationFn: ({ id, body }) => countService.cancel(id, body),
        onSuccess: () => {
            setNotif({ title: "Opname Dibatalkan", message: "Stock tidak ter-mutate" });
            invalidate();
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryWarehouseCountDTO>({
        mutationFn: (params) => countService.exportCsv({ ...params, entity_type: entityType }),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `opname-${entityType.toLowerCase()}-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        },
    });

    return { start, submit, rejectItem, approve, cancel, exportCsv };
}

// ── TableState ────────────────────────────────────────────────────────────────
export function useWarehouseCountTableState(entityType: WarehouseCountEntityTypeDTO) {
    const { routePath } = WAREHOUSE_COUNT_CONFIG[entityType];
    // This hook is shared by two routes (/count/fg + /count/rm) so `from` can't be a
    // literal route id — use strict:false and treat the validated Zod shape as truth.
    const navigate = useNavigate();
    const search = useSearch({ strict: false }) as QueryWarehouseCountDTO;
    const patch = useCallback(
        (next: Partial<QueryWarehouseCountDTO>) =>
            navigate({
                to: routePath,
                search: (prev) => ({ ...(prev as QueryWarehouseCountDTO), ...next }),
            }),
        [navigate, routePath],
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
                sortBy: key as QueryWarehouseCountDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, status: undefined, location_id: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryWarehouseCountDTO>(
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
        setStatus: (s: QueryWarehouseCountDTO["status"]) => patch({ status: s, page: 1 }),
        patch,
    };
}

// ── QueryWrapper ──────────────────────────────────────────────────────────────
export function useWarehouseCountQuery(entityType: WarehouseCountEntityTypeDTO, params: QueryWarehouseCountDTO) {
    const q = useWarehouseCount(entityType, params);
    return { data: q.sessions?.data ?? [], meta: q.sessions, ...q };
}
