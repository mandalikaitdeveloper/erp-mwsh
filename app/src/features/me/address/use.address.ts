import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import * as meAddressService from "./address.service";
import { meAddressQueries } from "./address.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { FetchError, type ResponseError } from "@/lib/utils/error";
import type {
    RequestCreateAddressDTO,
    RequestUpdateAddressDTO,
    ResponseAddressItemDTO,
} from "./address.schema";

export function useMeAddress() {
    return useQuery(meAddressQueries.list());
}

export function useFormMeAddress() {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();

    const create = useMutation<ResponseAddressItemDTO, ResponseError, RequestCreateAddressDTO>({
        mutationFn: (body) => meAddressService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Alamat", message: "Berhasil menambahkan alamat baru" });
            queryClient.invalidateQueries({ queryKey: ["me.address"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    const update = useMutation<
        ResponseAddressItemDTO,
        ResponseError,
        { id: string; body: RequestUpdateAddressDTO }
    >({
        mutationFn: ({ id, body }) => meAddressService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Update Alamat", message: "Berhasil memperbarui alamat" });
            queryClient.invalidateQueries({ queryKey: ["me.address"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    const remove = useMutation<void, ResponseError, string>({
        mutationFn: (id) => meAddressService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Alamat", message: "Berhasil menghapus alamat" });
            queryClient.invalidateQueries({ queryKey: ["me.address"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    const setDefault = useMutation<ResponseAddressItemDTO, ResponseError, string>({
        mutationFn: (id) => meAddressService.setDefault(id),
        onSuccess: () => {
            setNotif({ title: "Alamat Utama", message: "Berhasil mengatur alamat utama" });
            queryClient.invalidateQueries({ queryKey: ["me.address"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { create, update, remove, setDefault };
}
