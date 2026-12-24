/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const decideMock = vi.fn();
const linkMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    decideRejectFollowup: (...args: unknown[]) => decideMock(...args),
    rejectFollowupPhotoLink: (...args: unknown[]) => linkMock(...args),
}));

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { useFormRejectFollowup, useRejectPhotoLink } from "@/features/purchase/po/use.po-reject-followup";
import { ResponseRecommendationUnitSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { unitResponse } from "@/test/forecast/recommendation/fixtures";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    expectUnitBlockers,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={createStore()}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
}

const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const variables = (reason = "Cetakan cacat") => ({
    slug: "po-a",
    followupSlug: "fu-1",
    body: { expected_version: 5, outcome: "REPLACE" as const, reason },
});
const keys = () => decideMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
const response = { followup: { slug: "fu-1", status: "DONE" }, version: 6 };

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    decideMock.mockReset();
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe("useFormRejectFollowup", () => {
    test("sends the service call with a UUID idempotency key and invalidates PO and tracking", async () => {
        decideMock.mockResolvedValueOnce(response);
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()); });
        expect(decideMock.mock.calls).toEqual([
            ["po-a", "fu-1", { expected_version: 5, outcome: "REPLACE", reason: "Cetakan cacat", idempotency_key: expect.stringMatching(KEY_PATTERN) }],
        ]);
        expect(spy.mock.calls.map((call) => call[0])).toEqual(
            expect.arrayContaining([
                { queryKey: purchasePoKeys.all, type: "all" },
                { queryKey: purchaseTrackingKeys.all, type: "all" },
            ]),
        );
    });

    test("a retry of the same payload reuses the key and a changed reason renews it", async () => {
        decideMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables("Alasan lain")); });
        const [first, second, third] = keys();
        expect(first).toBe(second);
        expect(third).not.toBe(first);
    });

    test("opening the dialog again renews the key", async () => {
        decideMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce(response);
        const { result, rerender } = renderHook(({ open }) => useFormRejectFollowup(open), { wrapper, initialProps: { open: true } });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        rerender({ open: false });
        rerender({ open: true });
        await act(async () => { await result.current.mutateAsync(variables()); });
        const [first, second] = keys();
        expect(first).not.toBe(second);
    });

    test("a 409 IDEMPOTENCY_CONFLICT releases the key, so the same payload gets a new one (F-REJ-2)", async () => {
        const conflict = new ApiClientError(409, "Kunci dipakai payload lain", { code: "IDEMPOTENCY_CONFLICT" });
        decideMock.mockRejectedValueOnce(conflict).mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables()); });
        const [first, second] = keys();
        expect(first).not.toBe(second);
    });

    test("another 409 (stale PO version) keeps the key for the same payload", async () => {
        decideMock.mockRejectedValueOnce(new ApiClientError(409, "PO berubah", { code: "STALE_VERSION" })).mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables()); });
        const [first, second] = keys();
        expect(first).toBe(second);
    });
});

// A REPLACE writes a REJECT_REPLACE quantity correction, which reopens PO quantity (coverage.ts, P1-R4-F3, P4-R4-F5).
describe("Recommendation reads after a reject follow-up decision (T20)", () => {
    // S2-R1-F8: Mulai Revisi is for an APPROVED unit (flow.md:76), so the scenario starts there without a blocker.
    const signer = { signer_name: "Rina", signer_email: "rina@test.local", signature_url: null, signed_at: "2027-02-20T08:00:00.000Z" };
    const approvedUnit = ResponseRecommendationUnitSchema.parse({
        ...unitResponse,
        stage: "APPROVED",
        maker: { sign_off_id: "1c0a5d3f-6e7b-4c8d-9eaf-102b3c4d5e6f", ...signer },
        approver: { sign_off_id: "2d1b6e4a-7f8c-4d9e-afb0-213c4d5e6f70", ...signer, is_empty_confirmation: false },
        blockers: [],
    });
    const approvedWithOpenPo = ResponseRecommendationUnitSchema.parse({
        ...approvedUnit,
        blockers: [{ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY" }],
    });

    test("a REPLACE decision fetches the APPROVED unit again, which now shows the open PO quantity blocker", async () => {
        const reads = observeRecommendationReads(queryClient, { unit: [approvedUnit, approvedWithOpenPo] });
        await reads.ready();
        await expectUnitBlockers(reads, []);
        expect(reads.observers.unit.getCurrentResult().data?.stage).toBe("APPROVED");
        decideMock.mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });

        await act(async () => { await result.current.mutateAsync(variables()); });

        await expectRecommendationReadsFetchedAgain(reads);
        await expectUnitBlockers(reads, ["PO_OPEN_QTY"]);
        expect(reads.observers.unit.getCurrentResult().data?.stage).toBe("APPROVED");
        reads.stop();
    });

    test("a refused decision fetches no Recommendation read again", async () => {
        const reads = observeRecommendationReads(queryClient);
        await reads.ready();
        decideMock.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));
        const { result } = renderHook(() => useFormRejectFollowup(true), { wrapper });

        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});

describe("useRejectPhotoLink (lot-inspection AB12)", () => {
    test("reads one link per open, and the cache drops it when the photo closes", async () => {
        linkMock.mockResolvedValue({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
        const { result, unmount } = renderHook(() => useRejectPhotoLink("po-a", "photo-1"), { wrapper });
        await waitFor(() => expect(result.current.data?.url).toBe("https://files.example.com/a.jpg"));
        expect(linkMock.mock.calls).toEqual([["po-a", "photo-1"]]);
        unmount();
        await waitFor(() => expect(queryClient.getQueryCache().getAll()).toEqual([]));
    });
});
