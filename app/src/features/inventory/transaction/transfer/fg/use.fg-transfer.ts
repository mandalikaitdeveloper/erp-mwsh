import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fgTransferQueries } from "./fg-transfer.queries";
import * as fgTransferService from "./fg-transfer.service";
import type {
    RequestFGTransferDTO,
    RequestUpdateFGTransferDTO,
    RequestUpdateFGTransferStatusDTO,
    QueryFGTransferDTO,
    ResponseFGTransferDTO,
    TransferDestKind,
} from "./fg-transfer.schema";

function invalidateRelated(qc: ReturnType<typeof useQueryClient>) {
    qc.invalidateQueries({ queryKey: ["inventory.transaction.fg.transfer"], type: "all" });
    qc.invalidateQueries({ queryKey: ["inventory.monitoring.fg.stock"], type: "all" });
}

// ── 1) READ ──────────────────────────────────────────────────────────────
export function useFGTransfer(params?: QueryFGTransferDTO, id?: number) {
    const list = useQuery({
        ...fgTransferQueries.list(params as QueryFGTransferDTO),
        enabled: !!params && !id,
    });
    const det = useQuery({
        ...fgTransferQueries.detail(Number(id)),
        enabled: !!id && !params,
    });
    return {
        transfers: list.data,
        transfer: det.data,
        isLoading: list.isLoading || det.isLoading,
        isError: list.isError || det.isError,
        isFetching: list.isFetching || det.isFetching,
    };
}

// ── 2) WRITE ─────────────────────────────────────────────────────────────
export function useFormFGTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseFGTransferDTO, ApiClientError, RequestFGTransferDTO>({
        mutationKey: ["inventory.transaction.fg.transfer", "create"],
        mutationFn: (body) => fgTransferService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Buat Transfer", message: `${data.doc_number} dibuat` });
            invalidateRelated(qc);
        },
    });

    const update = useMutation<
        ResponseFGTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateFGTransferDTO }
    >({
        mutationKey: ["inventory.transaction.fg.transfer", "update"],
        mutationFn: ({ id, body }) => fgTransferService.update(id, body),
        onSuccess: (data) => {
            setNotif({ title: "Ubah Transfer", message: `${data.doc_number} diperbarui` });
            invalidateRelated(qc);
        },
    });

    return { create, update };
}

// ── 3) ACTION ────────────────────────────────────────────────────────────
export function useActionFGTransfer() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const updateStatus = useMutation<
        ResponseFGTransferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateFGTransferStatusDTO }
    >({
        mutationKey: ["inventory.transaction.fg.transfer", "status"],
        mutationFn: ({ id, body }) => fgTransferService.updateStatus(id, body),
        onSuccess: (data) => {
            setNotif({ title: "Ubah Status", message: `${data.doc_number} → ${data.status}` });
            invalidateRelated(qc);
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryFGTransferDTO>({
        mutationKey: ["inventory.transaction.fg.transfer", "export"],
        mutationFn: (params) => fgTransferService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "fg-transfer-export.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export Transfer", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    return { updateStatus, exportCsv };
}

// ── 4) TABLE STATE ────────────────────────────────────────────────────────
export function useFGTransferTableState(
    routeId: string,
    routePath: string,
    fixedDestKind?: TransferDestKind,
) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const navigate = useNavigate({ from: routePath as any });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const search = useSearch({ from: routeId as any }) as QueryFGTransferDTO;

    const patch = useCallback(
        (next: Partial<QueryFGTransferDTO>) =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            navigate({ from: routePath as any, search: ((prev: any) => ({ ...prev, ...next })) as any }),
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
                sortBy: key as QueryFGTransferDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined,
            status: undefined,
            source_id: undefined,
            dest_id: undefined,
            dest_kind: fixedDestKind,
            date_from: undefined,
            date_to: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryFGTransferDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search,
            sortBy,
            sortOrder,
            status: search.status,
            source_id: search.source_id,
            dest_id: search.dest_id,
            dest_kind: fixedDestKind ?? search.dest_kind,
            date_from: search.date_from,
            date_to: search.date_to,
        }),
        [search, sortBy, sortOrder, fixedDestKind],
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
        patch,
        currentStatus: search.status,
    };
}

// ── 5) QUERY WRAPPER ──────────────────────────────────────────────────────
export function useFGTransferQuery(params: QueryFGTransferDTO) {
    const q = useFGTransfer(params);
    return { data: q.transfers?.data ?? [], meta: q.transfers, ...q };
}
