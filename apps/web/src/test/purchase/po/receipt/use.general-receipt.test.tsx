/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";

const receiveGeneralMock = vi.fn();
const reverseGeneralMock = vi.fn();

vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    receiveGeneral: (...args: unknown[]) => receiveGeneralMock(...args),
    reverseGeneral: (...args: unknown[]) => reverseGeneralMock(...args),
    reverse: vi.fn(),
}));

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionPurchaseGeneralReceive, useActionPurchaseGeneralReverse } from "@/features/purchase/po/receipt/use.general-receipt";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lines = (qty: number) => ({ notes: null, items: [{ po_item_slug: "poi-a", qty }] });

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;

function wrapper({ children }: { children: ReactNode }) {
    return (
        <Provider store={store}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </Provider>
    );
}

const keyOf = (mock: ReturnType<typeof vi.fn>, call: number): string =>
    (mock.mock.calls[call] as [string, { idempotency_key: string }])[1].idempotency_key;

describe("useActionPurchaseGeneralReceive (FS10)", () => {
    beforeEach(() => {
        queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        store = createStore();
        receiveGeneralMock.mockReset();
    });
    afterEach(() => vi.restoreAllMocks());

    test("sends a UUID key and the PO slug", async () => {
        receiveGeneralMock.mockResolvedValue(undefined);
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));

        expect(receiveGeneralMock.mock.calls[0]?.[0]).toBe("po-a");
        expect(keyOf(receiveGeneralMock, 0)).toMatch(UUID);
        expect(receiveGeneralMock.mock.calls[0]?.[1]).toEqual({ ...lines(3), idempotency_key: keyOf(receiveGeneralMock, 0) });
    });

    test("a replay of the same payload after an error keeps the key", async () => {
        receiveGeneralMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal")).mockResolvedValueOnce(undefined);
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }).catch(() => undefined));
        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));

        expect(keyOf(receiveGeneralMock, 1)).toBe(keyOf(receiveGeneralMock, 0));
    });

    test("a changed payload gets a new key", async () => {
        receiveGeneralMock.mockRejectedValueOnce(new ApiClientError(422, "Lebih")).mockResolvedValueOnce(undefined);
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(30) }).catch(() => undefined));
        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));

        expect(keyOf(receiveGeneralMock, 1)).not.toBe(keyOf(receiveGeneralMock, 0));
    });

    test("success resets the key", async () => {
        receiveGeneralMock.mockResolvedValue(undefined);
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));
        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));

        expect(keyOf(receiveGeneralMock, 1)).not.toBe(keyOf(receiveGeneralMock, 0));
    });

    test("a new dialog open gets a new key", async () => {
        receiveGeneralMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
        const { result, rerender } = renderHook(({ open }) => useActionPurchaseGeneralReceive(open), {
            wrapper, initialProps: { open: true },
        });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }).catch(() => undefined));

        rerender({ open: false });
        rerender({ open: true });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }).catch(() => undefined));

        expect(keyOf(receiveGeneralMock, 1)).not.toBe(keyOf(receiveGeneralMock, 0));
    });

    test("success invalidates the PO root with type all and sets the toast", async () => {
        receiveGeneralMock.mockResolvedValue(undefined);
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }));

        await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: purchasePoKeys.all, type: "all" }));
        expect(store.get(notificationAtom)).toMatchObject({ message: "Penerimaan barang umum dicatat." });
    });

    test("a 409 refreshes the PO detail", async () => {
        receiveGeneralMock.mockRejectedValue(new ApiClientError(409, "Berubah"));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionPurchaseGeneralReceive(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", body: lines(3) }).catch(() => undefined));

        expect(invalidate).toHaveBeenCalledWith({ queryKey: purchasePoKeys.detail("po-a") });
    });
});

describe("useActionPurchaseGeneralReverse (FS10)", () => {
    beforeEach(() => {
        queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        store = createStore();
        reverseGeneralMock.mockReset();
    });

    const call = (index: number) => reverseGeneralMock.mock.calls[index] as [string, string, { idempotency_key: string; reason: string }];

    test("sends the PO slug, receipt slug, reason, and one key", async () => {
        reverseGeneralMock.mockResolvedValue(undefined);
        const { result } = renderHook(() => useActionPurchaseGeneralReverse(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", receiptSlug: "rcv-1", reason: "Salah input" }));

        expect(call(0)[0]).toBe("po-a");
        expect(call(0)[1]).toBe("rcv-1");
        expect(call(0)[2].reason).toBe("Salah input");
        expect(call(0)[2].idempotency_key).toMatch(UUID);
    });

    test("a replay with the same reason keeps the key and a changed reason renews it", async () => {
        reverseGeneralMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
        const { result } = renderHook(() => useActionPurchaseGeneralReverse(true), { wrapper });
        const run = (reason: string) =>
            act(() => result.current.mutateAsync({ poSlug: "po-a", receiptSlug: "rcv-1", reason }).catch(() => undefined));

        await run("Salah input");
        await run("Salah input");
        await run("Barang retur");

        expect(call(1)[2].idempotency_key).toBe(call(0)[2].idempotency_key);
        expect(call(2)[2].idempotency_key).not.toBe(call(0)[2].idempotency_key);
    });

    test("a 409 on a second reversal refreshes the PO detail", async () => {
        reverseGeneralMock.mockRejectedValue(new ApiClientError(409, "Sudah dibatalkan"));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionPurchaseGeneralReverse(true), { wrapper });

        await act(() => result.current.mutateAsync({ poSlug: "po-a", receiptSlug: "rcv-1", reason: "x" }).catch(() => undefined));

        expect(invalidate).toHaveBeenCalledWith({ queryKey: purchasePoKeys.detail("po-a") });
    });
});
