import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import {
    ApiKeyFormSchema, IntegrationClientFormSchema, formErrorMessage, mapApiKeyErrorPath, stockOutletErrorMessage, toApiKeyRequest,
    toIntegrationClientFormValues, toIntegrationClientRequest, withPurchaseOrderGroup,
} from "@/features/integration-client/integration-client-form.schema";

const PO_SCOPES = ["integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"] as const;

describe("integration client form", () => {
    test("blank optional text becomes null on the wire", () => {
        const values = IntegrationClientFormSchema.parse({
            code: "pos", name: "POS", domain: "", description: " ", scopes: ["integration:catalog:read"], stock_outlet_codes: [], purchase_order_enabled: false,
        });
        expect(toIntegrationClientRequest(values)).toEqual({
            code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], stock_outlet_codes: [],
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

    test("the converter always sends the full stock_outlet_codes set, the empty array included (BR5)", () => {
        const base = { code: "pos", name: "POS", domain: "", description: "", scopes: ["integration:stock:write" as const], purchase_order_enabled: false };
        const withOutlets = IntegrationClientFormSchema.parse({ ...base, stock_outlet_codes: ["MKG", "BSD"] });
        const renamed = IntegrationClientFormSchema.parse({ ...base, name: "POS Baru", stock_outlet_codes: ["MKG", "BSD"] });

        expect(toIntegrationClientRequest(withOutlets).stock_outlet_codes).toEqual(["MKG", "BSD"]);
        expect(toIntegrationClientRequest(renamed).stock_outlet_codes).toEqual(["MKG", "BSD"]);
        expect(toIntegrationClientRequest(IntegrationClientFormSchema.parse({ ...base, stock_outlet_codes: [] })).stock_outlet_codes).toEqual([]);
    });

    test("without the stock write scope the converter sends no outlets", () => {
        const values = IntegrationClientFormSchema.parse({
            code: "pos", name: "POS", domain: "", description: "", scopes: ["integration:catalog:read"], stock_outlet_codes: ["MKG"],
            purchase_order_enabled: false,
        });
        expect(toIntegrationClientRequest(values).stock_outlet_codes).toEqual([]);
    });

    test("a 409 or 404 about outlets becomes the stock_outlet_codes field message; other errors do not", () => {
        expect(stockOutletErrorMessage(new ApiClientError(409, "Outlet sudah dipakai client lain: MKG", { code: "STOCK_LOCATION_ALREADY_ASSIGNED" })))
            .toBe("Outlet sudah dipakai client lain: MKG");
        expect(stockOutletErrorMessage(new ApiClientError(404, "Outlet tidak ditemukan: MKG"))).toBe("Outlet tidak ditemukan: MKG");
        expect(stockOutletErrorMessage(new ApiClientError(409, "Maksimal 2 API key aktif per client", { code: "INTEGRATION_KEY_LIMIT" }))).toBeNull();
        expect(stockOutletErrorMessage(new Error("network"))).toBeNull();
    });

    describe("purchase order group (BR11)", () => {
        const base = { code: "qc", name: "QC", domain: "", description: "", stock_outlet_codes: [] };
        const client: ResponseIntegrationClientDetailDTO = {
            code: "qc", name: "QC", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
            active_key_count: 1, last_used_at: null, created_by: "a@test.local", updated_by: null,
            created_at: new Date("2026-11-05T00:00:00Z"), updated_at: new Date("2026-11-05T00:00:00Z"), api_keys: [], stock_outlets: [],
            sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [], sso_backchannel_logout_uri: null,
            sso_launch_url: null, sso_secrets: [],
        };

        test("ticking the group ticks all three PO categories; unticking removes them and keeps the other scopes", () => {
            expect(withPurchaseOrderGroup(["integration:catalog:read"], true)).toEqual(["integration:catalog:read", ...PO_SCOPES]);
            expect(withPurchaseOrderGroup(["integration:catalog:read", "integration:purchase-order:local:read"], true))
                .toEqual(["integration:catalog:read", ...PO_SCOPES]);
            expect(withPurchaseOrderGroup(["integration:purchase-order:import:read", "integration:catalog:read"], false))
                .toEqual(["integration:catalog:read"]);
        });

        test("AC5: the group with every category saves the three PO scopes", () => {
            const values = IntegrationClientFormSchema.parse({
                ...base, scopes: withPurchaseOrderGroup(["integration:catalog:read"], true), purchase_order_enabled: true,
            });
            expect(toIntegrationClientRequest(values).scopes).toEqual(["integration:catalog:read", ...PO_SCOPES]);
        });

        test("more than one category may stay ticked, and the request keeps exactly those", () => {
            const values = IntegrationClientFormSchema.parse({
                ...base, scopes: ["integration:purchase-order:fragrance:read", "integration:purchase-order:local:read"], purchase_order_enabled: true,
            });
            expect(toIntegrationClientRequest(values).scopes).toEqual(["integration:purchase-order:fragrance:read", "integration:purchase-order:local:read"]);
        });

        test("AC7: a ticked group with no category is refused under the group", () => {
            const result = IntegrationClientFormSchema.safeParse({ ...base, scopes: ["integration:catalog:read"], purchase_order_enabled: true });
            expect(result.success).toBe(false);
            expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([["purchase_order_enabled", "Pilih minimal 1 jenis PO"]]);
        });

        test("AC8: edit values tick the group only when the client holds a PO scope, with exactly its categories", () => {
            expect(toIntegrationClientFormValues(client).purchase_order_enabled).toBe(false);
            const twoCategories = { ...client, scopes: ["integration:catalog:read" as const, "integration:purchase-order:import:read" as const, "integration:purchase-order:local:read" as const] };
            expect(toIntegrationClientFormValues(twoCategories)).toMatchObject({
                purchase_order_enabled: true,
                scopes: ["integration:catalog:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"],
            });
            expect(toIntegrationClientFormValues(null)).toEqual({
                code: "", name: "", domain: "", description: "", scopes: ["integration:catalog:read"], stock_outlet_codes: [], purchase_order_enabled: false,
            });
        });

        test("AC8: unticking the group of a client that also reads the catalog saves only the catalog scope", () => {
            const edited = toIntegrationClientFormValues({ ...client, scopes: ["integration:catalog:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"] });
            const values = IntegrationClientFormSchema.parse({ ...edited, scopes: withPurchaseOrderGroup(edited.scopes, false), purchase_order_enabled: false });
            expect(toIntegrationClientRequest(values).scopes).toEqual(["integration:catalog:read"]);
        });

        test("AC9: a client with only PO scopes cannot save after unticking the group", () => {
            const edited = toIntegrationClientFormValues({ ...client, scopes: [...PO_SCOPES] });
            const result = IntegrationClientFormSchema.safeParse({ ...edited, scopes: withPurchaseOrderGroup(edited.scopes, false), purchase_order_enabled: false });
            expect(result.success).toBe(false);
            expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([["scopes", "Pilih minimal 1 scope"]]);
        });
    });
});
