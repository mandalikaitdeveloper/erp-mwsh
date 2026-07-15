import { apiFetch } from "@/lib/api";
import type {
    ChangePositionDTO,
    ChangeStatusDTO,
    CreateUserDTO,
    QueryUserDTO,
    ResponseUserDTO,
    ResponseUserListDTO,
    UpdateProfileDTO,
} from "./user.schema";

const BASE = "/users";

export const list = (params: QueryUserDTO = {}): Promise<ResponseUserListDTO> =>
    apiFetch<ResponseUserListDTO>(BASE, {
        searchParams: {
            search: params.search,
            position_id: params.position_id,
            status: params.status,
            page: params.page as number | undefined,
            take: params.take as number | undefined,
        },
    });

export const detail = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}`);

export const create = (body: CreateUserDTO): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(BASE, { method: "POST", json: body });

export const updateProfile = (
    id: string,
    body: UpdateProfileDTO,
): Promise<Pick<ResponseUserDTO, "id" | "profile"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/profile`, { method: "PATCH", json: body });

export const changePosition = (
    id: string,
    body: ChangePositionDTO,
): Promise<Pick<ResponseUserDTO, "id" | "position"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/position`, { method: "PATCH", json: body });

export const changeStatus = (
    id: string,
    body: ChangeStatusDTO,
): Promise<Pick<ResponseUserDTO, "id" | "status"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

export const resetPassword = (id: string, password: string): Promise<{ success: true }> =>
    apiFetch<{ success: true }>(`${BASE}/${id}/reset-password`, {
        method: "POST",
        json: { password },
    });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });

export const suspend = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/suspend`, { method: "PATCH" });

export const unsuspend = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/unsuspend`, { method: "PATCH" });
