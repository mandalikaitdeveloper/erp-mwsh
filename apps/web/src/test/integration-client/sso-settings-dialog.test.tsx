/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";

// Radix primitives in the dialog read element sizes; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const updateSsoMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(), createKey: vi.fn(),
    updateSso: (...args: unknown[]) => updateSsoMock(...args),
}));

import { SsoSettingsDialog } from "@/features/integration-client/components/sso-settings-dialog";

const client: ResponseIntegrationClientDetailDTO = {
    code: "drp", name: "DRP", domain: null, description: null, scopes: [], status: "ACTIVE", active_key_count: 0, last_used_at: null,
    created_by: "a@test.local", updated_by: null, created_at: new Date("2026-11-16T00:00:00Z"), updated_at: new Date("2026-11-16T00:00:00Z"),
    api_keys: [], stock_outlets: [], sso_enabled: true, sso_access_permission: "sso:drp:access",
    sso_redirect_uris: ["https://drp.example/callback"], sso_backchannel_logout_uri: "https://drp.example/logout",
    sso_launch_url: "https://drp.example/", sso_secrets: [],
};

function setup(onOpenChange = vi.fn(), detail: ResponseIntegrationClientDetailDTO = client) {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(
        <Provider store={createStore()}>
            <QueryClientProvider client={qc}><SsoSettingsDialog client={detail} open onOpenChange={onOpenChange} /></QueryClientProvider>
        </Provider>,
    );
    return { onOpenChange };
}
const save = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Simpan" })); }); };

beforeEach(() => { updateSsoMock.mockReset(); });

describe("SsoSettingsDialog", () => {
    test("opens with the saved values and sends the converted request, then closes", async () => {
        updateSsoMock.mockResolvedValue(client);
        const { onOpenChange } = setup();
        expect((screen.getByLabelText(/Redirect URI/i) as HTMLInputElement).value).toBe("https://drp.example/callback");
        await save();

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(updateSsoMock.mock.calls).toEqual([["drp", {
            sso_enabled: true, sso_redirect_uris: ["https://drp.example/callback"],
            sso_backchannel_logout_uri: "https://drp.example/logout", sso_launch_url: "https://drp.example/",
        }]]);
    });

    test("shows no access key field: the server sets the key (BR6)", () => {
        setup();
        expect(screen.queryByText(/Hak akses aplikasi/i)).toBeNull();
        expect(screen.queryByRole("combobox")).toBeNull();
    });

    test("a client-side rule failure shows at the field and sends nothing", async () => {
        setup();
        fireEvent.change(screen.getByLabelText(/Redirect URI/i), { target: { value: "http://drp.example/callback" } });
        await save();

        expect(await screen.findByText(/URL harus https/)).toBeTruthy();
        expect(updateSsoMock).not.toHaveBeenCalled();
    });

    test("a 422 from the server is mapped onto its fields and the dialog stays open (AC9b)", async () => {
        updateSsoMock.mockRejectedValue(new ApiClientError(422, "Validation error", {
            code: "VALIDATION_ERROR",
            details: [
                { path: ["sso_redirect_uris", 0], message: "Redirect URI sudah dipakai client lain" },
                { path: ["sso_launch_url"], message: "URL aplikasi ditolak server" },
            ],
        }));
        const { onOpenChange } = setup();
        await save();

        expect(await screen.findByText("Redirect URI sudah dipakai client lain")).toBeTruthy();
        expect(screen.getByText("URL aplikasi ditolak server")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("an error without details shows a message in the dialog", async () => {
        updateSsoMock.mockRejectedValue(new ApiClientError(500, "Server sedang sibuk"));
        setup();
        await save();

        expect(await screen.findByText("Server sedang sibuk")).toBeTruthy();
    });

    test("the redirect list adds rows up to 5 and removes a row", () => {
        setup();
        const add = () => screen.getByRole("button", { name: "Tambah URI" }) as HTMLButtonElement;
        for (let count = 1; count < 5; count++) fireEvent.click(add());
        expect(screen.getAllByLabelText(/Redirect URI/i)).toHaveLength(5);
        expect(add().disabled).toBe(true);

        fireEvent.click(screen.getAllByRole("button", { name: /Keluarkan URI/ })[0]!);
        expect(screen.getAllByLabelText(/Redirect URI/i)).toHaveLength(4);
    });

    test("shows the access key as read-only text (AC9b)", () => {
        setup();
        expect(screen.getByText("sso:drp:access")).toBeTruthy();
        expect(screen.queryByRole("textbox", { name: /Kunci akses/i })).toBeNull();
    });

    test("before the first save it says the key is generated from the code (BR6)", () => {
        setup(vi.fn(), { ...client, sso_enabled: false, sso_access_permission: null });
        expect(screen.getByText("Dibuat otomatis: sso:drp:access")).toBeTruthy();
    });

    test("a reserved code without a key shows the reserved note, not the generated key (QA Q2, BR23)", () => {
        setup(vi.fn(), { ...client, code: "purchase", sso_enabled: false, sso_access_permission: null });
        expect(screen.getByText("Kode client purchase dipakai modul ERP. Buat client dengan kode lain untuk SSO.")).toBeTruthy();
        expect(screen.queryByText(/Dibuat otomatis/)).toBeNull();
    });

    test("a free code without a key still shows the generated key (QA Q2)", () => {
        setup(vi.fn(), { ...client, code: "ecommerce", sso_enabled: false, sso_access_permission: null });
        expect(screen.getByText("Dibuat otomatis: sso:ecommerce:access")).toBeTruthy();
        expect(screen.queryByText(/dipakai modul ERP/)).toBeNull();
    });

    test("a code that a static ERP key uses shows the BR23 message at the SSO checkbox (AC37)", async () => {
        const message = "Kode client purchase dipakai modul ERP. Buat client dengan kode lain untuk SSO.";
        updateSsoMock.mockRejectedValue(new ApiClientError(422, "Validation error", {
            code: "VALIDATION_ERROR", details: [{ path: ["sso_enabled"], message }],
        }));
        const { onOpenChange } = setup();
        await save();

        expect(await screen.findByText(message)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});
