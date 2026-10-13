/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const getSignatureMock = vi.fn();
const uploadSignatureMock = vi.fn();
const deleteSignatureMock = vi.fn();
vi.mock("@/features/me/signature/signature.service", () => ({
    getSignature: (...a: unknown[]) => getSignatureMock(...a),
    uploadSignature: (...a: unknown[]) => uploadSignatureMock(...a),
    deleteSignature: (...a: unknown[]) => deleteSignatureMock(...a),
}));

import {
    nextImageErrorAction,
    useFormSignature,
    useSignature,
    useSignatureImageRetry,
} from "@/features/me/signature/use.signature";
import { signatureQueries, SIGNATURE_STALE_TIME_MS } from "@/features/me/signature/signature.queries";
import { notificationAtom } from "@/shared/store";

const SIG = { id: "sig-1", url: "https://cdn.example.com/a.webp", created_at: new Date() };

let client: QueryClient;
let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    return <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>;
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    getSignatureMock.mockResolvedValue(SIG);
});
afterEach(() => { vi.clearAllMocks(); client.clear(); });

describe("signatureQueries", () => {
    it("uses the ['me','signature'] key and a stale time below the 60-minute presign TTL", () => {
        const options = signatureQueries.detail();
        expect(options.queryKey).toEqual(["me", "signature"]);
        expect(options.staleTime).toBe(SIGNATURE_STALE_TIME_MS);
        expect(SIGNATURE_STALE_TIME_MS).toBeLessThan(60 * 60 * 1000);
    });
});

describe("useSignature", () => {
    it("loads the active signature", async () => {
        const { result } = renderHook(() => useSignature(), { wrapper });
        await waitFor(() => expect(result.current.data).toEqual(SIG));
    });
});

describe("useFormSignature", () => {
    it("upload invalidates ['me','signature'] and notifies", async () => {
        uploadSignatureMock.mockResolvedValueOnce(SIG);
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useFormSignature(), { wrapper });

        const file = new File(["x"], "ttd.png", { type: "image/png" });
        await act(() => result.current.uploadSignature.mutateAsync(file));

        expect(uploadSignatureMock).toHaveBeenCalledWith(file);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me", "signature"] });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Upload Tanda Tangan" });
    });

    it("delete invalidates ['me','signature'] and notifies", async () => {
        deleteSignatureMock.mockResolvedValueOnce(undefined);
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useFormSignature(), { wrapper });

        await act(() => result.current.deleteSignature.mutateAsync());

        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me", "signature"] });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Tanda Tangan" });
    });
});

describe("nextImageErrorAction", () => {
    it("refetches the first time a signature id fails", () => {
        expect(nextImageErrorAction(null, "sig-1")).toBe("refetch");
    });
    it("fails when the same signature id fails again", () => {
        expect(nextImageErrorAction("sig-1", "sig-1")).toBe("fail");
    });
    it("refetches again for a different signature id", () => {
        expect(nextImageErrorAction("sig-1", "sig-2")).toBe("refetch");
    });
});

describe("useSignatureImageRetry", () => {
    it("refetches once per signature id, then reports failure", () => {
        const refetch = vi.fn();
        const { result } = renderHook(() => useSignatureImageRetry("sig-1", refetch));

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(1);
        expect(result.current.imageFailed).toBe(false);

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(1);
        expect(result.current.imageFailed).toBe(true);
    });

    it("manual reset clears the failure and allows one more automatic retry", () => {
        const refetch = vi.fn();
        const { result } = renderHook(() => useSignatureImageRetry("sig-1", refetch));

        act(() => result.current.onImageError());
        act(() => result.current.onImageError());
        act(() => result.current.resetImageRetry());
        expect(result.current.imageFailed).toBe(false);

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(2);
    });

    it("clears the failure when the signature id changes (new upload)", () => {
        const refetch = vi.fn();
        const { result, rerender } = renderHook(({ id }) => useSignatureImageRetry(id, refetch), {
            initialProps: { id: "sig-1" as string | undefined },
        });
        act(() => result.current.onImageError());
        act(() => result.current.onImageError());
        expect(result.current.imageFailed).toBe(true);

        rerender({ id: "sig-2" });
        expect(result.current.imageFailed).toBe(false);
    });
});
