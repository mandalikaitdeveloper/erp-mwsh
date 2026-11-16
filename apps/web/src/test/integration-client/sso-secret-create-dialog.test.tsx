/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { ApiClientError } from "@/lib/api";

const createSsoSecretMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(), createKey: vi.fn(),
    createSsoSecret: (...args: unknown[]) => createSsoSecretMock(...args),
}));

import { SsoSecretCreateDialog } from "@/features/integration-client/components/sso-secret-create-dialog";

const SECRET = "erpsso_abcd1234_secretsecretsecretsecretsecretsecretsec";
const created = {
    client_id: "drp", client_secret: SECRET, secret_prefix: "abcd1234", label: "prod", status: "ACTIVE" as const,
    revoked_at: null, revoked_by: null, last_used_at: null, created_by: "a@test.local", created_at: new Date("2026-11-16T00:00:00Z"),
};

function setup() {
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const tree = (open: boolean) => (
        <Provider store={store}><QueryClientProvider client={qc}><SsoSecretCreateDialog code="drp" open={open} onClose={onClose} /></QueryClientProvider></Provider>
    );
    const store = createStore();
    const view = render(tree(true));
    return { onClose, view, tree };
}
const submit = async () => {
    fireEvent.change(screen.getByLabelText(/label/i), { target: { value: "prod" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Buat" })); });
};

beforeEach(() => { createSsoSecretMock.mockReset(); });

describe("SsoSecretCreateDialog", () => {
    test("sends the label, then shows the client id and the secret once with a copy button", async () => {
        createSsoSecretMock.mockResolvedValue(created);
        setup();
        await submit();

        expect(await screen.findByText(SECRET)).toBeTruthy();
        expect(screen.getByText("drp")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Salin secret SSO" })).toBeTruthy();
        expect(createSsoSecretMock.mock.calls).toEqual([["drp", { label: "prod" }]]);
    });

    test("the secret cannot be dismissed by Escape and is gone after Tutup", async () => {
        createSsoSecretMock.mockResolvedValue(created);
        const { onClose, view, tree } = setup();
        await submit();
        await screen.findByText(SECRET);

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onClose).toHaveBeenCalledTimes(1);

        view.rerender(tree(false));
        view.rerender(tree(true));
        expect(screen.queryByText(SECRET)).toBeNull();
        expect(screen.getByLabelText(/label/i)).toBeTruthy();
    });

    test("a 409 (two active secrets) shows a root message and keeps the form", async () => {
        createSsoSecretMock.mockRejectedValue(new ApiClientError(409, "Maksimal 2 secret SSO aktif per client", { code: "CONFLICT" }));
        setup();
        await submit();

        expect(await screen.findByText("Maksimal 2 secret SSO aktif per client")).toBeTruthy();
        expect(screen.getByLabelText(/label/i)).toBeTruthy();
    });

    test("a 422 maps onto the label field", async () => {
        createSsoSecretMock.mockRejectedValue(new ApiClientError(422, "Validation error", {
            code: "VALIDATION_ERROR", details: [{ path: ["label"], message: "Label sudah dipakai" }],
        }));
        setup();
        await submit();

        expect(await screen.findByText("Label sudah dipakai")).toBeTruthy();
    });

    test("an empty label fails before any request", async () => {
        setup();
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Buat" })); });

        expect(await screen.findByText("Label wajib diisi")).toBeTruthy();
        await waitFor(() => expect(createSsoSecretMock).not.toHaveBeenCalled());
    });
});
