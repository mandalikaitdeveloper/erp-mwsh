import { z } from "zod";

// Array response — BE returns raw array, not {data: [...]}.
export const PermissionCatalogSchema = z.array(
  z.object({
    key: z.string(),
    description: z.string(),
    module: z.string(),
  })
);
export type PermissionCatalogDTO = z.infer<typeof PermissionCatalogSchema>;
