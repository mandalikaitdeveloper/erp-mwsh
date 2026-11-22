/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import { currentUserAtom } from "@/features/auth/auth.store";

vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(), createKey: vi.fn(),
    updateSso: vi.fn(), createSsoSecret: vi.fn(), revokeSsoSecret: vi.fn(), stockLocationOptions: vi.fn(),
    previewSsoCatalog: vi.fn(), applySsoCatalog: vi.fn(),
    ssoCatalog: vi.fn().mockResolvedValue({ catalog_version: 0, catalog_updated_at: null, permissions: [] }),
}));

import { SsoSection } from "@/features/integration-client/components/sso-section";

const secret = (prefix: string, status: "ACTIVE" | "REVOKED") => ({
    secret_prefix: prefix, label: `label-${prefix}`, status, revoked_at: status === "REVOKED" ? new Date("2026-11-16T00:00:00Z") : null,
    revoked_by: null, last_used_at: null, created_by: "a@test.local", created_at: new Date("2026-11-16T00:00:00Z"),
});
const base: ResponseIntegrationClientDetailDTO = {
    code: "drp", name: "DRP", domain: null, description: null, scopes: [], status: "ACTIVE", active_key_count: 0, last_used_at: null,
    created_by: "a@test.local", updated_by: null, created_at: new Date("2026-11-16T00:00:00Z"), updated_at: new Date("2026-11-16T00:00:00Z"),
    api_keys: [], stock_outlets: [], sso_enabled: true, sso_access_permission: "sso:drp:access",
    sso_redirect_uris: ["https://drp.example/callback"], sso_backchannel_logout_uri: "https://drp.example/logout",
    sso_launch_url: "https://drp.example/", sso_secrets: [secret("aaaa1111", "ACTIVE"), secret("bbbb2222", "REVOKED")],
};

function show(client: ResponseIntegrationClientDetailDTO, permissions: string[]) {
    const store = createStore();
    // is_system false: the bypass would show every control and prove nothing (L054).
    store.set(currentUserAtom, {
        id: "u1", email: "u@test.local", status: "ACTIVE", role: "staff", permissions, is_system: false,
        profile: { first_name: "U", last_name: null, photo: null },
    });
    render(
        <Provider store={store}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SsoSection client={client} /></QueryClientProvider></Provider>,
    );
}

describe("SsoSection", () => {
    test("a reader sees the settings and the secrets but no control", () => {
        show(base, ["system:integration:read"]);

        expect(screen.getByRole("heading", { name: "SSO" })).toBeTruthy();
        expect(screen.getByText("sso:drp:access")).toBeTruthy();
        expect(screen.getByText("https://drp.example/callback")).toBeTruthy();
        expect(screen.getByText("https://drp.example/logout")).toBeTruthy();
        expect(screen.getByText("https://drp.example/")).toBeTruthy();
        expect(screen.getByText("label-aaaa1111")).toBeTruthy();
        expect(screen.getByText("label-bbbb2222")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Atur SSO" })).toBeNull();
        expect(screen.queryByRole("button", { name: /Buat secret/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Cabut/ })).toBeNull();
    });

    test("a manager sees Atur SSO, Buat secret, and Cabut only on an active secret", () => {
        show(base, ["system:integration:read", "system:integration:manage"]);

        expect(screen.getByRole("button", { name: "Atur SSO" })).toBeTruthy();
        expect((screen.getByRole("button", { name: /Buat secret/ }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.getAllByRole("button", { name: /Cabut/ })).toHaveLength(1);
    });

    test("Buat secret is disabled at 2 active secrets", () => {
        show({ ...base, sso_secrets: [secret("aaaa1111", "ACTIVE"), secret("bbbb2222", "ACTIVE")] }, ["system:integration:manage"]);

        expect((screen.getByRole("button", { name: /Buat secret/ }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("SSO off shows the off message and, for a manager, Atur SSO", () => {
        show({ ...base, sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [], sso_backchannel_logout_uri: null, sso_launch_url: null, sso_secrets: [] }, ["system:integration:manage"]);

        expect(screen.getByText("SSO belum aktif untuk client ini.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Atur SSO" })).toBeTruthy();
        expect(screen.getByText("Belum ada secret SSO.")).toBeTruthy();
    });

    test("the catalog part shows for a client with an access key and loads its catalog (AC38)", async () => {
        show(base, ["system:integration:read"]);

        expect(await screen.findByRole("heading", { name: "Katalog izin aplikasi" })).toBeTruthy();
        expect(await screen.findByText(/Belum ada katalog izin/)).toBeTruthy();
    });

    test("the catalog part is absent when the client has no access key", () => {
        show({ ...base, sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [], sso_secrets: [] }, ["system:integration:manage"]);

        expect(screen.queryByRole("heading", { name: "Katalog izin aplikasi" })).toBeNull();
    });
});
