/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MakeQueryClient } from "@/lib/query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const service = vi.hoisted(() => ({ preview: vi.fn(), approve: vi.fn() }));
vi.mock("@/features/purchase/po/recommendation-approval/recommendation-approval.service", () => service);
const submitService = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/recommendation/recommendation.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/recommendation.service")>()),
    submit: submitService,
}));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { useRecommendationCommandSlot, useRecommendationDialogKey } from "@/features/forecast/recommendation/use.recommendation";
import {
    useActionRecommendationApprove,
    useRecommendationApprovalPreview,
} from "@/features/purchase/po/recommendation-approval/use.recommendation-approval";
import { useActionRecommendationSubmit } from "@/features/forecast/recommendation/use.recommendation";
import { describeSignedCommand } from "@/test/forecast/recommendation/signed-command-cases";
import { approveResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, replayedOf, submitResponse, UNIT } from "@/test/forecast/recommendation/fixtures";

const units = [{ mode: "SIGNED" as const, unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }];
const user: AuthUser = { id: "m", email: "m@test.local", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mira", last_name: null, photo: null } };
let client: QueryClient;
let store: ReturnType<typeof createStore>;
const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
);

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, user);
    service.preview.mockReset();
    service.approve.mockReset();
    submitService.mockReset();
});

// S1-R2-F6: the server raises NOT_EMPTY for an EMPTY entry whose WO now has a quantity above 0 (flow.md:295-303).
const emptyUnits = [{ mode: "EMPTY" as const, unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: null }];

describeSignedCommand({
    name: "approve", service: service.approve, response: approveResponse, refreshesCandidates: true, replayedResponse: replayedOf(approveResponse),
    postReplayRefusal: { status: 422, code: "RECOMMENDATION_NOT_EMPTY", body: { units: emptyUnits } },
    body: { units },
    useHook: useActionRecommendationApprove,
});

describe("approve key per dialog open (PI3)", () => {
    function setup() {
        return renderHook(({ open }) => {
            const slot = useRecommendationCommandSlot();
            const key = useRecommendationDialogKey(open);
            const approve = useActionRecommendationApprove({ slot, units: [{ unit: UNIT, lifecycle_id: LIFECYCLE_ID }] });
            return { approve, key };
        }, { wrapper, initialProps: { open: true } });
    }
    const sentKeys = () => service.approve.mock.calls.map(([body]) => body.idempotency_key);

    test("the send with the chosen grouping after RECOMMENDATION_GROUPING_REQUIRED uses the same key", async () => {
        service.approve
            .mockRejectedValueOnce(new ApiClientError(409, "Pilih cara pengelompokan", { code: "RECOMMENDATION_GROUPING_REQUIRED", details: { merge_po_count: 1, separate_po_count: 2 } }))
            .mockResolvedValueOnce(approveResponse);
        const { result } = setup();
        const key = result.current.key!;
        await act(async () => { await result.current.approve.submit({ units }, key).catch(() => undefined); });
        expect(result.current.approve.status).toBe("failure");
        act(() => { result.current.approve.acknowledge(result.current.approve.firstSendFailure!.key); });
        await act(async () => { await result.current.approve.submit({ grouping: "SEPARATE", units }, key); });
        expect(service.approve.mock.calls.map(([body]) => body)).toEqual([
            { idempotency_key: key, units },
            { idempotency_key: key, grouping: "SEPARATE", units },
        ]);
    });

    test("Kirim Ulang after a lost answer sends the original body with the same key and passes the stored Draft PO links on", async () => {
        const replayed = replayedOf(approveResponse);
        service.approve.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce(replayed);
        const { result } = setup();
        const key = result.current.key!;
        await act(async () => { await result.current.approve.submit({ grouping: "MERGE", units }, key).catch(() => undefined); });
        let resent: Awaited<ReturnType<typeof result.current.approve.resend>> | undefined;
        await act(async () => { resent = await result.current.approve.resend(); });
        expect(service.approve.mock.calls.map(([body]) => body)).toEqual([
            { idempotency_key: key, grouping: "MERGE", units },
            { idempotency_key: key, grouping: "MERGE", units },
        ]);
        expect(resent).toEqual({ sent: true, response: replayed });
        expect(resent?.sent && resent.response.results[0]?.draft_pos).toEqual([{ po_slug: "po-ffo-1", po_category: "FRAGRANCE", supplier_name: "PT Wangi" }]);
    });

    test("a new dialog open uses a new key", async () => {
        service.approve.mockResolvedValue(approveResponse);
        const { result, rerender } = setup();
        await act(async () => { await result.current.approve.submit({ units }, result.current.key!); });
        rerender({ open: false });
        expect(result.current.key).toBeNull();
        rerender({ open: true });
        await act(async () => { await result.current.approve.submit({ units }, result.current.key!); });
        const [first, second] = sentKeys();
        expect(first).not.toBe(second);
    });
});

describe("useRecommendationApprovalPreview", () => {
    const preview = (unit_count: number) => ({ unit_count });

    test("waits for a body, then reads the preview", async () => {
        service.preview.mockResolvedValue(preview(1));
        const { result, rerender } = renderHook(({ body }) => useRecommendationApprovalPreview(body), { wrapper, initialProps: { body: null as { units: typeof units } | null } });
        expect(result.current.fetchStatus).toBe("idle");
        rerender({ body: { units } });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(service.preview.mock.calls).toEqual([[{ units }]]);
    });

    // S1-R1-F2: "Perbarui Pratinjau" sends a new request, also for the scope that the dialog shows now.
    test("a repeated Perbarui Pratinjau on the same scope sends a new request", async () => {
        service.preview.mockResolvedValueOnce(preview(1)).mockResolvedValueOnce(preview(2));
        const { result } = renderHook(() => useRecommendationApprovalPreview({ units }), { wrapper });
        await waitFor(() => expect(result.current.data).toEqual(preview(1)));
        await act(async () => { await result.current.refresh(); });
        expect(service.preview).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(result.current.data).toEqual(preview(2)));
    });

    // S1-R2-F2: the first read still runs, so the cache holds no data and TanStack Query would reuse that request.
    test("Perbarui Pratinjau while the first request runs discards it and sends a new request", async () => {
        let answerFirst: (value: unknown) => void = () => undefined;
        service.preview.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; })).mockResolvedValueOnce(preview(2));
        const { result } = renderHook(() => useRecommendationApprovalPreview({ units }), { wrapper });
        await waitFor(() => expect(service.preview).toHaveBeenCalledTimes(1));
        await act(async () => { await result.current.refresh(); });
        await act(async () => { answerFirst(preview(1)); });
        await waitFor(() => expect(result.current.data).toEqual(preview(2)));
        expect(service.preview).toHaveBeenCalledTimes(2);
    });

    // S2-R3-F2: the app default is no refetch on focus, so the preview sets it.
    test("the open preview is fetched again when the window gets the focus back (app QueryClient)", async () => {
        client = MakeQueryClient();
        service.preview.mockResolvedValue(preview(1));
        const { result } = renderHook(() => useRecommendationApprovalPreview({ units }), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
        await waitFor(() => expect(service.preview).toHaveBeenCalledTimes(2));
        focusManager.setFocused(undefined);
    });

    test("a scope that the dialog read before is read again, never shown from the cache", async () => {
        client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15 * 60 * 1000 }, mutations: { retry: false } } });
        const other = [{ ...units[0]!, unit: { ...UNIT, month: 4 } }];
        service.preview.mockResolvedValue(preview(1));
        const { result, rerender } = renderHook(({ body }) => useRecommendationApprovalPreview(body), { wrapper, initialProps: { body: { units } } });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender({ body: { units: other } });
        await waitFor(() => expect(service.preview).toHaveBeenCalledTimes(2));
        rerender({ body: { units } });
        await waitFor(() => expect(service.preview).toHaveBeenCalledTimes(3));
    });

    test.each([
        ["an approve", () => {
            service.approve.mockResolvedValueOnce(approveResponse);
            return (slot: ReturnType<typeof useRecommendationCommandSlot>) => useActionRecommendationApprove({ slot, units: [{ unit: UNIT, lifecycle_id: LIFECYCLE_ID }] });
        }, { units }],
        ["a submit", () => {
            submitService.mockResolvedValueOnce(submitResponse);
            return (slot: ReturnType<typeof useRecommendationCommandSlot>) => useActionRecommendationSubmit({ slot, units: [{ unit: UNIT, lifecycle_id: LIFECYCLE_ID }] });
        }, { unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID }],
    ] as const)("%s that changes the classification fetches the open preview again", async (_name, arrange, body) => {
        client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15 * 60 * 1000 }, mutations: { retry: false } } });
        const useWriter = arrange();
        service.preview.mockResolvedValueOnce(preview(2)).mockResolvedValueOnce(preview(1));
        const { result } = renderHook(() => {
            const slot = useRecommendationCommandSlot();
            const writer = useWriter(slot) as { submit: (body: never, key: string) => Promise<unknown> };
            return { preview: useRecommendationApprovalPreview({ units }), writer };
        }, { wrapper });
        await waitFor(() => expect(result.current.preview.data).toEqual(preview(2)));
        await act(async () => { await result.current.writer.submit(body as never, "3c2b1a0f-9e8d-4c7b-a6f5-e4d3c2b1a0f9"); });
        await waitFor(() => expect(result.current.preview.data).toEqual(preview(1)));
        expect(service.preview).toHaveBeenCalledTimes(2);
    });
});
