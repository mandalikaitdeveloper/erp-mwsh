import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { channelQueries } from "./channel.queries";
import * as channelService from "./channel.service";
import type { QueryIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";
import type {
    RequestIssuanceChannelDTO,
    ResponseIssuanceChannelDTO,
} from "@erp/shared/inventory/issuance/channel/channel.schema";
import { INVENTORY_FG_ISSUANCE_CHANNEL_KEY } from "./channel.queries";

const ROUTE_ID = "/(application)/inventory/issuance/channels/";
const ROUTE_PATH = "/inventory/issuance/channels/";

export function useIssuanceChannelList(params: QueryIssuanceChannelDTO = {}) {
    return useQuery(channelQueries.list(params));
}

export function useFormIssuanceChannel() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: [INVENTORY_FG_ISSUANCE_CHANNEL_KEY], type: "all" });

    const create = useMutation<ResponseIssuanceChannelDTO, ApiClientError, RequestIssuanceChannelDTO>({
        mutationKey: ["inventory.fg.issuance.channel", "create"],
        mutationFn: (body) => channelService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Channel", message: "Channel pengeluaran ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseIssuanceChannelDTO,
        ApiClientError,
        { id: number; body: Partial<Omit<RequestIssuanceChannelDTO, "code">> }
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
        qc.invalidateQueries({ queryKey: [INVENTORY_FG_ISSUANCE_CHANNEL_KEY], type: "all" });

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
    const search = useSearch({ from: ROUTE_ID }) as QueryIssuanceChannelDTO;
    const patch = useCallback(
        (next: Partial<QueryIssuanceChannelDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev) => ({ ...prev, ...next }) as never,
            }),
        [navigate],
    );

    const queryParams = useMemo<QueryIssuanceChannelDTO>(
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

export function useIssuanceChannelQuery(params: QueryIssuanceChannelDTO = {}) {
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
