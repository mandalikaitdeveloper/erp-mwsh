/** @vitest-environment jsdom */
// PU3 T49: the hooks of the document card, the history panel, and the progress (BR4, BR7). Only the services below the hooks are mocked (FQ03).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

const signedService = vi.hoisted(() => ({ list: vi.fn(), download: vi.fn() }));
const poService = vi.hoisted(() => ({ getApprovalProgress: vi.fn() }));
vi.mock("@/features/purchase/po/signed-document/signed-document.service", () => signedService);
vi.mock("@/features/purchase/po/po.service", () => poService);

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { signedDocumentKeys } from "@/features/purchase/po/signed-document/signed-document.queries";
import { useActionSignedDocumentView, useApprovalProgress, useSignedDocuments } from "@/features/purchase/po/signed-document/use.signed-document";

function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { client, store, wrapper };
}

beforeEach(() => {
    signedService.list.mockReset();
    signedService.download.mockReset();
    poService.getApprovalProgress.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("useSignedDocuments", () => {
    test("reads the list of the PO once, under the key of the PO", async () => {
        signedService.list.mockResolvedValue({ items: [] });
        const { client, wrapper } = setup();
        const { result } = renderHook(() => useSignedDocuments("po-a", true), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(signedService.list.mock.calls).toEqual([["po-a"]]);
        expect(client.getQueryData(signedDocumentKeys.list("po-a"))).toEqual({ items: [] });
    });

    test("reads nothing while it is off (the panel is closed)", () => {
        const { wrapper } = setup();
        renderHook(() => useSignedDocuments("po-a", false), { wrapper });
        expect(signedService.list).not.toHaveBeenCalled();
    });
});

describe("useApprovalProgress", () => {
    test("reads the steps of the PO with one call", async () => {
        poService.getApprovalProgress.mockResolvedValue({ steps: [] });
        const { wrapper } = setup();
        const { result } = renderHook(() => useApprovalProgress("po-a"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(poService.getApprovalProgress.mock.calls).toEqual([["po-a"]]);
    });
});

describe("useActionSignedDocumentView (L649)", () => {
    const makeTab = () => ({ opener: "keep" as unknown, location: { href: "" }, close: vi.fn() });

    test("opens the tab in the click, then fetches the URL and points the tab at it", async () => {
        const tab = makeTab();
        const openSpy = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
        signedService.download.mockResolvedValue({ url: "https://files.example.test/doc-1?sig=1", expires_at: new Date() });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        // The tab opens before the answer: a popup blocker allows it only inside the click.
        expect(openSpy).toHaveBeenCalledTimes(1);
        expect(tab.opener).toBeNull();
        await waitFor(() => expect(tab.location.href).toBe("https://files.example.test/doc-1?sig=1"));
        expect(signedService.download.mock.calls).toEqual([["po-a", "doc-1"]]);
    });

    test("fetches again on every click (no cached URL)", async () => {
        vi.spyOn(window, "open").mockImplementation(() => makeTab() as unknown as Window);
        signedService.download.mockResolvedValue({ url: "https://files.example.test/doc-1?sig=1", expires_at: new Date() });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        await waitFor(() => expect(result.current.isPending).toBe(false));
        act(() => result.current.view("doc-1"));
        await waitFor(() => expect(signedService.download).toHaveBeenCalledTimes(2));
    });

    test("a blocked popup shows the message and calls no endpoint", () => {
        vi.spyOn(window, "open").mockReturnValue(null);
        const { store, wrapper } = setup();
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        expect(signedService.download).not.toHaveBeenCalled();
        expect(store.get(errorAtom)).toMatchObject({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka dokumen." });
    });

    test("an unsafe URL closes the tab and is never opened (FS03)", async () => {
        const tab = makeTab();
        vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
        signedService.download.mockResolvedValue({ url: "javascript:alert(1)", expires_at: new Date() });
        const { store, wrapper } = setup();
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
        expect(tab.location.href).toBe("");
        expect(store.get(errorAtom)).toMatchObject({ message: "Tautan unduhan dokumen tidak aman." });
    });

    test.each([403, 404])("a %i closes the tab, shows the error, and reads the open PO and the list again", async (status) => {
        const tab = makeTab();
        vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
        signedService.download.mockRejectedValue(new ApiClientError(status, "Dokumen tidak ditemukan"));
        const { client, store, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
        expect(store.get(errorAtom)).toMatchObject({ message: "Dokumen tidak ditemukan" });
        expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
            purchasePoKeys.detail("po-a"),
            signedDocumentKeys.list("po-a"),
        ]);
    });

    test("another error closes the tab and refreshes nothing", async () => {
        const tab = makeTab();
        vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
        signedService.download.mockRejectedValue(new ApiClientError(500, "Request gagal (500)"));
        const { client, wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionSignedDocumentView("po-a"), { wrapper });
        act(() => result.current.view("doc-1"));
        await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
        expect(invalidate).not.toHaveBeenCalled();
    });
});
