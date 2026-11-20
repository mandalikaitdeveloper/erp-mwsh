import { z } from "zod";
import { PurchaseOrderCategory, type PurchaseOrderCategoryDTO } from "../enums.js";

// Scope client integrasi — registry terpisah dari PermissionKey user (spec D7).
export const INTEGRATION_SCOPES = [
  "integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write",
  "integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read",
  "integration:warehouse:read", "integration:outlet:read", "integration:forecast-group:read",
] as const;

export const IntegrationScopeSchema = z.enum(INTEGRATION_SCOPES);
export type IntegrationScopeDTO = z.infer<typeof IntegrationScopeSchema>;

export const isIntegrationScope = (value: string): value is IntegrationScopeDTO =>
  IntegrationScopeSchema.safeParse(value).success;

// One scope per PO category (docs/modules/integration/purchase-order BR2). The API filter and the
// client dialog group read this one map.
export const INTEGRATION_PURCHASE_ORDER_SCOPES = {
  FRAGRANCE: "integration:purchase-order:fragrance:read",
  IMPORT: "integration:purchase-order:import:read",
  LOCAL: "integration:purchase-order:local:read",
} as const satisfies Record<PurchaseOrderCategoryDTO, IntegrationScopeDTO>;

// The PO categories a client may read, in registry order. Empty = no PO access.
export const purchaseOrderCategoriesOfScopes = (scopes: readonly string[]): PurchaseOrderCategoryDTO[] =>
  PurchaseOrderCategory.filter((category) => scopes.includes(INTEGRATION_PURCHASE_ORDER_SCOPES[category]));
