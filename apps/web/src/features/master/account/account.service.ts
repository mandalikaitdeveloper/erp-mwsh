import { apiFetch } from "@/lib/api";
import type { QueryAccountDTO, ResponseAccountListItemDTO } from "./account.schema";

const BASE = "/master/account";

export const list = (
    params?: QueryAccountDTO,
): Promise<{ data: ResponseAccountListItemDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });
