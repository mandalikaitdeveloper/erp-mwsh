import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    ApiKeyFormSchema, IntegrationClientFormSchema, formErrorMessage, mapApiKeyErrorPath, stockOutletErrorMessage, toApiKeyRequest,
    toIntegrationClientRequest,
} from "@/features/integration-client/integration-client-form.schema";

describe("integration client form", () => {
    test("blank optional text becomes null on the wire", () => {
        const values = IntegrationClientFormSchema.parse({
            code: "pos", name: "POS", domain: "", description: " ", scopes: ["integration:catalog:read"], stock_outlet_slugs: [],
        });
        expect(toIntegrationClientRequest(values)).toEqual({
            code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], stock_outlet_slugs: [],
        });
    });

    test("key expiry date becomes end-of-day ISO; empty means no expiry", () => {
        expect(toApiKeyRequest(ApiKeyFormSchema.parse({ label: "prod", expires_on: "" }))).toEqual({ label: "prod", expires_at: null });
        const req = toApiKeyRequest(ApiKeyFormSchema.parse({ label: "prod", expires_on: "2099-12-31" }));
        const at = new Date(req.expires_at ?? "");
        expect(at.getFullYear()).toBe(2099);
        expect(at.getHours()).toBe(23);
        expect(at.getMinutes()).toBe(59);
    });

    test("server expires_at issues land on the expires_on field; other paths use the default mapping", () => {
        expect(mapApiKeyErrorPath(["expires_at"])).toBe("expires_on");
        expect(mapApiKeyErrorPath("expires_at")).toBe("expires_on");
        expect(mapApiKeyErrorPath(["label"])).toBeNull();
    });

    test("non-validation failures still produce a visible message (F5)", () => {
        expect(formErrorMessage(new ApiClientError(409, "Maksimal 2 API key aktif per client"))).toBe("Maksimal 2 API key aktif per client");
        expect(formErrorMessage(new ApiClientError(400, "Kode client sudah digunakan"))).toBe("Kode client sudah digunakan");
        expect(formErrorMessage(new ApiClientError(500, ""))).toBe("Terjadi kesalahan. Coba lagi.");
        expect(formErrorMessage(new Error("network"))).toBe("Terjadi kesalahan. Coba lagi.");
    });

    test("the converter always sends the full stock_outlet_slugs set, the empty array included (BR5)", () => {
        const base = { code: "pos", name: "POS", domain: "", description: "", scopes: ["integration:stock:write" as const] };
        const withOutlets = IntegrationClientFormSchema.parse({ ...base, stock_outlet_slugs: ["kemang", "bsd"] });
        const renamed = IntegrationClientFormSchema.parse({ ...base, name: "POS Baru", stock_outlet_slugs: ["kemang", "bsd"] });

        expect(toIntegrationClientRequest(withOutlets).stock_outlet_slugs).toEqual(["kemang", "bsd"]);
        expect(toIntegrationClientRequest(renamed).stock_outlet_slugs).toEqual(["kemang", "bsd"]);
        expect(toIntegrationClientRequest(IntegrationClientFormSchema.parse({ ...base, stock_outlet_slugs: [] })).stock_outlet_slugs).toEqual([]);
    });

    test("without the stock write scope the converter sends no outlets", () => {
        const values = IntegrationClientFormSchema.parse({
            code: "pos", name: "POS", domain: "", description: "", scopes: ["integration:catalog:read"], stock_outlet_slugs: ["kemang"],
        });
        expect(toIntegrationClientRequest(values).stock_outlet_slugs).toEqual([]);
    });

    test("a 409 or 404 about outlets becomes the stock_outlet_slugs field message; other errors do not", () => {
        expect(stockOutletErrorMessage(new ApiClientError(409, "Outlet sudah dipakai client lain: MKG", { code: "STOCK_LOCATION_ALREADY_ASSIGNED" })))
            .toBe("Outlet sudah dipakai client lain: MKG");
        expect(stockOutletErrorMessage(new ApiClientError(404, "Outlet tidak ditemukan: kemang"))).toBe("Outlet tidak ditemukan: kemang");
        expect(stockOutletErrorMessage(new ApiClientError(409, "Maksimal 2 API key aktif per client", { code: "INTEGRATION_KEY_LIMIT" }))).toBeNull();
        expect(stockOutletErrorMessage(new Error("network"))).toBeNull();
    });
});
