import { describe, expect, test } from "vitest";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import {
    IntegrationSsoFormSchema, toIntegrationSsoFormValues, toIntegrationSsoRequest, type IntegrationSsoFormValues,
} from "@/features/integration-client/integration-client-form.schema";

const valid: IntegrationSsoFormValues = {
    sso_enabled: true, sso_access_permission: "sso:drp:access", sso_redirect_uris: ["https://drp.example/callback"],
    sso_backchannel_logout_uri: "https://drp.example/logout", sso_launch_url: "https://drp.example/",
};
const issues = (values: IntegrationSsoFormValues) => {
    const result = IntegrationSsoFormSchema.safeParse(values);
    return result.success ? [] : result.error.issues.map((issue) => [issue.path.join("."), issue.message]);
};

describe("IntegrationSsoFormSchema", () => {
    test("accepts a complete form", () => {
        expect(issues(valid)).toEqual([]);
    });

    test("SSO on without an access key or a redirect URI fails on those fields (AC9b)", () => {
        expect(issues({ ...valid, sso_access_permission: "", sso_redirect_uris: [""] })).toEqual([
            ["sso_access_permission", "Pilih hak akses aplikasi"],
            ["sso_redirect_uris", "Isi minimal 1 redirect URI"],
        ]);
    });

    test("a key outside the registry fails on the key field", () => {
        expect(issues({ ...valid, sso_access_permission: "user:read" }).map(([path]) => path)).toEqual(["sso_access_permission"]);
    });

    test("a bad URL names its own row, counted before blank rows are dropped", () => {
        expect(issues({ ...valid, sso_redirect_uris: ["", "http://drp.example/callback"] }).map(([path]) => path)).toEqual(["sso_redirect_uris.1"]);
    });

    test("more than 5 redirect URIs and a duplicate fail on the list", () => {
        const six = Array.from({ length: 6 }, (_, index) => `https://drp.example/cb${index}`);
        expect(issues({ ...valid, sso_redirect_uris: six }).map(([path]) => path)).toEqual(["sso_redirect_uris"]);
        expect(issues({ ...valid, sso_redirect_uris: ["https://drp.example/a", "https://drp.example/a"] }).map(([path]) => path)).toEqual(["sso_redirect_uris"]);
    });

    test("bad logout and launch URLs fail on their own fields", () => {
        expect(issues({ ...valid, sso_backchannel_logout_uri: "ftp://x", sso_launch_url: "nope" }).map(([path]) => path)).toEqual([
            "sso_backchannel_logout_uri", "sso_launch_url",
        ]);
    });

    test("SSO off accepts an empty form", () => {
        expect(issues({ sso_enabled: false, sso_access_permission: "", sso_redirect_uris: [""], sso_backchannel_logout_uri: "", sso_launch_url: "" })).toEqual([]);
    });
});

describe("toIntegrationSsoRequest", () => {
    test("trims, drops blank rows, and sends null for blank text", () => {
        expect(toIntegrationSsoRequest({
            sso_enabled: false, sso_access_permission: "", sso_redirect_uris: [" https://drp.example/callback ", ""],
            sso_backchannel_logout_uri: "  ", sso_launch_url: "",
        })).toEqual({
            sso_enabled: false, sso_access_permission: null, sso_redirect_uris: ["https://drp.example/callback"],
            sso_backchannel_logout_uri: null, sso_launch_url: null,
        });
    });

    test("keeps a complete form as sent", () => {
        expect(toIntegrationSsoRequest(valid)).toEqual({
            sso_enabled: true, sso_access_permission: "sso:drp:access", sso_redirect_uris: ["https://drp.example/callback"],
            sso_backchannel_logout_uri: "https://drp.example/logout", sso_launch_url: "https://drp.example/",
        });
    });
});

describe("toIntegrationSsoFormValues", () => {
    const client = (patch: Partial<ResponseIntegrationClientDetailDTO>): ResponseIntegrationClientDetailDTO => ({
        code: "drp", name: "DRP", domain: null, description: null, scopes: [], status: "ACTIVE", active_key_count: 0, last_used_at: null,
        created_by: "a@test.local", updated_by: null, created_at: new Date("2026-11-16T00:00:00Z"), updated_at: new Date("2026-11-16T00:00:00Z"),
        api_keys: [], stock_outlets: [], sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [],
        sso_backchannel_logout_uri: null, sso_launch_url: null, sso_secrets: [], ...patch,
    });

    test("an unset client opens with one blank redirect row and empty texts", () => {
        expect(toIntegrationSsoFormValues(client({}))).toEqual({
            sso_enabled: false, sso_access_permission: "", sso_redirect_uris: [""], sso_backchannel_logout_uri: "", sso_launch_url: "",
        });
    });

    test("a saved client opens with its values", () => {
        expect(toIntegrationSsoFormValues(client({
            sso_enabled: true, sso_access_permission: "sso:drp:access", sso_redirect_uris: ["https://drp.example/callback"],
            sso_backchannel_logout_uri: "https://drp.example/logout", sso_launch_url: "https://drp.example/",
        }))).toEqual(valid);
    });
});
