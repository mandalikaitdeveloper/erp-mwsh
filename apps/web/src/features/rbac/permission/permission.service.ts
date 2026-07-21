import { apiFetch } from "@/lib/api";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";

const BASE = "/rbac/permissions";

// Read-only catalog. Gated by `system:position:manage`.
export const list = (): Promise<ResponsePermissionItemDTO[]> => apiFetch(BASE);
