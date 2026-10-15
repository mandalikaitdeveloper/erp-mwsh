import { expect, test } from "bun:test";
import { INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope } from "./scope.js";

test("registry starts with the catalog read scope only", () => {
  expect(INTEGRATION_SCOPES).toEqual(["integration:catalog:read"]);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(isIntegrationScope("integration:catalog:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});
