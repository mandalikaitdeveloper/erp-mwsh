import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { channelQueries } from "./channel.queries";
import * as channelService from "./channel.service";
import type { QueryChannelDTO } from "@erp/shared/inventory/fg/issuance/channel/channel.schema";
import type {
    RequestChannelDTO,
    ResponseChannelDTO,
} from "@erp/shared/inventory/fg/issuance/channel/channel.schema";

const ROUTE_ID = "/(application)/inventory/fg/issuance/channels/";
const ROUTE_PATH = "/inventory/fg/issuance/channels/";

export function useIssuanceChannelList(params: QueryChannelDTO = {}) {
    return useQuery(channelQueries.list(params));
}

export function useFormIssuanceChannel() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: ["inventory.fg.issuance.channel"], type: "all" });

    const create = useMutation<ResponseChannelDTO, ApiClientError, RequestChannelDTO>({
        mutationKey: ["inventory.fg.issuance.channel", "create"],
        mutationFn: (body) => channelService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Channel", message: "Channel pengeluaran ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseChannelDTO,
        ApiClientError,
        { id: number; body: Partial<Omit<RequestChannelDTO, "code">> }
    >({
        mutationKey: ["inventory.fg.issuance.channel", "update"],
        mutationFn: ({ id, body }) => channelService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Channel", message: "Channel pengeluaran diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

export function useActionIssuanceChannel() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: ["inventory.fg.issuance.channel"], type: "all" });

    const deleteChannel = useMutation<{ deleted: true }, ApiClientError, number>({
        mutationFn: (id) => channelService.deleteChannel(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Channel", message: "Channel pengeluaran dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus channel" }),
    });

    return { deleteChannel };
}

export function useIssuanceChannelTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID }) as QueryChannelDTO;
    const patch = useCallback(
        (next: Partial<QueryChannelDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryChannelDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const queryParams = useMemo<QueryChannelDTO>(
        () => ({ is_active: search.is_active, page: search.page ?? 1, take: search.take ?? 20 }),
        [search.is_active, search.page, search.take],
    );

    return {
        queryParams,
        patch,
        is_active: search.is_active,
        setActive: (active: boolean | undefined) => patch({ is_active: active, page: 1 }),
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}

export function useIssuanceChannelQuery(params: QueryChannelDTO = {}) {
    const q = useIssuanceChannelList(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
