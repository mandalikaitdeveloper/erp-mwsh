import { apiFetch } from "@/lib/api";
import type { RequestItemSuppliersDTO, ResponseItemSuppliersDTO } from "@erp/shared/inventory/item/item.schema";

const BASE = "/inventory/fg";

// Supplier & Harga of an FG-only item (IM26). Reads need `inventory:fg:read`, writes `inventory:fg:write`.
export const suppliers = (slug: string): Promise<ResponseItemSuppliersDTO> =>
    apiFetch<ResponseItemSuppliersDTO>(`${BASE}/${slug}/suppliers`);

export const updateSuppliers = (slug: string, body: RequestItemSuppliersDTO): Promise<ResponseItemSuppliersDTO> =>
    apiFetch<ResponseItemSuppliersDTO>(`${BASE}/${slug}/suppliers`, { method: "PUT", json: body });
