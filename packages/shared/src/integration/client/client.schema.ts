import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { IntegrationClientStatusEnumSchema } from "../../enums.js";
import { IntegrationScopeSchema } from "../scope.js";
import { integrationOutletCode } from "../catalog/catalog.schema.js";
import { getAllPermissions } from "../../rbac/permissions.js";

export const INTEGRATION_CLIENT_CODE_REGEX = /^[a-z0-9_]+$/;
export const MAX_ACTIVE_INTEGRATION_KEYS = 2;
// SSO (docs/modules/sso/data.md → Data rules, api.md → AC9b).
export const MAX_ACTIVE_INTEGRATION_SSO_SECRETS = 2;
export const MAX_SSO_REDIRECT_URIS = 5;
export const INTEGRATION_SSO_SECRET_STATUS = ["ACTIVE", "REVOKED"] as const;
export const INTEGRATION_API_KEY_STATUS = ["ACTIVE", "EXPIRED", "REVOKED"] as const;
// Outlets one client writes stock at (docs/modules/integration/stock-document BR5, S22).
export const MAX_INTEGRATION_STOCK_OUTLETS = 500;

const ClientCodeSchema = z.string().trim().min(2, "Kode minimal 2 karakter").max(40, "Kode maksimal 40 karakter")
  .regex(INTEGRATION_CLIENT_CODE_REGEX, "Kode hanya huruf kecil, angka, dan underscore");

export const RequestIntegrationClientSchema = z.object({
  code: ClientCodeSchema,
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100, "Nama maksimal 100 karakter"),
  // Label identitas saja — bukan kontrol akses (spec D6).
  domain: z.string().trim().max(255, "Domain maksimal 255 karakter").nullable().optional(),
  description: z.string().trim().max(500, "Deskripsi maksimal 500 karakter").nullable().optional(),
  scopes: z.array(IntegrationScopeSchema).min(1, "Pilih minimal 1 scope")
    .refine((scopes) => new Set(scopes).size === scopes.length, "Scope tidak boleh duplikat"),
  // The full desired set of outlet codes for integration:stock:write. Absent = keep the current set (BR5).
  stock_outlet_codes: z.array(integrationOutletCode("Kode outlet"))
    .max(MAX_INTEGRATION_STOCK_OUTLETS, `Maksimal ${MAX_INTEGRATION_STOCK_OUTLETS} outlet`)
    .refine((codes) => new Set(codes).size === codes.length, "Outlet tidak boleh duplikat")
    .optional(),
});
export type RequestIntegrationClientDTO = z.input<typeof RequestIntegrationClientSchema>;

export const QueryIntegrationClientSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: IntegrationClientStatusEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25).optional(),
});
export type QueryIntegrationClientDTO = z.infer<typeof QueryIntegrationClientSchema>;

export const ParamIntegrationClientSchema = z.object({ code: ClientCodeSchema });
export type ParamIntegrationClientDTO = z.infer<typeof ParamIntegrationClientSchema>;

export const ParamIntegrationApiKeySchema = ParamIntegrationClientSchema.extend({
  prefix: z.string().regex(/^[a-z0-9]{8}$/, "Prefix key tidak valid"),
});
export type ParamIntegrationApiKeyDTO = z.infer<typeof ParamIntegrationApiKeySchema>;

export const RequestIntegrationApiKeySchema = z.object({
  label: z.string().trim().min(1, "Label wajib diisi").max(100, "Label maksimal 100 karakter"),
  expires_at: z.iso.datetime({ offset: true, message: "Tanggal kedaluwarsa tidak valid" })
    .refine((value) => Date.parse(value) > Date.now(), "Tanggal kedaluwarsa harus di masa depan")
    .nullable().optional(),
});
export type RequestIntegrationApiKeyDTO = z.input<typeof RequestIntegrationApiKeySchema>;

export const IntegrationApiKeyStatusSchema = z.enum(INTEGRATION_API_KEY_STATUS);
export type IntegrationApiKeyStatusDTO = z.infer<typeof IntegrationApiKeyStatusSchema>;

export const ResponseIntegrationApiKeySchema = z.object({
  key_prefix: z.string(),
  label: z.string(),
  status: IntegrationApiKeyStatusSchema,
  expires_at: zDate.nullable(),
  revoked_at: zDate.nullable(),
  revoked_by: z.string().nullable(),
  last_used_at: zDate.nullable(),
  last_used_ip: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponseIntegrationApiKeyDTO = z.infer<typeof ResponseIntegrationApiKeySchema>;

// Satu-satunya response yang membawa plaintext key — hanya dari POST /:code/keys.
export const ResponseIntegrationApiKeyCreatedSchema = ResponseIntegrationApiKeySchema.extend({
  api_key: z.string(),
}).strict();
export type ResponseIntegrationApiKeyCreatedDTO = z.infer<typeof ResponseIntegrationApiKeyCreatedSchema>;

const SSO_ACCESS_PERMISSION_KEYS: ReadonlySet<string> = new Set(
  getAllPermissions().filter((permission) => permission.module === "sso").map((permission) => permission.key),
);

// N3: https, or http on localhost; no fragment, no credentials. The service also refuses localhost in production.
function isAllowedSsoUrl(value: string): boolean {
  if (value.length > 500 || value.includes("#") || /\s/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") return false;
  return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost");
}

const SsoUrlSchema = z.string().refine(isAllowedSsoUrl, "URL harus https (atau http://localhost), tanpa fragment, maksimal 500 karakter");

export const RequestIntegrationSsoSettingsSchema = z.object({
  sso_enabled: z.boolean(),
  // A registry key of module "sso". Required when SSO is on.
  sso_access_permission: z.string().refine((key) => SSO_ACCESS_PERMISSION_KEYS.has(key), "Hak akses aplikasi tidak valid")
    .nullable().optional(),
  sso_redirect_uris: z.array(SsoUrlSchema)
    .max(MAX_SSO_REDIRECT_URIS, `Maksimal ${MAX_SSO_REDIRECT_URIS} redirect URI`)
    .refine((uris) => new Set(uris).size === uris.length, "Redirect URI tidak boleh duplikat"),
  sso_backchannel_logout_uri: SsoUrlSchema.nullable().optional(),
  sso_launch_url: SsoUrlSchema.nullable().optional(),
}).superRefine((value, ctx) => {
  if (!value.sso_enabled) return;
  if (value.sso_access_permission == null) {
    ctx.addIssue({ code: "custom", path: ["sso_access_permission"], message: "Pilih hak akses aplikasi" });
  }
  if (value.sso_redirect_uris.length === 0) {
    ctx.addIssue({ code: "custom", path: ["sso_redirect_uris"], message: "Isi minimal 1 redirect URI" });
  }
});
export type RequestIntegrationSsoSettingsDTO = z.input<typeof RequestIntegrationSsoSettingsSchema>;

export const ParamIntegrationSsoSecretSchema = ParamIntegrationClientSchema.extend({
  prefix: z.string().regex(/^[a-z0-9]{8}$/, "Prefix secret tidak valid"),
});
export type ParamIntegrationSsoSecretDTO = z.infer<typeof ParamIntegrationSsoSecretSchema>;

export const RequestIntegrationSsoSecretSchema = z.object({
  label: z.string().trim().min(1, "Label wajib diisi").max(100, "Label maksimal 100 karakter"),
});
export type RequestIntegrationSsoSecretDTO = z.input<typeof RequestIntegrationSsoSecretSchema>;

export const IntegrationSsoSecretStatusSchema = z.enum(INTEGRATION_SSO_SECRET_STATUS);
export type IntegrationSsoSecretStatusDTO = z.infer<typeof IntegrationSsoSecretStatusSchema>;

export const ResponseIntegrationSsoSecretSchema = z.object({
  secret_prefix: z.string(),
  label: z.string(),
  status: IntegrationSsoSecretStatusSchema,
  revoked_at: zDate.nullable(),
  revoked_by: z.string().nullable(),
  last_used_at: zDate.nullable(),
  created_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponseIntegrationSsoSecretDTO = z.infer<typeof ResponseIntegrationSsoSecretSchema>;

// The only response with the plain secret — only from POST /:code/sso/secrets. client_id is the client code.
export const ResponseIntegrationSsoSecretCreatedSchema = ResponseIntegrationSsoSecretSchema.extend({
  client_id: z.string(),
  client_secret: z.string(),
}).strict();
export type ResponseIntegrationSsoSecretCreatedDTO = z.infer<typeof ResponseIntegrationSsoSecretCreatedSchema>;

export const ResponseIntegrationClientSchema = z.object({
  code: z.string(),
  name: z.string(),
  domain: z.string().nullable(),
  description: z.string().nullable(),
  scopes: z.array(IntegrationScopeSchema),
  status: IntegrationClientStatusEnumSchema,
  active_key_count: z.number().int().nonnegative(),
  last_used_at: zDate.nullable(),
  created_by: z.string(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  api_keys: z.array(ResponseIntegrationApiKeySchema),
}).strict();
export type ResponseIntegrationClientDTO = z.infer<typeof ResponseIntegrationClientSchema>;

// An outlet of a client, keyed by its code (locked while the client holds it, BR20).
export const ResponseIntegrationStockOutletSchema = z.object({
  code: z.string(),
  name: z.string(),
}).strict();
export type ResponseIntegrationStockOutletDTO = z.infer<typeof ResponseIntegrationStockOutletSchema>;

// Detail, POST, and PUT answers. The list keeps ResponseIntegrationClientSchema (no outlets or SSO per row).
// The sso_* fields are additive (H06): the secret list carries no hash.
export const ResponseIntegrationClientDetailSchema = ResponseIntegrationClientSchema.extend({
  stock_outlets: z.array(ResponseIntegrationStockOutletSchema).max(MAX_INTEGRATION_STOCK_OUTLETS),
  sso_enabled: z.boolean(),
  sso_access_permission: z.string().nullable(),
  sso_redirect_uris: z.array(z.string()),
  sso_backchannel_logout_uri: z.string().nullable(),
  sso_launch_url: z.string().nullable(),
  sso_secrets: z.array(ResponseIntegrationSsoSecretSchema),
}).strict();
export type ResponseIntegrationClientDetailDTO = z.infer<typeof ResponseIntegrationClientDetailSchema>;

// Outlet picker of the client dialog: search with the first 20 results (user decision 2026-10-24).
export const QueryIntegrationStockLocationOptionSchema = z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
});
export type QueryIntegrationStockLocationOptionDTO = z.infer<typeof QueryIntegrationStockLocationOptionSchema>;

// assigned_client_code: null = free; another code = held by that client (BR5).
export const ResponseIntegrationStockLocationOptionSchema = ResponseIntegrationStockOutletSchema.extend({
  assigned_client_code: z.string().nullable(),
}).strict();
export type ResponseIntegrationStockLocationOptionDTO = z.infer<typeof ResponseIntegrationStockLocationOptionSchema>;
