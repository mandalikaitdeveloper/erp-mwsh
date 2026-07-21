import { apiFetch } from "@/lib/api";
import type {
    RequestMePasswordDTO as RequestChangePasswordDTO,
    RequestMeProfileDTO as RequestUpdateProfileDTO,
    ResponseMeProfileDTO,
    ResponsePhotoDTO,
} from "@erp/shared/me/me.schema";

export const getProfile = async (): Promise<ResponseMeProfileDTO> => {
    try {
        return await apiFetch<ResponseMeProfileDTO>("/me");
    } catch (error) {
        throw error;
    }
};

export const updateProfile = async (
    body: RequestUpdateProfileDTO,
): Promise<ResponseMeProfileDTO> => {
    try {
        return await apiFetch<ResponseMeProfileDTO>("/me", {
            method: "PATCH",
            json: body,
        });
    } catch (error) {
        throw error;
    }
};

export const changePassword = async (body: RequestChangePasswordDTO): Promise<void> => {
    try {
        await apiFetch<void>("/me/password", {
            method: "PATCH",
            json: body,
        });
    } catch (error) {
        throw error;
    }
};

export const uploadPhoto = async (file: File): Promise<ResponsePhotoDTO> => {
    try {
        const formData = new FormData();
        formData.append("file", file);
        return await apiFetch<ResponsePhotoDTO>("/me/photo", {
            method: "POST",
            formData,
        });
    } catch (error) {
        throw error;
    }
};

export const deletePhoto = async (): Promise<void> => {
    try {
        await apiFetch<void>("/me/photo", { method: "DELETE" });
    } catch (error) {
        throw error;
    }
};
