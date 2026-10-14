import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as chargeCategoryService from "./charge-category.service";
import { CHARGE_CATEGORY_KEY, chargeCategoryQueries } from "./charge-category.queries";
import {
    type QueryChargeCategoryDTO,
    type RequestChargeCategoryDTO,
    type ResponseChargeCategoryDTO,
} from "@erp/shared/master/charge-category/charge-category.schema";

export function useChargeCategory(params?: QueryChargeCategoryDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const list = useQuery({
        queryKey: chargeCategoryQueries.list(params ?? {}).queryKey,
        queryFn: params && !validId ? chargeCategoryQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: chargeCategoryQueries.detail(validId ? id : 0).queryKey,
        queryFn: validId && !params ? chargeCategoryQueries.detail(id).queryFn : skipToken,
    });
    return {
        chargeCategories: list.data,
        chargeCategory: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            await Promise.all([list.refetch(), detail.refetch()]);
        },
    };
}

export function useFormChargeCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: [CHARGE_CATEGORY_KEY], type: "all" });

    const create = useMutation<ResponseChargeCategoryDTO, ApiClientError, RequestChargeCategoryDTO>({
        mutationKey: [CHARGE_CATEGORY_KEY, "create"],
        mutationFn: (body) => chargeCategoryService.create(body),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya berhasil ditambahkan" });
            void invalidate();
        },
    });
    const update = useMutation<ResponseChargeCategoryDTO, ApiClientError, { id: number; body: Partial<RequestChargeCategoryDTO> }>({
        mutationKey: [CHARGE_CATEGORY_KEY, "update"],
        mutationFn: ({ id, body }) => chargeCategoryService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya berhasil diperbarui" });
            void invalidate();
        },
    });
    return { create, update };
}

export function useActionChargeCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const remove = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => chargeCategoryService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya dihapus" });
            void qc.invalidateQueries({ queryKey: [CHARGE_CATEGORY_KEY], type: "all" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus jenis biaya" }),
    });
    return { remove };
}

export function useChargeCategoryQuery(params: QueryChargeCategoryDTO) {
    const q = useChargeCategory(params);
    return { data: q.chargeCategories?.items ?? [], meta: q.chargeCategories, ...q };
}
