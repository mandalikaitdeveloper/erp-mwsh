/** @vitest-environment jsdom */
// T63 (BR17, AC24 screen part, DS-M07): the Hapus Draf hook carries the reason with the version, keeps a lost answer as an
// unknown outcome, and refreshes the lists after a success without touching the cached detail of the deleted draft.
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
import { useActionPoDeleteDraft } from "@/features/purchase/po/use.po-delete-draft";

type Body = { expected_version: number; reason?: string };

function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useActionPoDeleteDraft("po-a", () => null), { wrapper });
    const send = async (body: Body): Promise<void> => {
        await act(async () => {
            await hook.result.current.submit({ slug: "po-a", body }).catch(() => undefined);
        });
    };
    const invalidatedRoots = () => invalidateSpy.mock.calls.flatMap((call) => {
        const filters = call[0];
        return filters && typeof filters === "object" && "queryKey" in filters && Array.isArray(filters.queryKey) ? [filters.queryKey[0]] : [];
    });
    return { hook, send, invalidatedRoots, queryClient };
}

describe("useActionPoDeleteDraft (Hapus Draft)", () => {
    beforeEach(() => {
        deleteDraftMock.mockReset();
        detailMock.mockReset();
    });

    test("BR17: Given a reason, then the service gets it with expected_version", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const { send } = setup();
        await send({ expected_version: 3, reason: "Salah supplier" });
        expect(deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body])).toEqual([["po-a", { expected_version: 3, reason: "Salah supplier" }]]);
    });

    test("BR17: Given no reason, then the body holds the version alone (the optional reason of other drafts)", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const { send } = setup();
        await send({ expected_version: 3 });
        expect(deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body])).toEqual([["po-a", { expected_version: 3 }]]);
    });

    test("DS-M07: Given a lost answer, then the attempt is unknown and nothing is invalidated", async () => {
        const lost = new ApiOutcomeUnknownError("network", new Error("offline"));
        deleteDraftMock.mockRejectedValueOnce(lost);
        const { hook, send, invalidatedRoots } = setup();
        await send({ expected_version: 3, reason: "Salah" });
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.error).toBe(lost);
        expect(invalidatedRoots()).toEqual([]);
    });

    test("AC24: Given a success, then the lists refresh but the cached detail of the deleted draft stays valid (the dialog holds the outcome)", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        const { send, invalidatedRoots, queryClient } = setup();
        queryClient.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
        queryClient.setQueryData(purchasePoKeys.detail("po-b"), { slug: "po-b" });
        queryClient.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { items: [] });
        await send({ expected_version: 3, reason: "Salah" });
        expect(invalidatedRoots()).toContain("purchase-po");
        expect(queryClient.getQueryState(purchasePoKeys.detail("po-a"))?.isInvalidated).toBe(false);
        expect(queryClient.getQueryState(purchasePoKeys.detail("po-b"))?.isInvalidated).toBe(true);
        expect(queryClient.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(true);
    });

    test("DS-M07, P2-R3-F1: the probe reads the draft: a hit is EXISTS with the fresh detail in the cache, a 404 of the PO domain is GONE, any other failure rethrows", async () => {
        const { hook, queryClient } = setup();
        const { result } = hook;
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

    // R6-F2: the hook owns the eviction of a draft that is proved gone: at once when its dialog is gone, and when the hook goes
    // away when the dialog is still mounted (a refetch of the gone detail would replace the screen that holds the outcome).
    describe("the detail of a draft that is proved gone leaves the cache with the hook (R6-F2)", () => {
        const domain404 = () => new ApiClientError(404, "Purchase Order tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" });
        const lostThen = async (): Promise<ReturnType<typeof setup>> => {
            deleteDraftMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("offline")));
            const mounted = setup();
            mounted.queryClient.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
            await mounted.send({ expected_version: 3 });
            return mounted;
        };

        test("a 404 of the PO domain on the resend: the detail stays while the hook is mounted and leaves when the hook goes away", async () => {
            const mounted = await lostThen();
            deleteDraftMock.mockRejectedValueOnce(domain404());
            await act(async () => { await mounted.hook.result.current.resend().catch(() => undefined); });
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a" });

            mounted.hook.unmount();
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toBeUndefined();
        });

        test("a probe that finds the draft gone: the detail leaves when the hook goes away", async () => {
            const mounted = await lostThen();
            detailMock.mockRejectedValueOnce(domain404());
            await act(async () => { await mounted.hook.result.current.probe(); });
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a" });

            mounted.hook.unmount();
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toBeUndefined();
        });

        test("a success: the detail leaves when the hook goes away", async () => {
            deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
            const mounted = setup();
            mounted.queryClient.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
            await mounted.send({ expected_version: 3 });
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a" });

            mounted.hook.unmount();
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toBeUndefined();
        });

        test("no proof, no eviction: an unknown answer leaves the detail alone", async () => {
            const mounted = await lostThen();
            mounted.hook.unmount();
            expect(mounted.queryClient.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a" });
        });
    });

    test("Given a 400 for the reason, then the lists stay as they are", async () => {
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { success: false, details: [{ path: ["reason"], message: "Alasan penghapusan wajib diisi" }] }));
        const { send, invalidatedRoots } = setup();
        await send({ expected_version: 3 });
        expect(invalidatedRoots()).toEqual([]);
    });
});
