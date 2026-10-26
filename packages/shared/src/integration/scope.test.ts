import { expect, test } from "bun:test";
import { INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope } from "./scope.js";

test("registry lists the catalog and outlet stock read scopes and the stock write scope", () => {
  expect(INTEGRATION_SCOPES).toEqual(["integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write"]);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:outlet-stock:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:stock:write").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("outlet:stock:read").success).toBe(false);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});
