import { apiFetch } from "@/lib/api";
import type { ListWarehouseData, QueryWarehouseDTO } from "./warehouse.schema";

const BASE = "/master/warehouse";

export const listWarehouse = (query: QueryWarehouseDTO = {}): Promise<ListWarehouseData> =>
    apiFetch(BASE, { searchParams: query });
