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
  MAX_ACTIVE_INTEGRATION_SSO_SECRETS,
  MAX_SSO_REDIRECT_URIS,
  ParamIntegrationSsoSecretSchema,
  RequestIntegrationSsoSecretSchema,
  RequestIntegrationSsoSettingsSchema,
  ResponseIntegrationSsoSecretCreatedSchema,
  ResponseIntegrationSsoSecretSchema,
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

// The SSO part of a client detail when SSO is off (docs/modules/sso/api.md → Integration client admin).
const ssoOff = {
  sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [] as string[],
  sso_backchannel_logout_uri: null, sso_launch_url: null, sso_secrets: [] as unknown[],
};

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
  const detail = { ...client, ...ssoOff };
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...detail, stock_outlets: [outlet] }).success).toBe(true);
  expect(ResponseIntegrationClientDetailSchema.safeParse(detail).success).toBe(false);
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...detail, stock_outlets: [{ ...outlet, id: "x" }] }).success).toBe(false);
  expect(ResponseIntegrationClientDetailSchema.safeParse({ ...detail, stock_outlets: [{ ...outlet, slug: "kemang" }] }).success).toBe(false);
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

// The request body: the server sets the access key (BR6), so the body has no such field.
const ssoOn = {
  sso_enabled: true,
  sso_redirect_uris: ["https://drp.example.com/auth/callback"],
  sso_backchannel_logout_uri: "https://drp.example.com/auth/backchannel-logout",
  sso_launch_url: "https://drp.example.com/login/erp",
};
// The detail response keeps the access key.
const ssoOnDetail = { ...ssoOn, sso_access_permission: "sso:drp:access" };

test("AC9b: SSO on needs 1 to 5 redirect URIs and no access key in the body", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  expect(MAX_SSO_REDIRECT_URIS).toBe(5);
  expect(S.safeParse(ssoOn).success).toBe(true);
  expect(S.safeParse({ ...ssoOn, sso_redirect_uris: [] }).success).toBe(false);
  const uris = (count: number) => Array.from({ length: count }, (_, i) => `https://drp.example.com/cb${i}`);
  expect(S.safeParse({ ...ssoOn, sso_redirect_uris: uris(5) }).success).toBe(true);
  expect(S.safeParse({ ...ssoOn, sso_redirect_uris: uris(6) }).success).toBe(false);
});

test("AC9b, BR6: a client value for the access key is dropped, never validated or passed on", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  for (const sso_access_permission of ["system:integration:manage", "sso:other:access", "sso:drp:access", null, ""]) {
    const result = S.safeParse({ ...ssoOn, sso_access_permission });
    expect(result.success, String(sso_access_permission)).toBe(true);
    expect(result.data).not.toHaveProperty("sso_access_permission");
  }
  expect(Object.keys(S.parse(ssoOn)).sort()).toEqual(["sso_backchannel_logout_uri", "sso_enabled", "sso_launch_url", "sso_redirect_uris"]);
});

test("SSO off keeps the other fields optional, and the redirect list may be empty", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  expect(S.safeParse({ sso_enabled: false, sso_redirect_uris: [] }).success).toBe(true);
  expect(S.safeParse({ sso_enabled: false, sso_redirect_uris: [], sso_backchannel_logout_uri: null, sso_launch_url: null }).success).toBe(true);
  expect(S.safeParse({ ...ssoOn, sso_enabled: false }).success).toBe(true);
  expect(S.safeParse({ sso_redirect_uris: [] }).success).toBe(false);
});

test("N3: a redirect URI is https, or http on localhost, without a fragment", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  const parse = (uri: string) => S.safeParse({ ...ssoOn, sso_redirect_uris: [uri] }).success;
  for (const ok of ["https://drp.example.com/cb", "https://drp.example.com:8443/cb?x=1", "http://localhost/cb", "http://localhost:3002/auth/callback"]) {
    expect(parse(ok), ok).toBe(true);
  }
  for (const bad of [
    "http://drp.example.com/cb", "http://127.0.0.1/cb", "http://localhost.evil.com/cb", "ftp://drp.example.com/cb",
    "javascript:alert(1)", "drp.example.com/cb", "/cb", "https://drp.example.com/cb#frag", "https://drp.example.com/cb#",
    "https://user:pass@drp.example.com/cb", "", `https://drp.example.com/${"a".repeat(500)}`,
  ]) {
    expect(parse(bad), bad).toBe(false);
  }
});

test("redirect URIs are unique and are not rewritten (exact-match source of truth)", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  const same = "https://drp.example.com/cb";
  expect(S.safeParse({ ...ssoOn, sso_redirect_uris: [same, same] }).success).toBe(false);
  expect(S.parse({ ...ssoOn, sso_redirect_uris: [same, "https://drp.example.com/cb/"] }).sso_redirect_uris)
    .toEqual([same, "https://drp.example.com/cb/"]);
});

test("the back-channel logout URI and the launch URL follow the same URL rule and may be null", () => {
  const S = RequestIntegrationSsoSettingsSchema;
  expect(S.safeParse({ ...ssoOn, sso_backchannel_logout_uri: null, sso_launch_url: null }).success).toBe(true);
  expect(S.safeParse({ ...ssoOn, sso_backchannel_logout_uri: "http://localhost:3002/logout", sso_launch_url: "http://localhost:3002/login" }).success).toBe(true);
  for (const field of ["sso_backchannel_logout_uri", "sso_launch_url"]) {
    for (const bad of ["http://drp.example.com/x", "javascript:alert(1)", "https://drp.example.com/x#f", "not a url", `https://drp.example.com/${"a".repeat(500)}`]) {
      expect(S.safeParse({ ...ssoOn, [field]: bad }).success, `${field} ${bad}`).toBe(false);
    }
  }
});

test("the settings body drops unknown keys such as the client id", () => {
  expect(RequestIntegrationSsoSettingsSchema.parse({ ...ssoOn, code: "hijack", status: "ACTIVE" })).not.toHaveProperty("code");
});

test("BR9: an SSO secret request holds only a label of 1 to 100 characters", () => {
  const S = RequestIntegrationSsoSecretSchema;
  expect(MAX_ACTIVE_INTEGRATION_SSO_SECRETS).toBe(2);
  expect(S.parse({ label: " drp prod " })).toEqual({ label: "drp prod" });
  expect(S.safeParse({ label: "" }).success).toBe(false);
  expect(S.safeParse({ label: "x".repeat(101) }).success).toBe(false);
  expect(S.safeParse({}).success).toBe(false);
  expect(S.parse({ label: "ok", expires_at: "2099-01-01T00:00:00Z" })).not.toHaveProperty("expires_at");
});

test("the SSO secret param prefix is exactly 8 lowercase alphanumerics", () => {
  expect(ParamIntegrationSsoSecretSchema.safeParse({ code: "drp", prefix: "k7f3a9c2" }).success).toBe(true);
  expect(ParamIntegrationSsoSecretSchema.safeParse({ code: "drp", prefix: "K7F3A9C2" }).success).toBe(false);
  expect(ParamIntegrationSsoSecretSchema.safeParse({ code: "drp", prefix: "k7f3a9c" }).success).toBe(false);
  expect(ParamIntegrationSsoSecretSchema.safeParse({ code: "DRP", prefix: "k7f3a9c2" }).success).toBe(false);
});

const ssoSecret = {
  secret_prefix: "k7f3a9c2", label: "drp prod", status: "ACTIVE", revoked_at: null, revoked_by: null,
  last_used_at: null, created_by: "admin@test.local", created_at: "2026-11-16T00:00:00.000Z",
};

test("BR9: the SSO secret response is strict; the hash never passes; only the created response has the plain secret", () => {
  expect(ResponseIntegrationSsoSecretSchema.safeParse(ssoSecret).success).toBe(true);
  expect(ResponseIntegrationSsoSecretSchema.safeParse({ ...ssoSecret, status: "REVOKED", revoked_at: "2026-11-17T00:00:00.000Z", revoked_by: "a@test.local" }).success).toBe(true);
  expect(ResponseIntegrationSsoSecretSchema.safeParse({ ...ssoSecret, status: "EXPIRED" }).success).toBe(false);
  expect(ResponseIntegrationSsoSecretSchema.safeParse({ ...ssoSecret, secret_hash: "x" }).success).toBe(false);
  expect(ResponseIntegrationSsoSecretSchema.safeParse({ ...ssoSecret, client_secret: "erpsso_x" }).success).toBe(false);
  const created = { ...ssoSecret, client_id: "drp", client_secret: "erpsso_k7f3a9c2_abc" };
  expect(ResponseIntegrationSsoSecretCreatedSchema.safeParse(created).success).toBe(true);
  expect(ResponseIntegrationSsoSecretCreatedSchema.safeParse({ ...created, secret_hash: "x" }).success).toBe(false);
  expect(ResponseIntegrationSsoSecretCreatedSchema.safeParse(ssoSecret).success).toBe(false);
});

test("H06: the detail response adds the SSO settings and the secret list, and keeps every existing field", () => {
  const client = {
    code: "drp", name: "DRP", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
    active_key_count: 0, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: "2026-11-16T00:00:00.000Z", updated_at: "2026-11-16T00:00:00.000Z", api_keys: [], stock_outlets: [],
  };
  const D = ResponseIntegrationClientDetailSchema;
  expect(D.safeParse({ ...client, ...ssoOff }).success).toBe(true);
  expect(D.safeParse({ ...client, ...ssoOnDetail, sso_secrets: [ssoSecret] }).success).toBe(true);
  expect(D.parse({ ...client, ...ssoOnDetail, sso_secrets: [ssoSecret] }).sso_access_permission).toBe("sso:drp:access");
  expect(D.safeParse({ ...client, ...ssoOnDetail, sso_secrets: [{ ...ssoSecret, secret_hash: "x" }] }).success).toBe(false);
  expect(D.safeParse(client).success).toBe(false);
  // The list item stays as it was: no SSO field.
  const { stock_outlets: _outlets, ...listItem } = client;
  expect(ResponseIntegrationClientSchema.safeParse(listItem).success).toBe(true);
  expect(ResponseIntegrationClientSchema.safeParse({ ...listItem, ...ssoOff }).success).toBe(false);
});
