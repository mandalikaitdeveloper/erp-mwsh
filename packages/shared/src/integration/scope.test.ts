import { expect, test } from "bun:test";
import { INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope } from "./scope.js";

test("registry lists the catalog, outlet stock, stock write, warehouse, outlet, and forecast group scopes", () => {
  expect(INTEGRATION_SCOPES).toEqual([
    "integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write",
    "integration:warehouse:read", "integration:outlet:read", "integration:forecast-group:read",
  ]);
});

test("the outlet read scope is a registry scope beside outlet stock, and a near-miss is not", () => {
  expect(IntegrationScopeSchema.safeParse("integration:outlet:read").success).toBe(true);
  expect(isIntegrationScope("integration:outlet:read")).toBe(true);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:outlet:write")).toBe(false);
  expect(isIntegrationScope("drp:outlet:read")).toBe(false);
});

test("the forecast group read scope is a registry scope, and a near-miss is not (BR3)", () => {
  expect(IntegrationScopeSchema.safeParse("integration:forecast-group:read").success).toBe(true);
  expect(isIntegrationScope("integration:forecast-group:read")).toBe(true);
  expect(isIntegrationScope("integration:forecast-group:write")).toBe(false);
  expect(isIntegrationScope("integration:forecast-groups:read")).toBe(false);
  expect(isIntegrationScope("drp:fg-grouping:read")).toBe(false);
});

test("the warehouse read scope is a registry scope, and a near-miss is not", () => {
  expect(IntegrationScopeSchema.safeParse("integration:warehouse:read").success).toBe(true);
  expect(isIntegrationScope("integration:warehouse:read")).toBe(true);
  expect(isIntegrationScope("integration:warehouse:write")).toBe(false);
  expect(isIntegrationScope("drp:warehouse:read")).toBe(false);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:outlet-stock:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:stock:write").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("purchase:po:local:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("outlet:stock:read").success).toBe(false);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});

test("S4-1 BR19: the purchase order read scopes are not registry scopes", () => {
  for (const scope of [
    "integration:purchase-order:fragrance:read", "integration:purchase-order:import:read",
    "integration:purchase-order:local:read", "integration:purchase-order:read",
  ]) {
    expect(isIntegrationScope(scope), scope).toBe(false);
  }
});
