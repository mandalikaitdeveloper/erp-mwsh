import { expect, test } from "bun:test";
import {
  INTEGRATION_PURCHASE_ORDER_SCOPES, INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope,
  purchaseOrderCategoriesOfScopes,
} from "./scope.js";

test("registry lists the catalog, outlet stock, stock write, the three PO category scopes, warehouse, outlet, and forecast group", () => {
  expect(INTEGRATION_SCOPES).toEqual([
    "integration:catalog:read", "integration:outlet-stock:read", "integration:stock:write",
    "integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read",
    "integration:warehouse:read", "integration:outlet:read", "integration:forecast-group:read",
  ]);
});

test("the outlet read scope is a registry scope beside outlet stock, and a near-miss is not", () => {
  expect(IntegrationScopeSchema.safeParse("integration:outlet:read").success).toBe(true);
  expect(isIntegrationScope("integration:outlet:read")).toBe(true);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:outlet:write")).toBe(false);
  expect(isIntegrationScope("drp:outlet:read")).toBe(false);
  expect(purchaseOrderCategoriesOfScopes(["integration:outlet:read"])).toEqual([]);
});

test("the forecast group read scope is a registry scope, and a near-miss is not (BR3)", () => {
  expect(IntegrationScopeSchema.safeParse("integration:forecast-group:read").success).toBe(true);
  expect(isIntegrationScope("integration:forecast-group:read")).toBe(true);
  expect(isIntegrationScope("integration:forecast-group:write")).toBe(false);
  expect(isIntegrationScope("integration:forecast-groups:read")).toBe(false);
  expect(isIntegrationScope("drp:fg-grouping:read")).toBe(false);
  expect(purchaseOrderCategoriesOfScopes(["integration:forecast-group:read"])).toEqual([]);
});

test("the warehouse read scope is a registry scope, and a near-miss is not", () => {
  expect(IntegrationScopeSchema.safeParse("integration:warehouse:read").success).toBe(true);
  expect(isIntegrationScope("integration:warehouse:read")).toBe(true);
  expect(isIntegrationScope("integration:warehouse:write")).toBe(false);
  expect(isIntegrationScope("drp:warehouse:read")).toBe(false);
  expect(purchaseOrderCategoriesOfScopes(["integration:warehouse:read"])).toEqual([]);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:outlet-stock:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:stock:write").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:purchase-order:local:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:purchase-order:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("purchase:po:local:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("outlet:stock:read").success).toBe(false);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});

test("each PO category maps to one registry scope", () => {
  expect(INTEGRATION_PURCHASE_ORDER_SCOPES).toEqual({
    FRAGRANCE: "integration:purchase-order:fragrance:read",
    IMPORT: "integration:purchase-order:import:read",
    LOCAL: "integration:purchase-order:local:read",
  });
  for (const scope of Object.values(INTEGRATION_PURCHASE_ORDER_SCOPES)) expect(isIntegrationScope(scope)).toBe(true);
});

test("PO categories of a client follow its scopes, in registry order", () => {
  expect(purchaseOrderCategoriesOfScopes(["integration:catalog:read"])).toEqual([]);
  expect(purchaseOrderCategoriesOfScopes(["integration:purchase-order:local:read"])).toEqual(["LOCAL"]);
  expect(purchaseOrderCategoriesOfScopes([
    "integration:purchase-order:local:read", "integration:catalog:read", "integration:purchase-order:fragrance:read",
  ])).toEqual(["FRAGRANCE", "LOCAL"]);
  expect(purchaseOrderCategoriesOfScopes([...INTEGRATION_SCOPES])).toEqual(["FRAGRANCE", "IMPORT", "LOCAL"]);
});
