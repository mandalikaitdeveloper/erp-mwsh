import { apiFetch } from "@/lib/api";
import type { ResponseWarehouseMyTasksCountDTO } from "@erp/shared/warehouse/warehouse.schema";

const BASE = "/warehouse/my-tasks";

/** GET /warehouse/my-tasks/count: the menu badge counts of "Perlu Tindakan Saya" (BR17, C8). */
export const count = (): Promise<ResponseWarehouseMyTasksCountDTO> =>
    apiFetch<ResponseWarehouseMyTasksCountDTO>(`${BASE}/count`);
