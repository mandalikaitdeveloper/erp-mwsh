import { useMutation, useQuery, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as anchorGroupService from "./anchor-group.service";
import { ANCHOR_GROUP_KEY, anchorGroupQueries } from "./anchor-group.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import type {
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupPreviewDTO,
    RequestRmAnchorGroupDTO,
    ResponseRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";

/* ─── READ HOOKS ───────────────────────────────────────────────────────────── */

export function useAnchorGroup(params?: QueryRmAnchorGroupDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const isListActive = Boolean(params && !validId);
    const isDetailActive = Boolean(validId && !params);

    const list = useQuery({
        queryKey: anchorGroupQueries.list(params ?? {}).queryKey,
        queryFn: isListActive && params ? anchorGroupQueries.list(params).queryFn : skipToken,
    });

    const detail = useQuery({
        queryKey: anchorGroupQueries.detail(validId && typeof id === "number" ? id : 0).queryKey,
        queryFn: isDetailActive && typeof id === "number" ? anchorGroupQueries.detail(id).queryFn : skipToken,
    });

    return {
        anchorGroups: list.data,
        anchorGroup: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useAnchorGroups(params?: QueryRmAnchorGroupDTO) {
    return useQuery(anchorGroupQueries.list(params ?? {}));
}

export function useAnchorGroupDetail(id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    return useQuery({
        queryKey: anchorGroupQueries.detail(validId && typeof id === "number" ? id : 0).queryKey,
        queryFn: validId && typeof id === "number" ? anchorGroupQueries.detail(id).queryFn : skipToken,
    });
}

export function useAnchorGroupPreview(id?: number, params?: QueryRmAnchorGroupPreviewDTO) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const validParams = Boolean(params && params.month && params.year);
    return useQuery({
        queryKey: anchorGroupQueries.preview(validId && typeof id === "number" ? id : 0, params ?? { month: 1, year: 2026 }).queryKey,
        queryFn: validId && typeof id === "number" && validParams && params ? anchorGroupQueries.preview(id, params).queryFn : skipToken,
    });
}

export function useAnchorGroupQuery(params?: QueryRmAnchorGroupDTO) {
    const query = useAnchorGroups(params);
    return {
        items: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        refetch: query.refetch,
    };
}

/* ─── WRITE HOOKS ──────────────────────────────────────────────────────────── */

export function useFormAnchorGroupCreate() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    return useMutation<ResponseRmAnchorGroupDTO, ApiClientError, RequestRmAnchorGroupDTO>({
        mutationKey: [ANCHOR_GROUP_KEY, "create"],
        mutationFn: (body) => anchorGroupService.create(body),
        onSuccess: () => {
            setNotif({ title: "Grup Anchor", message: "Grup anchor berhasil ditambahkan" });
            void qc.invalidateQueries({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
        },
    });
}

export function useFormAnchorGroupUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    return useMutation<ResponseRmAnchorGroupDTO, ApiClientError, { id: number; body: RequestRmAnchorGroupDTO }>({
        mutationKey: [ANCHOR_GROUP_KEY, "update"],
        mutationFn: ({ id, body }) => anchorGroupService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Grup Anchor", message: "Grup anchor berhasil diperbarui" });
            void qc.invalidateQueries({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
        },
    });
}

export function useFormAnchorGroup() {
    const create = useFormAnchorGroupCreate();
    const update = useFormAnchorGroupUpdate();
    return { create, update };
}

/* ─── ACTION HOOKS ─────────────────────────────────────────────────────────── */

export function useActionAnchorGroupDelete() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<void, ApiClientError, number>({
        mutationKey: [ANCHOR_GROUP_KEY, "delete"],
        mutationFn: (id) => anchorGroupService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Grup Anchor", message: "Grup anchor berhasil dihapus" });
            void qc.invalidateQueries({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus grup anchor" });
        },
    });
}

export function useActionAnchorGroup() {
    const remove = useActionAnchorGroupDelete();
    return { remove };
}

/* ─── TABLE STATE HOOK ─────────────────────────────────────────────────────── */

export { useAnchorGroupTableState } from "./use.settings";
