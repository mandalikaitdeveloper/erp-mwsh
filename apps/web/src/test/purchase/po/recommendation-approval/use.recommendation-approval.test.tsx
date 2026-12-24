/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const service = vi.hoisted(() => ({ preview: vi.fn(), approve: vi.fn() }));
vi.mock("@/features/purchase/po/recommendation-approval/recommendation-approval.service", () => service);

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { useRecommendationCommandSlot, useRecommendationDialogKey } from "@/features/forecast/recommendation/use.recommendation";
import {
    useActionRecommendationApprove,
    useRecommendationApprovalPreview,
} from "@/features/purchase/po/recommendation-approval/use.recommendation-approval";
import { describeSignedCommand } from "../../../forecast/recommendation/signed-command-cases";
import { approveResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, UNIT } from "../../../forecast/recommendation/fixtures";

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
});

describeSignedCommand({
    name: "approve", service: service.approve, response: approveResponse, refreshesCandidates: true,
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
        const key = result.current.key;
        await act(async () => { await result.current.approve.submit({ units }, key).catch(() => undefined); });
        expect(result.current.approve.status).toBe("failure");
        act(() => { result.current.approve.acknowledge(result.current.approve.firstSendFailure!.key); });
        await act(async () => { await result.current.approve.submit({ grouping: "SEPARATE", units }, key); });
        expect(service.approve.mock.calls.map(([body]) => body)).toEqual([
            { idempotency_key: key, units },
            { idempotency_key: key, grouping: "SEPARATE", units },
        ]);
    });

    test("Kirim Ulang after a lost answer sends the original body with the same key", async () => {
        service.approve.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce(approveResponse);
        const { result } = setup();
        const key = result.current.key;
        await act(async () => { await result.current.approve.submit({ grouping: "MERGE", units }, key).catch(() => undefined); });
        await act(async () => { await result.current.approve.resend(); });
        expect(service.approve.mock.calls.map(([body]) => body)).toEqual([
            { idempotency_key: key, grouping: "MERGE", units },
            { idempotency_key: key, grouping: "MERGE", units },
        ]);
    });

    test("a new dialog open uses a new key", async () => {
        service.approve.mockResolvedValue(approveResponse);
        const { result, rerender } = setup();
        await act(async () => { await result.current.approve.submit({ units }, result.current.key); });
        rerender({ open: false });
        rerender({ open: true });
        await act(async () => { await result.current.approve.submit({ units }, result.current.key); });
        const [first, second] = sentKeys();
        expect(first).not.toBe(second);
    });
});

describe("useRecommendationApprovalPreview", () => {
    test("waits for a body, then reads the preview", async () => {
        service.preview.mockResolvedValue({ unit_count: 1 });
        const { result, rerender } = renderHook(({ body }) => useRecommendationApprovalPreview(body), { wrapper, initialProps: { body: null as { units: typeof units } | null } });
        expect(result.current.fetchStatus).toBe("idle");
        rerender({ body: { units } });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(service.preview.mock.calls).toEqual([[{ units }]]);
    });
});
