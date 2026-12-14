import { z } from "zod";

// Scope client integrasi — registry terpisah dari PermissionKey user (spec D7).
// S4-1 BR19 removed the three purchase order read scopes with their endpoints.
export const INTEGRATION_SCOPES = [
  "integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write",
  "integration:warehouse:read", "integration:outlet:read", "integration:forecast-group:read",
] as const;

export const IntegrationScopeSchema = z.enum(INTEGRATION_SCOPES);
export type IntegrationScopeDTO = z.infer<typeof IntegrationScopeSchema>;

export const isIntegrationScope = (value: string): value is IntegrationScopeDTO =>
  IntegrationScopeSchema.safeParse(value).success;
