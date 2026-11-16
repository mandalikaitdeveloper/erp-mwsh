import { z } from "zod";
import { endOfDay, parseISO } from "date-fns";
import { ApiClientError } from "@/lib/api";
import {
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema, RequestIntegrationSsoSettingsSchema,
    type RequestIntegrationApiKeyDTO, type RequestIntegrationClientDTO, type RequestIntegrationSsoSettingsDTO,
    type ResponseIntegrationClientDetailDTO,
} from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_PURCHASE_ORDER_SCOPES, type IntegrationScopeDTO } from "@erp/shared/integration/scope";

const STOCK_WRITE_SCOPE = "integration:stock:write";
const PURCHASE_ORDER_SCOPES: readonly IntegrationScopeDTO[] = Object.values(INTEGRATION_PURCHASE_ORDER_SCOPES);
const isPurchaseOrderScope = (scope: IntegrationScopeDTO): boolean => PURCHASE_ORDER_SCOPES.includes(scope);

// Form menyimpan teks kosong; wire memakai null (konversi di boundary form, bukan coerce).
// stock_outlet_codes is always present in the form: the dialog sends the full desired set (BR5).
// purchase_order_enabled is the form-only "Purchase order (baca)" group; the wire keeps only scopes
// (docs/modules/integration/purchase-order BR11, BR12).
export const IntegrationClientFormSchema = RequestIntegrationClientSchema.extend({
    domain: z.string().trim().max(255, "Domain maksimal 255 karakter"),
    description: z.string().trim().max(500, "Deskripsi maksimal 500 karakter"),
    stock_outlet_codes: RequestIntegrationClientSchema.shape.stock_outlet_codes.unwrap(),
    purchase_order_enabled: z.boolean(),
}).superRefine((values, ctx) => {
    if (values.purchase_order_enabled && !values.scopes.some(isPurchaseOrderScope)) {
        ctx.addIssue({ code: "custom", path: ["purchase_order_enabled"], message: "Pilih minimal 1 jenis PO" });
    }
});
export type IntegrationClientFormValues = z.input<typeof IntegrationClientFormSchema>;

// Ticking the group ticks every PO category; unticking removes them all (BR11).
export const withPurchaseOrderGroup = (scopes: readonly IntegrationScopeDTO[], enabled: boolean): IntegrationScopeDTO[] => {
    const others = scopes.filter((scope) => !isPurchaseOrderScope(scope));
    return enabled ? [...others, ...PURCHASE_ORDER_SCOPES] : others;
};

// Dialog values when it opens: a new client, or the saved client with the group ticked when it holds a PO scope.
export function toIntegrationClientFormValues(client: ResponseIntegrationClientDetailDTO | null): IntegrationClientFormValues {
    if (!client) {
        return { code: "", name: "", domain: "", description: "", scopes: ["integration:catalog:read"], stock_outlet_codes: [], purchase_order_enabled: false };
    }
    return {
        code: client.code, name: client.name, domain: client.domain ?? "", description: client.description ?? "", scopes: client.scopes,
        stock_outlet_codes: client.stock_outlets.map((outlet) => outlet.code),
        purchase_order_enabled: client.scopes.some(isPurchaseOrderScope),
    };
}

export function toIntegrationClientRequest(values: z.output<typeof IntegrationClientFormSchema>): RequestIntegrationClientDTO {
    return {
        code: values.code, name: values.name, scopes: values.scopes,
        domain: values.domain === "" ? null : values.domain,
        description: values.description === "" ? null : values.description,
        stock_outlet_codes: values.scopes.includes(STOCK_WRITE_SCOPE) ? values.stock_outlet_codes : [],
    };
}

// Atur SSO dialog. The wire body has nulls and a plain list; the form holds text and one row per redirect URI,
// so its schema is form-only. The rules stay in the shared schema: the form runs it on the converted body
// (ui.md → Forms, AC9b) and maps each issue back to the row it came from.
export const IntegrationSsoFormSchema = z.object({
    sso_enabled: z.boolean(),
    sso_access_permission: z.string(),
    sso_redirect_uris: z.array(z.string()),
    sso_backchannel_logout_uri: z.string(),
    sso_launch_url: z.string(),
}).superRefine((values, ctx) => {
    const keptRows = values.sso_redirect_uris.flatMap((uri, row) => (uri.trim() === "" ? [] : [row]));
    const parsed = RequestIntegrationSsoSettingsSchema.safeParse(toIntegrationSsoRequest(values));
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
        const [field, index, ...rest] = issue.path;
        const path = field === "sso_redirect_uris" && typeof index === "number" ? [field, keptRows[index] ?? index, ...rest] : issue.path;
        ctx.addIssue({ code: "custom", path, message: issue.message });
    }
});
export type IntegrationSsoFormValues = z.input<typeof IntegrationSsoFormSchema>;

const textOrNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

export function toIntegrationSsoRequest(values: IntegrationSsoFormValues): RequestIntegrationSsoSettingsDTO {
    return {
        sso_enabled: values.sso_enabled,
        sso_access_permission: textOrNull(values.sso_access_permission),
        sso_redirect_uris: values.sso_redirect_uris.map((uri) => uri.trim()).filter((uri) => uri !== ""),
        sso_backchannel_logout_uri: textOrNull(values.sso_backchannel_logout_uri),
        sso_launch_url: textOrNull(values.sso_launch_url),
    };
}

// The redirect list always shows one row, so an unset client has a field to type in.
export function toIntegrationSsoFormValues(client: ResponseIntegrationClientDetailDTO): IntegrationSsoFormValues {
    return {
        sso_enabled: client.sso_enabled,
        sso_access_permission: client.sso_access_permission ?? "",
        sso_redirect_uris: client.sso_redirect_uris.length > 0 ? client.sso_redirect_uris : [""],
        sso_backchannel_logout_uri: client.sso_backchannel_logout_uri ?? "",
        sso_launch_url: client.sso_launch_url ?? "",
    };
}

// Date picker memberi "yyyy-MM-dd"; key berlaku sampai akhir hari lokal tersebut.
export const ApiKeyFormSchema = RequestIntegrationApiKeySchema.omit({ expires_at: true }).extend({
    expires_on: z.string(),
});
export type ApiKeyFormValues = z.input<typeof ApiKeyFormSchema>;

export function toApiKeyRequest(values: z.output<typeof ApiKeyFormSchema>): RequestIntegrationApiKeyDTO {
    return {
        label: values.label,
        expires_at: values.expires_on === "" ? null : endOfDay(parseISO(values.expires_on)).toISOString(),
    };
}

// Issue server di `expires_at` ditampilkan pada field form `expires_on`; path lain memakai mapping default helper.
export const mapApiKeyErrorPath = (path: string | Array<string | number>): "expires_on" | null =>
    (Array.isArray(path) ? path.join(".") : path) === "expires_at" ? "expires_on" : null;

// handleApiFormError hanya menangani 400/422 ber-details; 409, 400 tanpa details, dan 5xx butuh pesan root (F5).
export const formErrorMessage = (error: unknown): string =>
    error instanceof ApiClientError && error.message ? error.message : "Terjadi kesalahan. Coba lagi.";

// 409 STOCK_LOCATION_ALREADY_ASSIGNED and 404 (unknown or trashed outlet) carry no details: show them under the picker.
export const stockOutletErrorMessage = (error: unknown): string | null => {
    if (!(error instanceof ApiClientError)) return null;
    const code = typeof error.body === "object" && error.body !== null && "code" in error.body ? error.body.code : undefined;
    if (error.status === 409 && code === "STOCK_LOCATION_ALREADY_ASSIGNED") return error.message;
    if (error.status === 404) return error.message;
    return null;
};
