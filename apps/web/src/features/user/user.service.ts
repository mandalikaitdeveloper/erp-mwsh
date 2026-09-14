import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryUserDTO,
    ResponseUserDTO,
} from "./user.schema";
import { ResponseUserSchema } from "./user.schema";
import type { RequestUserDTO } from "./user.schema";

export type CreateUserDTO = Omit<RequestUserDTO, "status">;
export type UpdateProfileDTO = Partial<Pick<RequestUserDTO, "first_name" | "last_name">>;
export type ChangePositionDTO = Pick<RequestUserDTO, "position_id">;
export type ChangeStatusDTO = Pick<RequestUserDTO, "status">;

type ResponseUserListDTO = PaginatedResponse<ResponseUserDTO, QueryUserDTO>;

const BASE = "/users";

export const list = async (params: QueryUserDTO = {}): Promise<ResponseUserListDTO> => {
    const payload: unknown = await apiFetch(BASE, {
        searchParams: {
            search: params.search,
            position_id: params.position_id,
            status: params.status,
            page: params.page as number | undefined,
            take: params.take as number | undefined,
        },
    });
    if (!payload || typeof payload !== "object" || !("items" in payload)) {
        throw new Error("Respons daftar user tidak valid");
    }
    const value = payload as Record<string, unknown>;
    return {
        ...(value as Omit<ResponseUserListDTO, "items">),
        items: Array.isArray(value.items) ? value.items.map((item) => ResponseUserSchema.parse(item)) : [],
    };
};

export const detail = async (id: string): Promise<ResponseUserDTO> =>
    ResponseUserSchema.parse(await apiFetch<unknown>(`${BASE}/${id}`));

export const create = async (body: CreateUserDTO): Promise<ResponseUserDTO> =>
    ResponseUserSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body }));

export const updateProfile = (
    id: string,
    body: UpdateProfileDTO,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/profile`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const changePosition = (
    id: string,
    body: ChangePositionDTO,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/position`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const changeStatus = (
    id: string,
    body: ChangeStatusDTO,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/status`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const resetPassword = (id: string, password: string): Promise<{ success: true }> =>
    apiFetch<{ success: true }>(`${BASE}/${id}/reset-password`, {
        method: "POST",
        json: { password },
    });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
