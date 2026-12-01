import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { QueryUnitConversionDTO, QueryConvertUnitDTO, RequestCreateUnitConversionDTO, RequestUpdateUnitConversionDTO, ResponseUnitConversionDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { UNIT_CONVERSION_KEY, unitConversionQueries } from "./unit-conversion.queries";
import * as service from "./unit-conversion.service";

export function useUnitConversionList(params: Omit<QueryUnitConversionDTO, "page" | "take">) {
    return useInfiniteQuery(unitConversionQueries.infiniteList(params));
}
export function useUnitConversionDetail(id: number | null) {
    return useQuery(unitConversionQueries.detail(id));
}
export function useUnitConversionConvert(id: number | null, params: QueryConvertUnitDTO | null) {
    return useQuery(unitConversionQueries.convert(id, params));
}
export function useFormUnitConversion() {
    const qc = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const invalidate = () => { void qc.invalidateQueries({ queryKey: [UNIT_CONVERSION_KEY], type: "all" }); };
    const create = useMutation<ResponseUnitConversionDTO, ApiClientError, RequestCreateUnitConversionDTO>({
        mutationFn: (body) => service.create(body),
        onSuccess: () => { notify({ title: "Tambah Konversi", message: "Konversi berhasil ditambahkan" }); invalidate(); },
    });
    const update = useMutation<ResponseUnitConversionDTO, ApiClientError, { id: number; body: RequestUpdateUnitConversionDTO }>({
        mutationFn: ({ id, body }) => service.update(id, body),
        onSuccess: () => { notify({ title: "Ubah Konversi", message: "Konversi berhasil diperbarui" }); invalidate(); },
    });
    return { create, update };
}
export function useActionUnitConversion() {
    const qc = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const deleteUnitConversion = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => service.deleteUnitConversion(id),
        onSuccess: () => { notify({ title: "Hapus Konversi", message: "Konversi dihapus" }); void qc.invalidateQueries({ queryKey: [UNIT_CONVERSION_KEY], type: "all" }); },
        onError: (error) => setError({ message: error instanceof ApiClientError ? error.message : "Gagal menghapus konversi. Coba lagi." }),
    });
    return { deleteUnitConversion };
}
