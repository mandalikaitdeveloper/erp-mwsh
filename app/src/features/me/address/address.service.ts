import { apiFetch } from "@/lib/api";
import type {
    RequestCreateAddressDTO,
    RequestUpdateAddressDTO,
    ResponseAddressItemDTO,
    ResponseAddressListDTO,
} from "./address.schema";

const BASE_PATH = "/me/addresses";

export const list = async (): Promise<ResponseAddressListDTO> => {
    try {
        return await apiFetch<ResponseAddressListDTO>(BASE_PATH);
    } catch (error) {
        throw error;
    }
};

export const create = async (body: RequestCreateAddressDTO): Promise<ResponseAddressItemDTO> => {
    try {
        return await apiFetch<ResponseAddressItemDTO>(BASE_PATH, {
            method: "POST",
            json: body,
        });
    } catch (error) {
        throw error;
    }
};

export const update = async (
    id: string,
    body: RequestUpdateAddressDTO,
): Promise<ResponseAddressItemDTO> => {
    try {
        return await apiFetch<ResponseAddressItemDTO>(`${BASE_PATH}/${id}`, {
            method: "PATCH",
            json: body,
        });
    } catch (error) {
        throw error;
    }
};

export const remove = async (id: string): Promise<void> => {
    try {
        await apiFetch<void>(`${BASE_PATH}/${id}`, {
            method: "DELETE",
        });
    } catch (error) {
        throw error;
    }
};

export const setDefault = async (id: string): Promise<ResponseAddressItemDTO> => {
    try {
        return await apiFetch<ResponseAddressItemDTO>(`${BASE_PATH}/${id}/default`, {
            method: "PATCH",
        });
    } catch (error) {
        throw error;
    }
};
