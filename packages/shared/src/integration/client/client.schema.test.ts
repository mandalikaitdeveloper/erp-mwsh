import { expect, test } from "bun:test";
import {
  ParamIntegrationApiKeySchema,
  QueryIntegrationClientSchema,
  RequestIntegrationApiKeySchema,
  RequestIntegrationClientSchema,
  ResponseIntegrationApiKeyCreatedSchema,
  ResponseIntegrationClientSchema,
  ResponseIntegrationClientDetailSchema,
  QueryIntegrationStockLocationOptionSchema,
  ResponseIntegrationStockLocationOptionSchema,
  MAX_INTEGRATION_STOCK_OUTLETS,
} from "./client.schema.js";

const validClient = { code: "pos_main", name: "POS Utama", scopes: ["integration:catalog:read"] };

test("client code is lowercase snake and immutable-safe", () => {
  expect(RequestIntegrationClientSchema.safeParse(validClient).success).toBe(true);
  for (const code of ["POS", "pos-main", "p", "pos main", ""]) {
    expect(RequestIntegrationClientSchema.safeParse({ ...validClient, code }).success).toBe(false);
  }
});

test("scopes must be non-empty, known, and unique", () => {
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: [] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: ["system:integration:read"] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: ["integration:catalog:read", "integration:catalog:read"] }).success).toBe(false);
});

test("BR12: create and update accept any subset of the PO category scopes and drop a form-only group field", () => {
  const update = RequestIntegrationClientSchema.omit({ code: true }).partial();
  const subsets = [
    ["integration:purchase-order:local:read"],
    ["integration:purchase-order:fragrance:read", "integration:purchase-order:import:read"],
    ["integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"],
    ["integration:catalog:read"],
  ];
  for (const scopes of subsets) {
    expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes }).success, scopes.join(",")).toBe(true);
    expect(update.safeParse({ scopes }).success, scopes.join(",")).toBe(true);
  }
  const withGroup = { ...validClient, scopes: ["integration:purchase-order:local:read"], purchase_order_enabled: true };
  expect(RequestIntegrationClientSchema.parse(withGroup)).not.toHaveProperty("purchase_order_enabled");
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: ["integration:purchase-order:read"] }).success).toBe(false);
});

test("update body is the partial request without code", () => {
  const update = RequestIntegrationClientSchema.omit({ code: true }).partial();
  expect(update.safeParse({ name: "POS Baru" }).success).toBe(true);
  expect(update.parse({ code: "hijack", name: "X1" })).not.toHaveProperty("code");
});

test("query numbers come from URL strings without coercion", () => {
  expect(QueryIntegrationClientSchema.parse({ page: "2", take: "10", status: "ACTIVE" })).toMatchObject({ page: 2, take: 10, status: "ACTIVE" });
  expect(QueryIntegrationClientSchema.safeParse({ take: "1000" }).success).toBe(false);
});

test("api key expiry must be a future ISO date-time or null", () => {
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: null }).success).toBe(true);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: new Date(Date.now() + 86_400_000).toISOString() }).success).toBe(true);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: "2000-01-01T00:00:00Z" }).success).toBe(false);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: "besok" }).success).toBe(false);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "" }).success).toBe(false);
});

test("key param prefix is exactly 8 lowercase alphanumerics", () => {
  expect(ParamIntegrationApiKeySchema.safeParse({ code: "pos", prefix: "k7f3a9c2" }).success).toBe(true);
  expect(ParamIntegrationApiKeySchema.safeParse({ code: "pos", prefix: "K7F3A9C2" }).success).toBe(false);
});

const key = {
  key_prefix: "k7f3a9c2", label: "prod", status: "ACTIVE", expires_at: null, revoked_at: null, revoked_by: null,
  last_used_at: null, last_used_ip: null, created_by: "admin@test.local", created_at: "2026-10-15T00:00:00.000Z",
};

test("responses are strict: hashes never pass", () => {
  const client = {
    code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
    active_key_count: 1, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", api_keys: [key],
  };
  expect(ResponseIntegrationClientSchema.safeParse(client).success).toBe(true);
  expect(ResponseIntegrationClientSchema.safeParse({ ...client, api_keys: [{ ...key, key_hash: "x" }] }).success).toBe(false);
  expect(ResponseIntegrationApiKeyCreatedSchema.safeParse({ ...key, api_key: "erp_k7f3a9c2_x" }).success).toBe(true);
  expect(ResponseIntegrationApiKeyCreatedSchema.safeParse({ ...key, api_key: "erp_x", key_hash: "x" }).success).toBe(false);
});

test("stock_outlet_codes is optional, 0 to 500 unique trimmed outlet codes (BR5)", () => {
  const codes = (count: number) => Array.from({ length: count }, (_, i) => `OUT-${i}`);
  expect(MAX_INTEGRATION_STOCK_OUTLETS).toBe(500);
  expect(RequestIntegrationClientSchema.parse(validClient)).not.toHaveProperty("stock_outlet_codes");
  expect(RequestIntegrationClientSchema.parse({ ...validClient, stock_outlet_codes: [] }).stock_outlet_codes).toEqual([]);
  expect(RequestIntegrationClientSchema.parse({ ...validClient, stock_outlet_codes: [" MKG "] }).stock_outlet_codes).toEqual(["MKG"]);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, stock_outlet_codes: codes(500) }).success).toBe(true);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, stock_outlet_codes: codes(501) }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, stock_outlet_codes: ["MKG", "MKG"] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, stock_outlet_codes: [""] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, stock_outlet_codes: ["X".repeat(51)] }).success).toBe(false);
  const update = RequestIntegrationClientSchema.omit({ code: true }).partial();
  expect(update.parse({ stock_outlet_codes: ["MKG"] })).toEqual({ stock_outlet_codes: ["MKG"] });
  // The slug field of the first draft is gone: it is stripped like any unknown key.
  expect(update.parse({ stock_outlet_slugs: ["kemang"] })).toEqual({});
});

test("the detail response adds stock_outlets and stays strict; the list item does not carry it", () => {
  const client = {
    code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:stock:write"], status: "ACTIVE",
    active_key_count: 0, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", api_keys: [],
  };
  const outlet = { code: "MKG", name: "Mandalika Kemang" };
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...client, stock_outlets: [outlet] }).success).toBe(true);
  expect(ResponseIntegrationClientDetailSchema.safeParse(client).success).toBe(false);
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...client, stock_outlets: [{ ...outlet, id: "x" }] }).success).toBe(false);
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...client, stock_outlets: [{ ...outlet, slug: "kemang" }] }).success).toBe(false);
  expect(ResponseIntegrationClientSchema.safeParse({ ...client, stock_outlets: [outlet] }).success).toBe(false);
});

test("the outlet option search pages by 20 with take at most 100 (D10, FD04)", () => {
  const Q = QueryIntegrationStockLocationOptionSchema;
  expect(Q.parse({})).toEqual({ page: 1, take: 20 });
  expect(Q.parse({ search: " kem ", page: "2", take: "100" })).toEqual({ search: "kem", page: 2, take: 100 });
  expect(Q.safeParse({ take: "101" }).success).toBe(false);
  expect(Q.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  const option = { code: "MKG", name: "Mandalika Kemang", assigned_client_code: null };
  expect(ResponseIntegrationStockLocationOptionSchema.safeParse(option).success).toBe(true);
  expect(ResponseIntegrationStockLocationOptionSchema.safeParse({ ...option, assigned_client_code: "pos_uji" }).success).toBe(true);
  expect(ResponseIntegrationStockLocationOptionSchema.safeParse({ ...option, id: "x" }).success).toBe(false);
});
