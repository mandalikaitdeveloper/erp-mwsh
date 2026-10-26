import { z } from "zod";

// Scope client integrasi — registry terpisah dari PermissionKey user (spec D7).
export const INTEGRATION_SCOPES = ["integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write"] as const;

export const IntegrationScopeSchema = z.enum(INTEGRATION_SCOPES);
export type IntegrationScopeDTO = z.infer<typeof IntegrationScopeSchema>;

export const isIntegrationScope = (value: string): value is IntegrationScopeDTO =>
  IntegrationScopeSchema.safeParse(value).success;
