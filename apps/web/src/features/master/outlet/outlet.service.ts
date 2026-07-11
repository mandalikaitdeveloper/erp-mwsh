import { apiFetch } from "@/lib/api";
import type { OutletTypeDTO } from "@/shared/types";

const BASE = "/master/outlet";

export interface ResponseOutletDTO {
    id: number;
    code: string;
    name: string;
    type: string;
    phone: string | null;
}

export type ListOutletData = { data: ResponseOutletDTO[]; len: number };

export interface QueryOutletDTO {
    type?: OutletTypeDTO;
    search?: string;
    take?: number;
    page?: number;
}

export const listOutlet = (query: QueryOutletDTO = {}): Promise<ListOutletData> =>
    apiFetch(BASE, { searchParams: query as Record<string, string | number | boolean | null | undefined> });
