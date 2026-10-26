import { z } from "zod";
import { endOfDay, parseISO } from "date-fns";
import { ApiClientError } from "@/lib/api";
import {
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema,
    type RequestIntegrationApiKeyDTO, type RequestIntegrationClientDTO,
} from "@erp/shared/integration/client/client.schema";

const STOCK_WRITE_SCOPE = "integration:stock:write";

// Form menyimpan teks kosong; wire memakai null (konversi di boundary form, bukan coerce).
// stock_outlet_codes is always present in the form: the dialog sends the full desired set (BR5).
export const IntegrationClientFormSchema = RequestIntegrationClientSchema.extend({
    domain: z.string().trim().max(255, "Domain maksimal 255 karakter"),
    description: z.string().trim().max(500, "Deskripsi maksimal 500 karakter"),
    stock_outlet_codes: RequestIntegrationClientSchema.shape.stock_outlet_codes.unwrap(),
});
export type IntegrationClientFormValues = z.input<typeof IntegrationClientFormSchema>;

export function toIntegrationClientRequest(values: z.output<typeof IntegrationClientFormSchema>): RequestIntegrationClientDTO {
    return {
        code: values.code, name: values.name, scopes: values.scopes,
        domain: values.domain === "" ? null : values.domain,
        description: values.description === "" ? null : values.description,
        stock_outlet_codes: values.scopes.includes(STOCK_WRITE_SCOPE) ? values.stock_outlet_codes : [],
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
