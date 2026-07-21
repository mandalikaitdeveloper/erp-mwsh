import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import * as meService from "./me.service";
import { meQueries } from "./me.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { FetchError, type ResponseError } from "@/lib/utils/error";
import type {
    RequestMePasswordDTO as RequestChangePasswordDTO,
    RequestMeProfileDTO as RequestUpdateProfileDTO,
    ResponseMeProfileDTO,
    ResponsePhotoDTO,
} from "@erp/shared/me/me.schema";

export function useMe() {
    return useQuery(meQueries.profile());
}

export function useFormMe() {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();

    const updateProfile = useMutation<ResponseMeProfileDTO, ResponseError, RequestUpdateProfileDTO>(
        {
            mutationFn: (body) => meService.updateProfile(body),
            onSuccess: () => {
                setNotif({ title: "Update Profil", message: "Berhasil memperbarui profil" });
                queryClient.invalidateQueries({ queryKey: ["me"] });
            },
            onError: (err) => FetchError(err, setErr),
        },
    );

    const changePassword = useMutation<void, ResponseError, RequestChangePasswordDTO>({
        mutationFn: (body) => meService.changePassword(body),
        onSuccess: () => {
            setNotif({ title: "Ganti Password", message: "Berhasil mengganti password" });
        },
        onError: (err) => FetchError(err, setErr),
    });

    const uploadPhoto = useMutation<ResponsePhotoDTO, ResponseError, File>({
        mutationFn: (file) => meService.uploadPhoto(file),
        onSuccess: () => {
            setNotif({ title: "Upload Foto", message: "Berhasil mengunggah foto profil" });
            queryClient.invalidateQueries({ queryKey: ["me"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    const deletePhoto = useMutation<void, ResponseError, void>({
        mutationFn: () => meService.deletePhoto(),
        onSuccess: () => {
            setNotif({ title: "Hapus Foto", message: "Berhasil menghapus foto profil" });
            queryClient.invalidateQueries({ queryKey: ["me"] });
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { updateProfile, changePassword, uploadPhoto, deletePhoto };
}
