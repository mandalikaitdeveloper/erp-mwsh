/** @vitest-environment jsdom */
// T63 (BR17, AC24 screen part, DS-M07): the Draft delete mutation carries the reason with the version, and a
// lost answer or a 404 after the resend reaches the dialog through the mutation error.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";

const deleteDraftMock = vi.fn();
const detailMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useFormPurchaseOrder } from "@/features/purchase/po/use.po";
import { useActionPoDeleteDraft } from "@/features/purchase/po/use.po-delete-draft";

type Variables = { slug: string; expected_version: number; reason?: string };

function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useFormPurchaseOrder(), { wrapper });
    const send = async (variables: Variables): Promise<void> => {
        await act(async () => {
            await hook.result.current.remove.mutateAsync(variables).catch(() => undefined);
        });
    };
    const invalidatedRoots = () => invalidateSpy.mock.calls.flatMap((call) => {
        const filters = call[0];
        return filters && typeof filters === "object" && "queryKey" in filters && Array.isArray(filters.queryKey) ? [filters.queryKey[0]] : [];
    });
    return { hook, send, invalidatedRoots, queryClient };
}

describe("useFormPurchaseOrder → remove (Hapus Draft)", () => {
    beforeEach(() => {
        deleteDraftMock.mockReset();
        detailMock.mockReset();
    });

    test("BR17: Given a reason, then the service gets it with expected_version", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const { send } = setup();
        await send({ slug: "po-a", expected_version: 3, reason: "Salah supplier" });
        expect(deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body])).toEqual([["po-a", { expected_version: 3, reason: "Salah supplier" }]]);
    });

    test("BR17: Given no reason, then the body holds the version alone (the optional reason of other drafts)", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const { send } = setup();
        await send({ slug: "po-a", expected_version: 3 });
        expect(deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body])).toEqual([["po-a", { expected_version: 3 }]]);
    });

    test("DS-M07: Given a lost answer, then the error stays the unknown-outcome error and nothing is invalidated", async () => {
        const lost = new ApiOutcomeUnknownError("network", new Error("offline"));
        deleteDraftMock.mockRejectedValueOnce(lost);
        const { hook, invalidatedRoots } = setup();
        let rejection: unknown;
        await act(async () => {
            await hook.result.current.remove.mutateAsync({ slug: "po-a", expected_version: 3, reason: "Salah" }).catch((error: unknown) => { rejection = error; });
        });
        expect(rejection).toBe(lost);
        expect(invalidatedRoots()).toEqual([]);
    });

    test("AC24: Given a 404 on the resend, then the purchase lists refresh because the draft is gone", async () => {
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(404, "Draft tidak ditemukan", { success: false, code: "NOT_FOUND" }));
        const { send, invalidatedRoots } = setup();
        await send({ slug: "po-a", expected_version: 3, reason: "Salah" });
        expect(invalidatedRoots()).toContain("purchase-po");
    });

    test("AC24: Given a 404 on the resend, then the lists are stale but the cached detail of the gone draft stays valid (the page must not swap the dialog for a load error)", async () => {
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(404, "Draft tidak ditemukan", { success: false, code: "NOT_FOUND" }));
        const { send, queryClient } = setup();
        queryClient.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
        queryClient.setQueryData(purchasePoKeys.detail("po-b"), { slug: "po-b" });
        queryClient.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { items: [] });
        await send({ slug: "po-a", expected_version: 3, reason: "Salah" });
        expect(queryClient.getQueryState(purchasePoKeys.detail("po-a"))?.isInvalidated).toBe(false);
        expect(queryClient.getQueryState(purchasePoKeys.detail("po-b"))?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(true);
    });

    test("DS-M07, P2-R3-F1: the probe reads the draft: a hit is EXISTS with the fresh detail in the cache, a 404 of the PO domain is GONE, any other failure rethrows", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useActionPoDeleteDraft("po-a", () => null), { wrapper });
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 5 });
        await expect(result.current.probe()).resolves.toEqual({ state: "EXISTS", po: { slug: "po-a", version: 5 } });
        expect(queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a", version: 5 });
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" }));
        await expect(result.current.probe()).resolves.toEqual({ state: "GONE" });
        // The route layer also answers 404 NOT_FOUND, with the error name "Not Found": it proves nothing about the draft.
        const routeLayer = new ApiClientError(404, "The requested resource does not exist", { success: false, error: "Not Found", code: "NOT_FOUND", path: "/api/app/purchase/po/po-a" });
        detailMock.mockRejectedValueOnce(routeLayer);
        await expect(result.current.probe()).rejects.toBe(routeLayer);
        const failure = new ApiClientError(500, "Gagal", { success: false, code: "INTERNAL_SERVER_ERROR" });
        detailMock.mockRejectedValueOnce(failure);
        await expect(result.current.probe()).rejects.toBe(failure);
    });

    test("Given a 400 for the reason, then the lists stay as they are", async () => {
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { success: false, details: [{ path: ["reason"], message: "Alasan penghapusan wajib diisi" }] }));
        const { send, invalidatedRoots } = setup();
        await send({ slug: "po-a", expected_version: 3 });
        expect(invalidatedRoots()).toEqual([]);
    });
});
