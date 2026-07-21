import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryUserDTO,
    ResponseUserDTO,
} from "./user.schema";
import type { RequestUserDTO } from "./user.schema";

export type CreateUserDTO = Omit<RequestUserDTO, "status">;
export type UpdateProfileDTO = Partial<Pick<RequestUserDTO, "first_name" | "last_name">>;
export type ChangePositionDTO = Pick<RequestUserDTO, "position_id">;
export type ChangeStatusDTO = Pick<RequestUserDTO, "status">;

type ResponseUserListDTO = PaginatedResponse<ResponseUserDTO, QueryUserDTO>;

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
