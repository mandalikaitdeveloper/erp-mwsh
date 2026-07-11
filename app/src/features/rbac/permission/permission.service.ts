import { apiFetch } from "@/lib/api";
import type { PermissionCatalogItemDTO } from "./permission.schema";

const BASE = "/rbac/permissions";

// Read-only catalog. Gated by `system:position:manage`.
export const list = (): Promise<PermissionCatalogItemDTO[]> => apiFetch(BASE);
