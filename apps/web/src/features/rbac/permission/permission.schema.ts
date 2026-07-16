import { z } from "zod";

// 1:1 mirror of api-erp-flamboyan getAllPermissions() — GET /rbac/permissions
// returns a flat array of catalog entries grouped by `module`.
export const PermissionCatalogItemSchema = z.object({
    key: z.string(),
    description: z.string(),
    module: z.string(),
});
export type PermissionCatalogItemDTO = z.infer<typeof PermissionCatalogItemSchema>;

export const PermissionCatalogSchema = z.array(PermissionCatalogItemSchema);
export type PermissionCatalogDTO = z.infer<typeof PermissionCatalogSchema>;
