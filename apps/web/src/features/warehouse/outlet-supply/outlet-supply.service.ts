import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryOutletDTO, ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";
import type { RequestWarehouseOutletSupplyDTO, ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

// Options of the dialog "Ubah Outlet yang Disuplai" (ui.md → Dialog, api.md C3).
// The Outlet list is the existing `GET /outlet`; this feature reads it itself (N6).
export const listOutletOptions = (): Promise<PaginatedResponse<ResponseOutletDTO, QueryOutletDTO>> =>
    apiFetch<PaginatedResponse<ResponseOutletDTO, QueryOutletDTO>>("/outlet", { searchParams: { take: 500 } });

// The body is the full next Outlet set of this Warehouse (api.md C3, BR9).
export const saveOutletSupplies = (slug: string, body: RequestWarehouseOutletSupplyDTO): Promise<ResponseWarehouseDTO> =>
    apiFetch<ResponseWarehouseDTO>(`/warehouse/${slug}/outlet-supplies`, { method: "PUT", json: body });
