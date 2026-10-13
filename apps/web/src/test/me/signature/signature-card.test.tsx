/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const getSignatureMock = vi.fn();
const deleteSignatureMock = vi.fn();
vi.mock("@/features/me/signature/signature.service", () => ({
    getSignature: (...a: unknown[]) => getSignatureMock(...a),
    uploadSignature: vi.fn(),
    deleteSignature: (...a: unknown[]) => deleteSignatureMock(...a),
}));

import { SignatureCard } from "@/features/me/signature/components/signature-card";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

const SIG = { id: "sig-1", url: "https://cdn.example.com/a.webp", created_at: new Date() };

let client: QueryClient;
let store: ReturnType<typeof createStore>;
const unhandled = vi.fn();

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    getSignatureMock.mockResolvedValue(SIG);
    process.on("unhandledRejection", unhandled);
});
afterEach(() => {
    process.off("unhandledRejection", unhandled);
    vi.clearAllMocks();
    client.clear();
});

describe("SignatureCard delete", () => {
    it("keeps the dialog open and surfaces the error once when DELETE fails", async () => {
        deleteSignatureMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal menghapus tanda tangan"));
        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={client}>
                    <SignatureCard />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        fireEvent.click(await screen.findByRole("button", { name: "Hapus" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(store.get(errorAtom)).toMatchObject({ message: "Gagal menghapus tanda tangan" }));
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

        expect(unhandled).not.toHaveBeenCalled();
        expect(screen.getByRole("dialog")).toBeTruthy();
        expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Hapus" })).toHaveProperty("disabled", false);
    });
});
