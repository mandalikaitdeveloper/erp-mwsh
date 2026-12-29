/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryObserver, QueryClientProvider } from "@tanstack/react-query";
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
const cancel = vi.fn();
const detail = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    amendPurchaseOrder: (...args: unknown[]) => amend(...args),
    approvePurchaseOrder: (...args: unknown[]) => approve(...args),
    submitPurchaseOrder: (...args: unknown[]) => submit(...args),
    cancelPurchaseOrder: (...args: unknown[]) => cancel(...args),
    detail: (...args: unknown[]) => detail(...args),
}));

import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function pdf(name: string): File { return new File(["%PDF-1.4"], name, { type: "application/pdf" }); }
const commands: Array<{ command: PurchaseOrderCommand; mock: typeof amend }> = [
    { command: { kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } }, mock: amend },
    { command: { kind: "approve", body: { expected_version: 1, document: pdf("ttd.pdf") } }, mock: approve },
    { command: { kind: "submit", body: { expected_version: 1, expected_policy_revision: "persisted:1" } }, mock: submit },
];
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string) => new ApiClientError(status, code, { code });
const expectedCodes = {
    amend: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", "AMEND_CURRENCY_PAID_TERM_EXISTS", "AMEND_CURRENCY_REQUIRES_ALL_PRICES", "AMEND_CURRENCY_REQUIRES_CHARGES", "AMEND_PAYMENT_TERMS_REQUIRED", "AMEND_RATE_PAID_TERM_EXISTS", "AMEND_TOTAL_BELOW_PAID", "PURCHASE_EXCHANGE_RATE_CHANGED", "PURCHASE_EXCHANGE_RATE_UNAVAILABLE", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PO_CHARGE_CHOICE_CONFLICT", "PAID_PAYMENT_TERM_LOCKED", "PAID_PAYMENT_TERM_AMOUNT_LOCKED", "PAYMENT_TERMS_TOTAL_MISMATCH", "PAYMENT_TERMS_EXCEED_TOTAL", "PAYMENT_TERM_HAS_DOCUMENTS", "PO_REVISION_PENDING", "PO_REVISION_LIMIT", "PO_SPLIT_QTY_EXCEEDED"],
    approve: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS", "PO_INCOMPLETE", "WORK_ORDER_ALLOCATION_OVERFLOW", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET"],
    cancel: ["STALE_PURCHASE_ORDER_VERSION", "PO_REVISION_PENDING", "PO_REVISION_LIMIT"],
    submit: ["STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS", "STALE_PURCHASE_APPROVAL_POLICY_REVISION", "PO_INCOMPLETE", "WORK_ORDER_ALLOCATION_OVERFLOW", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET"],
};

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user("a"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [amend, approve, submit, cancel, detail]) mock.mockReset();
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
            [{ queryKey: purchasePoKeys.approvalProgress("po-a"), refetchType: "active" }],
            // S2-R1-F2: the Kandidat WO root keeps refetchType none; the helper adds the Recommendation reads only.
            ...RECOMMENDATION_READS_INVALIDATIONS,
        ]);
    });

    // BB15: the root mark above is refetchType none, so the mounted panel "Progres Persetujuan" read nothing after the command.
    test("fetches the active approval progress of the PO again after a confirmed command (BB15)", async () => {
        const progress = vi.fn().mockResolvedValue({ steps: [] });
        const key = purchasePoKeys.approvalProgress("po-a");
        client.setQueryDefaults(key, { queryFn: progress });
        const observer = new QueryObserver(client, { queryKey: key, queryFn: progress, staleTime: 0 });
        const stop = observer.subscribe(() => undefined);
        await waitFor(() => expect(progress).toHaveBeenCalledTimes(1));
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command); });
        await waitFor(() => expect(progress).toHaveBeenCalledTimes(2));
        stop();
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

    // PU3: the amend answers PO_REVISION_PENDING and PO_SPLIT_QTY_EXCEEDED after a first attempt that wrote a pending revision.
    test.skipIf(kind !== "amend").each([[409, "PO_REVISION_PENDING"], [422, "PO_SPLIT_QTY_EXCEEDED"], [422, "PO_REVISION_LIMIT"]])(
        "a lost answer, then a resend answered with %s %s, ends as a post-replay answer",
        async (status, code) => {
            const refusal = rejection(status, code);
            mock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal);
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
            await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
            expect(result.current.outcome.postReplayRejection?.error).toBe(refusal);
            expect(result.current.outcome.canResend).toBe(false);
        },
    );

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

// PU3 T19 (BR2, BR6, FQ08, U16): the approve and the submit carry the signed document; the key follows the dialog open and the file.
describe.each([
    { kind: "approve" as const, mock: approve, command: (document: File, version = 1): PurchaseOrderCommand => ({ kind: "approve", body: { expected_version: version, document } }) },
    { kind: "submit" as const, mock: submit, command: (document: File, version = 1): PurchaseOrderCommand => ({ kind: "submit", body: { expected_version: version, expected_policy_revision: "persisted:1", document } }) },
])("$kind command with a document", ({ kind, mock, command }) => {
    const setup = () => renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return { outcome: useActionPurchaseOrderCommand({ slug: "po-a", kind, slot }), slot };
    }, { wrapper });
    const keys = () => mock.mock.calls.map(([, sentBody]) => (sentBody as { idempotency_key: string }).idempotency_key);

    test("passes the file and one key to the service", async () => {
        const document = pdf("ttd.pdf");
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command(document)); });
        expect(mock.mock.calls).toEqual([["po-a", expect.objectContaining({ expected_version: 1, document, idempotency_key: expect.stringMatching(UUID) }), expect.any(Function)]]);
        expect(mock.mock.calls[0]?.[1].document).toBe(document);
    });

    test("a lost answer then a resend sends the same key and the same file (FQ08 2)", async () => {
        const document = pdf("ttd.pdf");
        mock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command(document)).catch(() => undefined); });
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(keys()[1]).toBe(keys()[0]);
        expect(mock.mock.calls[1]?.[1].document).toBe(document);
    });

    test("a rejected resend keeps the uncertain state and the key (FQ08 3)", async () => {
        const document = pdf("ttd.pdf");
        mock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(429, "TOO_MANY_REQUESTS")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command(document)).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        expect(result.current.outcome.canResend).toBe(true);
        await act(async () => { await result.current.outcome.resend(); });
        expect(new Set(keys()).size).toBe(1);
    });

    test("an identity change before a resend sends nothing (FQ08 4)", async () => {
        mock.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command(pdf("ttd.pdf"))).catch(() => undefined); });
        act(() => store.set(currentUserAtom, user("b")));
        await act(async () => { await result.current.outcome.resend(); });
        expect(mock).toHaveBeenCalledTimes(1);
    });

    test("after a refusal the same file keeps the key and another file gets a new key (U16)", async () => {
        const first = pdf("ttd.pdf");
        mock.mockRejectedValueOnce(rejection(422, "SIGNED_DOCUMENT_INVALID")).mockRejectedValueOnce(rejection(422, "SIGNED_DOCUMENT_INVALID")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command(first)).catch(() => undefined); });
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        await act(async () => { await result.current.outcome.submit(command(first)).catch(() => undefined); });
        expect(keys()[1]).toBe(keys()[0]);
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        // Another file with the same name, size, and type is still another file.
        await act(async () => { await result.current.outcome.submit(command(pdf("ttd.pdf"))); });
        expect(keys()[2]).not.toBe(keys()[0]);
    });
});

test("the submit without a file sends no document key", async () => {
    submit.mockResolvedValueOnce({ slug: "po-a" });
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return useActionPurchaseOrderCommand({ slug: "po-a", kind: "submit", slot });
    }, { wrapper });
    await act(async () => { await result.current.submit({ kind: "submit", body: { expected_version: 1 } }); });
    expect(submit.mock.calls[0]?.[1]).not.toHaveProperty("document");
});

test("the amend returns the revision outcome of the answer", async () => {
    const revision_outcome = { revision_slug: "rev-2", type: "AMEND", status: "APPLIED", revision_no: 2 };
    amend.mockResolvedValueOnce({ slug: "po-a", revision_outcome });
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return useActionPurchaseOrderCommand({ slug: "po-a", kind: "amend", slot });
    }, { wrapper });
    await act(async () => { expect(await result.current.submit({ kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } })).toMatchObject({ sent: true, response: { revision_outcome } }); });
});

test("one slot blocks a second command", async () => {
    amend.mockRejectedValueOnce(lost());
    const { result } = renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        return { amend: useActionPurchaseOrderCommand({ slug: "po-a", kind: "amend", slot }), approve: useActionPurchaseOrderCommand({ slug: "po-a", kind: "approve", slot }) };
    }, { wrapper });
    await act(async () => { await result.current.amend.submit({ kind: "amend", body: { expected_version: 1, reason: "Update", po_date: "2026-12-01" } }).catch(() => undefined); });
    await act(async () => { expect(await result.current.approve.submit({ kind: "approve", body: { expected_version: 1, document: pdf("ttd.pdf") } })).toMatchObject({ sent: false }); });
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

// T17 (BR11, DS-M07, A30, FQ08): the cancel has no idempotency key; the version guard makes a resend safe.
describe("cancel command outcome", () => {
    const body = {
        expected_version: 3,
        reason: "Kurangi",
        cancellations: [{ item_slug: "poi-a", cancel_qty: 1, allocation_cancellations: [{ work_order_id: 41, cancel_qty: 1 }], manual_cancel_qty: 0, cancel_unit: "LINE" as const }],
    };
    const command: PurchaseOrderCommand = { kind: "cancel", body };
    const sent = () => cancel.mock.calls.map(([, sentBody]) => { const { idempotency_key: _key, ...rest } = sentBody as { idempotency_key: string }; return rest; });
    const keys = () => cancel.mock.calls.map(([, sentBody]) => (sentBody as { idempotency_key: string }).idempotency_key);
    const setup = (onRefreshResult?: (fresh: boolean) => void) => renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
        const outcome = useActionPurchaseOrderCommand({ slug: "po-a", kind: "cancel", slot, onRefreshResult });
        return { outcome, slot };
    }, { wrapper });

    test("sends the body with the idempotency key of the attempt to the cancel service (BR23)", async () => {
        cancel.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { expect(await result.current.outcome.submit(command)).toMatchObject({ sent: true }); });
        expect(cancel.mock.calls).toEqual([["po-a", { ...body, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
    });

    test("returns the revision outcome of the answer to the caller", async () => {
        const revision_outcome = { revision_slug: "rev-1", type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null };
        cancel.mockResolvedValueOnce({ slug: "po-a", revision_outcome });
        const { result } = setup();
        await act(async () => { expect(await result.current.outcome.submit(command)).toMatchObject({ sent: true, response: { revision_outcome } }); });
    });

    test.each([
        ["an unchanged body keeps the key", body, true],
        ["a changed body gets a new key (U16)", { ...body, reason: "Lain" }, false],
    ] as const)("after a refusal, %s", async (_label, next, same) => {
        cancel.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR")).mockResolvedValue({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        await act(async () => { await result.current.outcome.submit({ kind: "cancel", body: next }); });
        expect(keys()[1] === keys()[0]).toBe(same);
    });

    test("a lost answer then a resend sends the same key and body (FQ08)", async () => {
        cancel.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend(); });
        expect(keys()[1]).toBe(keys()[0]);
        expect(keys()[0]).toMatch(UUID);
    });

    test("an identity change before a resend sends nothing and keeps the cancel uncertain (FQ08)", async () => {
        cancel.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        act(() => store.set(currentUserAtom, user("b")));
        await act(async () => { await result.current.outcome.resend(); });
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(result.current.outcome.status).toBe("uncertain");
    });

    test("the slot stores the stale-version code and the PU3 revision codes as post-replay codes", async () => {
        cancel.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(result.current.slot.attempt?.postReplayCodes).toEqual(["STALE_PURCHASE_ORDER_VERSION", "PO_REVISION_PENDING", "PO_REVISION_LIMIT"]);
    });

    // BR21, AC29: a resend after a first attempt that wrote a pending revision answers 409 PO_REVISION_PENDING; the detail is read again.
    test.each([[409, "PO_REVISION_PENDING"], [422, "PO_REVISION_LIMIT"]])("a lost answer, then a resend answered with %s %s, ends as a post-replay answer and reads the detail again", async (status, code) => {
        detail.mockResolvedValue({ slug: "po-a", version: 4 });
        const refusal = rejection(status, code);
        cancel.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal);
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.postReplayRejection?.error).toBe(refusal);
        expect(result.current.outcome.canResend).toBe(false);
        if (status === 409) await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    });

    test("a first refusal (422) leaves the attempt editable", async () => {
        cancel.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("failure");
        expect(result.current.outcome.canResend).toBe(false);
        act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key)).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
        await act(async () => { expect(await result.current.outcome.submit(command)).toMatchObject({ sent: true }); });
        expect(cancel).toHaveBeenCalledTimes(2);
    });

    test("a lost answer is uncertain; the resend sends the original body", async () => {
        cancel.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        expect(result.current.outcome.canResend).toBe(true);
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(sent()).toEqual([body, body]);
        expect(result.current.slot.attempt).toBeNull();
    });

    test("a resend that is lost again stays uncertain with the same body", async () => {
        cancel.mockRejectedValueOnce(lost()).mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(sent()).toEqual([body, body, body]);
    });

    test.each([[429, "TOO_MANY_REQUESTS"], [422, "VALIDATION_ERROR"]])("a resend rejected with %s %s stays uncertain and the next resend sends the same body", async (status, code) => {
        cancel.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code)).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        expect(result.current.outcome.postReplayRejection).toBeNull();
        expect(result.current.slot.attempt?.payload).toEqual(command);
        expect(result.current.outcome.canResend).toBe(true);
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(sent()).toEqual([body, body, body]);
    });

    test.each(["first send", "resend"] as const)("a 409 on the %s refreshes the PO detail once", async (stage) => {
        detail.mockResolvedValue({ slug: "po-a", version: 4 });
        const stale = rejection(409, "STALE_PURCHASE_ORDER_VERSION");
        if (stage === "resend") cancel.mockRejectedValueOnce(lost());
        cancel.mockRejectedValueOnce(stale);
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        if (stage === "resend") await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
        expect(detail).toHaveBeenCalledWith("po-a");
        expect(client.getQueryData(purchasePoKeys.detail("po-a"))).toEqual({ slug: "po-a", version: 4 });
        if (stage === "resend") expect(result.current.outcome.postReplayRejection?.error).toBe(stale);
        else expect(result.current.outcome.firstSendFailure?.error).toBe(stale);
    });

    // F2-R1-F3 (FD05), F2-R1-F6 (FD05, 6d), F2-R1-F1: the refresh after a 409 and the check after a lost answer.
    const detailKey = purchasePoKeys.detail("po-a");
    const seedDetail = (data: object) => {
        client.setQueryDefaults(detailKey, { queryFn: () => detail("po-a") });
        client.setQueryData(detailKey, data);
    };
    const staleReads = (spy: { mock: { calls: ReadonlyArray<ReadonlyArray<unknown>> } }) =>
        spy.mock.calls
            .map(([filters]) => filters as { queryKey: unknown; refetchType?: string } | undefined)
            .filter((filters) => filters?.refetchType === "none")
            .map((filters) => filters?.queryKey);
    const itemsOf = (open_qty: number, cancelled_qty: number) => [{ slug: "poi-a", open_qty, cancelled_qty }];

    test("the refresh after a 409 reads the detail through queryClient.query and marks the other reads stale", async () => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockResolvedValue({ slug: "po-a", version: 4, items: itemsOf(0, 2) });
        cancel.mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION"));
        const reads = vi.spyOn(client, "query");
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(staleReads(invalidations)).toEqual([purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]));
        expect(reads).toHaveBeenCalledTimes(1);
        expect(reads).toHaveBeenCalledWith(expect.objectContaining({ queryKey: detailKey, staleTime: 0 }));
        expect(client.getQueryData(detailKey)).toEqual({ slug: "po-a", version: 4, items: itemsOf(0, 2) });
    });

    // F2-R2-F2 (BR11, FD05): the stale code itself proves that the PO changed; the stale marks do not wait for the GET.
    test.each(["first send", "resend"] as const)("a 409 on the %s marks the other reads stale although the detail read fails", async (stage) => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockRejectedValue(new Error("offline"));
        if (stage === "resend") cancel.mockRejectedValueOnce(lost());
        cancel.mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION"));
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        if (stage === "resend") await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(staleReads(invalidations)).toEqual([purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]);
        await expect(result.current.outcome.takeConflictRefresh()).rejects.toThrow("offline");
    });

    test("the conflict refresh of a 409 is handed over once, so the dialog reads it and never fetches again", async () => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockResolvedValue({ slug: "po-a", version: 4, items: itemsOf(0, 2) });
        cancel.mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION"));
        const { result } = setup();
        expect(result.current.outcome.takeConflictRefresh()).toBeNull();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        const taken = result.current.outcome.takeConflictRefresh();
        expect(await taken).toEqual({ slug: "po-a", version: 4, items: itemsOf(0, 2) });
        expect(result.current.outcome.takeConflictRefresh()).toBeNull();
        expect(detail).toHaveBeenCalledTimes(1);
    });

    test("Periksa Data after a lost answer marks the other reads stale when the PO changed", async () => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockResolvedValue({ slug: "po-a", version: 4, items: itemsOf(0, 2) });
        cancel.mockRejectedValueOnce(lost());
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        expect(staleReads(invalidations)).toEqual([]);
        await act(async () => { expect(await result.current.outcome.checkData()).toBe(true); });
        expect(staleReads(invalidations)).toEqual([purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]);
    });

    test("Periksa Data marks the other reads stale when only the quantities changed", async () => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockResolvedValue({ slug: "po-a", version: 3, items: itemsOf(1, 1) });
        cancel.mockRejectedValueOnce(lost());
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.checkData(); });
        expect(staleReads(invalidations)).toEqual([purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]);
    });

    test("Periksa Data leaves the other reads alone when the PO did not change", async () => {
        seedDetail({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        detail.mockResolvedValue({ slug: "po-a", version: 3, items: itemsOf(2, 0) });
        cancel.mockRejectedValueOnce(lost());
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        await act(async () => { await result.current.outcome.checkData(); });
        expect(staleReads(invalidations)).toEqual([]);
    });

    test("a refresh failure after a confirmed cancel reports fresh: false", async () => {
        const report = vi.fn();
        const detailKey = purchasePoKeys.detail("po-a");
        client.setQueryDefaults(detailKey, { queryFn: vi.fn().mockRejectedValue(new Error("detail unavailable")) });
        client.setQueryData(detailKey, { slug: "po-a" });
        cancel.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup(report);
        await act(async () => { expect(await result.current.outcome.submit(command)).toMatchObject({ sent: true }); });
        await waitFor(() => expect(report).toHaveBeenCalledWith(false));
        expect(result.current.outcome.status).toBe("refresh-failed");
    });

    test("a scope change while a resend waits offline sends no PATCH after the connection returns", async () => {
        cancel.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command).catch(() => undefined); });
        onlineManager.setOnline(false);
        let pending: Promise<unknown> | undefined;
        await act(async () => { pending = result.current.outcome.resend(); await Promise.resolve(); });
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        act(() => store.set(currentUserAtom, user("b")));
        onlineManager.setOnline(true);
        await act(async () => { await pending?.catch(() => undefined); });
        expect(cancel).toHaveBeenCalledTimes(1);
    });
});
