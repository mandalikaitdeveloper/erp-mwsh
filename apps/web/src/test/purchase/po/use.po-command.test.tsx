/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import {
    expectRecommendationReadsFetchedAgainCandidatesStale,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
    RECOMMENDATION_READS_INVALIDATIONS,
} from "@/test/forecast/recommendation/recommendation-reads";

const amend = vi.fn();
const approve = vi.fn();
const submit = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    amendPurchaseOrder: (...args: unknown[]) => amend(...args),
    approvePurchaseOrder: (...args: unknown[]) => approve(...args),
    submitPurchaseOrder: (...args: unknown[]) => submit(...args),
}));

import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const commands: Array<{ command: PurchaseOrderCommand; mock: typeof amend }> = [
    { command: { kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } }, mock: amend },
    { command: { kind: "approve", body: { expected_version: 1 } }, mock: approve },
    { command: { kind: "submit", body: { expected_version: 1, expected_policy_revision: "persisted:1" } }, mock: submit },
];
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string) => new ApiClientError(status, code, { code });
const expectedCodes = {
    amend: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", "AMEND_CURRENCY_PAID_TERM_EXISTS", "AMEND_CURRENCY_REQUIRES_ALL_PRICES", "AMEND_CURRENCY_REQUIRES_CHARGES", "AMEND_PAYMENT_TERMS_REQUIRED", "AMEND_RATE_PAID_TERM_EXISTS", "AMEND_TOTAL_BELOW_PAID", "PURCHASE_EXCHANGE_RATE_CHANGED", "PURCHASE_EXCHANGE_RATE_UNAVAILABLE", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PO_CHARGE_CHOICE_CONFLICT", "PAID_PAYMENT_TERM_LOCKED", "PAID_PAYMENT_TERM_AMOUNT_LOCKED", "PAYMENT_TERMS_TOTAL_MISMATCH", "PAYMENT_TERMS_EXCEED_TOTAL", "PAYMENT_TERM_HAS_DOCUMENTS"],
    approve: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS", "PO_INCOMPLETE", "WORK_ORDER_ALLOCATION_OVERFLOW", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET"],
    submit: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS", "STALE_PURCHASE_APPROVAL_POLICY_REVISION", "PO_INCOMPLETE", "WORK_ORDER_ALLOCATION_OVERFLOW", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET"],
};

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user("a"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [amend, approve, submit]) mock.mockReset();
});
afterEach(() => { onlineManager.setOnline(true); });

describe.each(commands)("$command.kind command outcome", ({ command, mock }) => {
    const { kind, body } = command;
    const setup = (onRefreshResult?: (fresh: boolean) => void) => renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        const outcome = useActionPurchaseOrderCommand({ slug: "po-a", kind, slot, onRefreshResult });
        return { outcome, slot };
    }, { wrapper });

    test("refreshes the active approvals count after a confirmed command", async () => {
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command); });
        expect(invalidations).toHaveBeenCalledWith(expect.objectContaining({ queryKey: [...purchasePoKeys.all, "approvals"], refetchType: "active" }));
        expect(invalidations.mock.calls).toEqual([
            [{ queryKey: purchasePoKeys.all, type: "all", refetchType: "none" }],
            [{ queryKey: candidatesKeys.all, type: "all", refetchType: "none" }],
            [{ queryKey: forecastRmKeys.all, type: "all", refetchType: "none" }],
            [{ queryKey: [...purchasePoKeys.all, "approvals"], refetchType: "active" }],
            // S2-R1-F2: the Kandidat WO root keeps refetchType none; the helper adds the Recommendation reads only.
            ...RECOMMENDATION_READS_INVALIDATIONS,
        ]);
    });

    test("fetches the Recommendation stage, blockers, and history again and marks the Kandidat WO totals stale after a confirmed command (T20)", async () => {
        const reads = observeRecommendationReads(client);
        await reads.ready();
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command); });
        await expectRecommendationReadsFetchedAgainCandidatesStale(reads);
        reads.stop();
    });

    test("fetches no Recommendation read again after a server rejection (T20)", async () => {
        const reads = observeRecommendationReads(client);
        await reads.ready();
        mock.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR"));
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    test("a server rejection is confirmed and can be acknowledged", async () => {
        mock.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR"));
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("failure");
        expect(result.current.outcome.canResend).toBe(false);
        act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key)).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
    });

    test("replays a lost answer with the same body and key", async () => {
        mock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(mock.mock.calls).toEqual([["po-a", expect.objectContaining({ ...body, idempotency_key: expect.any(String) }), expect.any(Function)], ["po-a", expect.objectContaining({ ...body, idempotency_key: expect.any(String) }), expect.any(Function)]]);
        expect(mock.mock.calls[0]?.[1]).toEqual(mock.mock.calls[1]?.[1]);
        expect(mock.mock.calls[0]?.[1].idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        expect(result.current.slot.attempt).toBeNull();
    });

    test("the slot stores exactly the codes raised only after replay", async () => {
        mock.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect([...result.current.slot.attempt!.postReplayCodes].sort()).toEqual([...expectedCodes[kind]].sort());
    });

    test.each([[429, "TOO_MANY_REQUESTS"], [422, "VALIDATION_ERROR"], [403, "FORBIDDEN"]])("resend %s %s keeps the attempt uncertain", async (status, code) => {
        mock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code));
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        expect(result.current.outcome.postReplayRejection).toBeNull();
        expect(result.current.outcome.canResend).toBe(status !== 403);
        const changed: PurchaseOrderCommand = command.kind === "amend"
            ? { kind: "amend", body: { ...command.body, expected_version: 2 } }
            : command.kind === "approve" ? { kind: "approve", body: { ...command.body, expected_version: 2 } }
                : { kind: "submit", body: { ...command.body, expected_version: 2 } };
        await act(async () => { expect(await result.current.outcome.submit(changed)).toMatchObject({ sent: false }); });
        expect(mock).toHaveBeenCalledTimes(2);
    });

    test("a later command gets a fresh key after confirmed success", async () => {
        mock.mockResolvedValue({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command); });
        await act(async () => { await result.current.outcome.submit(command); });
        expect(mock.mock.calls[0]?.[1].idempotency_key).not.toBe(mock.mock.calls[1]?.[1].idempotency_key);
    });

    test.each(["failed", "paused"] as const)("reports a %s detail refresh separately from a successful command", async (mode) => {
        const report = vi.fn();
        const detailKey = purchasePoKeys.detail("po-a");
        const refresh = vi.fn().mockRejectedValue(new Error("detail unavailable"));
        client.setQueryDefaults(detailKey, { queryFn: refresh });
        client.setQueryData(detailKey, { slug: "po-a" });
        mock.mockImplementationOnce(async () => {
            if (mode === "paused") onlineManager.setOnline(false);
            return { slug: "po-a" };
        });
        const { result } = setup(report);
        await act(async () => { expect(await result.current.outcome.submit(command)).toMatchObject({ sent: true }); });
        await waitFor(() => expect(report).toHaveBeenCalledWith(false));
        await waitFor(() => expect(result.current.outcome.status).toBe("refresh-failed"));
        if (mode === "failed") expect(refresh).toHaveBeenCalledTimes(1);
        else expect(refresh).not.toHaveBeenCalled();
        await client.cancelQueries();
    });

    test("a listed resend code ends uncertainty after acknowledgement", async () => {
        mock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION"));
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.postReplayRejection).not.toBeNull();
        act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.postReplayRejection!.key)).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
    });

    test("identity change blocks resend", async () => {
        mock.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        act(() => store.set(currentUserAtom, user("b")));
        await act(async () => { await result.current.outcome.resend(); });
        expect(mock).toHaveBeenCalledTimes(1);
    });

    test("identity change blocks an offline queued resend", async () => {
        mock.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        onlineManager.setOnline(false);
        let pending: Promise<unknown> | undefined;
        await act(async () => { pending = result.current.outcome.resend(); await Promise.resolve(); });
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        act(() => store.set(currentUserAtom, user("b")));
        onlineManager.setOnline(true);
        await act(async () => { await pending?.catch(() => undefined); });
        expect(mock).toHaveBeenCalledTimes(1);
    });

    test("identity change blocks an offline queued first send", async () => {
        onlineManager.setOnline(false);
        const { result } = setup();
        let pending: Promise<unknown> | undefined;
        await act(async () => { pending = result.current.outcome.submit(command); await Promise.resolve(); });
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        act(() => store.set(currentUserAtom, user("b")));
        onlineManager.setOnline(true);
        await act(async () => { await pending?.catch(() => undefined); });
        expect(mock).not.toHaveBeenCalled();
    });
});

test("one slot blocks a second command", async () => {
    amend.mockRejectedValueOnce(lost());
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return { amend: useActionPurchaseOrderCommand({ slug: "po-a", kind: "amend", slot }), approve: useActionPurchaseOrderCommand({ slug: "po-a", kind: "approve", slot }) };
    }, { wrapper });
    await act(async () => { await result.current.amend.submit({ kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } }).catch(() => undefined); });
    await act(async () => { expect(await result.current.approve.submit({ kind: "approve", body: { expected_version: 1 } })).toMatchObject({ sent: false }); });
    expect(approve).not.toHaveBeenCalled();
});

test("a document-locked term rejection ends an uncertain amend after acknowledgement", async () => {
    const error = new ApiClientError(400, "Termin memiliki dokumen", { code: "PAYMENT_TERM_HAS_DOCUMENTS" });
    amend.mockRejectedValueOnce(lost()).mockRejectedValueOnce(error);
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return { outcome: useActionPurchaseOrderCommand({ slug: "po-a", kind: "amend", slot }), slot };
    }, { wrapper });
    await act(async () => { await result.current.outcome.submit({ kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } }).catch(() => undefined); });
    expect(result.current.outcome.status).toBe("uncertain");
    await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
    expect(result.current.outcome.postReplayRejection?.error.message).toBe("Termin memiliki dokumen");
    act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.postReplayRejection!.key)).toBe(true); });
    expect(result.current.outcome.status).toBe("failure");
    expect(result.current.slot.attempt).toBeNull();
});

test("a hook cannot claim the slot for a different command", async () => {
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return { outcome: useActionPurchaseOrderCommand({ slug: "po-a", kind: "approve", slot }), slot };
    }, { wrapper });
    await act(async () => { expect(await result.current.outcome.submit({ kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } })).toMatchObject({ sent: false }); });
    expect(result.current.slot.attempt).toBeNull();
    expect(amend).not.toHaveBeenCalled();
});
