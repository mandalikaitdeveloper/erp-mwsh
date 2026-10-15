/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";

const createKeyMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(),
    createKey: (...args: unknown[]) => createKeyMock(...args),
}));

import { ApiKeyCreateDialog } from "@/features/integration-client/components/api-key-create-dialog";

const SECRET = "erp_k7f3a9c2_secretsecretsecretsecretsecretsecretsec";
const created = { key_prefix: "k7f3a9c2", api_key: SECRET };

function setup() {
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const view = render(
        <Provider store={createStore()}><QueryClientProvider client={qc}><ApiKeyCreateDialog code="pos" open onClose={onClose} /></QueryClientProvider></Provider>,
    );
    return { onClose, ...view };
}
const submit = async () => {
    fireEvent.change(screen.getByLabelText(/label/i), { target: { value: "production" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Buat Key" })); });
};

beforeEach(() => { createKeyMock.mockReset(); });

describe("ApiKeyCreateDialog while the request is pending (review C1)", () => {
    test("Batal, Escape and the close button cannot dismiss the dialog before the secret arrives", async () => {
        let resolve!: (value: typeof created) => void;
        createKeyMock.mockReturnValue(new Promise<typeof created>((r) => { resolve = r; }));
        const { onClose } = setup();
        await submit();

        expect((screen.getByRole("button", { name: /membuat/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.queryByRole("button", { name: /close|tutup/i })).toBeNull();

        await act(async () => { resolve(created); });
        await waitFor(() => expect(screen.getByText(SECRET)).toBeTruthy());
        expect(onClose).not.toHaveBeenCalled();
    });

    test("once the request failed the dialog can be closed again", async () => {
        createKeyMock.mockRejectedValue(new Error("boom"));
        const { onClose } = setup();
        await submit();
        await waitFor(() => expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
