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
import { revisionKeys } from "@/features/purchase/po/revision/revision.queries";
import {
    expectRecommendationReadsFetchedAgainCandidatesStale,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

const approve = vi.fn();
const returnRevision = vi.fn();
const withdraw = vi.fn();
const detail = vi.fn();
vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: (...args: unknown[]) => approve(...args),
    returnRevision: (...args: unknown[]) => returnRevision(...args),
    withdrawRevision: (...args: unknown[]) => withdraw(...args),
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));
vi.mock("@/features/purchase/po/po.service", () => ({ detail: (...args: unknown[]) => detail(...args) }));

import {
    useActionRevisionApprove,
    useActionRevisionReturn,
    useActionRevisionWithdraw,
    type PurchaseOrderRevisionCommand,
    type PurchaseOrderRevisionCommandTarget,
} from "@/features/purchase/po/revision/use.revision";

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pdf = (name: string): File => new File(["%PDF-1.4"], name, { type: "application/pdf" });
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string) => new ApiClientError(status, code, { code });

const hooks = { approve: useActionRevisionApprove, return: useActionRevisionReturn, withdraw: useActionRevisionWithdraw };

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user("a"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [approve, returnRevision, withdraw, detail]) mock.mockReset();
});
afterEach(() => { onlineManager.setOnline(true); });

// FQ08 cases (1)–(5) of T19 for each of the three hooks (BR21, BR29, U16).
describe.each([
    { kind: "approve" as const, mock: approve, command: (changed = false): PurchaseOrderRevisionCommand => ({ kind: "approve", revision_slug: "rev-1", body: { document: changed ? pdf("ttd.pdf") : sharedFile } }) },
    { kind: "return" as const, mock: returnRevision, command: (changed = false): PurchaseOrderRevisionCommand => ({ kind: "return", revision_slug: "rev-1", body: { reason: changed ? "Alasan lain" : "Harga salah" } }) },
    { kind: "withdraw" as const, mock: withdraw, command: (changed = false): PurchaseOrderRevisionCommand => ({ kind: "withdraw", revision_slug: "rev-1", body: { reason: changed ? "Alasan lain" : "Salah input" } }) },
])("$kind revision command", ({ kind, mock, command }) => {
    const setup = (onRefreshResult?: (fresh: boolean) => void) => renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
        const outcome = hooks[kind]({ slug: "po-a", slot, onRefreshResult });
        return { outcome, slot };
    }, { wrapper });
    const keys = () => mock.mock.calls.map(([, , sentBody]) => (sentBody as { idempotency_key: string }).idempotency_key);

    test("sends the PO slug, the revision slug, and one key per attempt", async () => {
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { expect(await result.current.outcome.submit(command())).toMatchObject({ sent: true }); });
        expect(mock.mock.calls).toEqual([["po-a", "rev-1", expect.objectContaining({ idempotency_key: expect.stringMatching(UUID) }), expect.any(Function)]]);
    });

    test("(1) a server rejection unlocks the form and can be acknowledged", async () => {
        mock.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR"));
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("failure");
        expect(result.current.outcome.canResend).toBe(false);
        act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key)).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
    });

    test("(2) a lost answer then a resend sends the same key and the same input and gets the replay", async () => {
        mock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        await act(async () => { expect(await result.current.outcome.resend()).toMatchObject({ sent: true }); });
        expect(keys()[1]).toBe(keys()[0]);
        expect(mock.mock.calls[1]?.[2]).toEqual(mock.mock.calls[0]?.[2]);
        expect(result.current.slot.attempt).toBeNull();
    });

    test("(3) a rejected resend keeps the uncertain state and the key", async () => {
        mock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(429, "TOO_MANY_REQUESTS")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
        expect(result.current.outcome.status).toBe("uncertain");
        expect(result.current.outcome.canResend).toBe(true);
        await act(async () => { await result.current.outcome.resend(); });
        expect(new Set(keys()).size).toBe(1);
    });

    test("(4) an identity change before a resend sends nothing", async () => {
        mock.mockRejectedValueOnce(lost());
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        act(() => store.set(currentUserAtom, user("b")));
        await act(async () => { await result.current.outcome.resend(); });
        expect(mock).toHaveBeenCalledTimes(1);
        expect(result.current.outcome.status).toBe("uncertain");
    });

    test.each(["failed", "paused"] as const)("(5) a %s detail refresh keeps the success and is reported apart", async (mode) => {
        const report = vi.fn();
        const refresh = vi.fn().mockRejectedValue(new Error("detail unavailable"));
        client.setQueryDefaults(purchasePoKeys.detail("po-a"), { queryFn: refresh });
        client.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
        mock.mockImplementationOnce(async () => {
            if (mode === "paused") onlineManager.setOnline(false);
            return { slug: "po-a" };
        });
        const { result } = setup(report);
        await act(async () => { expect(await result.current.outcome.submit(command())).toMatchObject({ sent: true }); });
        await waitFor(() => expect(report).toHaveBeenCalledWith(false));
        await waitFor(() => expect(result.current.outcome.status).toBe("refresh-failed"));
        await client.cancelQueries();
    });

    test("after a refusal the same input keeps the key and a changed input gets a new key (U16)", async () => {
        mock.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR")).mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        expect(keys()[1]).toBe(keys()[0]);
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        // A changed file (another object, same name) or a changed reason is another input.
        await act(async () => { await result.current.outcome.submit(command(true)); });
        expect(keys()[2]).not.toBe(keys()[0]);
    });

    test("a later command gets a fresh key after a confirmed success", async () => {
        mock.mockResolvedValue({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()); });
        await act(async () => { await result.current.outcome.submit(command()); });
        expect(keys()[1]).not.toBe(keys()[0]);
    });

    test("a confirmed command marks the PO root stale and fetches detail, revisions, approvals, and history again", async () => {
        mock.mockResolvedValueOnce({ slug: "po-a" });
        const invalidations = vi.spyOn(client, "invalidateQueries");
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()); });
        const calls = invalidations.mock.calls.map(([filters]) => filters);
        expect(calls).toContainEqual({ queryKey: purchasePoKeys.all, type: "all", refetchType: "none" });
        for (const queryKey of [purchasePoKeys.detail("po-a"), revisionKeys.list("po-a"), [...purchasePoKeys.all, "approvals"], purchasePoKeys.history("po-a")]) {
            expect(calls).toContainEqual({ queryKey, refetchType: "active" });
        }
    });

    test("a confirmed command fetches the Recommendation reads again, a rejection fetches none", async () => {
        const reads = observeRecommendationReads(client);
        await reads.ready();
        mock.mockRejectedValueOnce(rejection(422, "VALIDATION_ERROR")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.outcome.submit(command()).catch(() => undefined); });
        expectRecommendationReadsNotFetchedAgain(reads);
        act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
        await act(async () => { await result.current.outcome.submit(command()); });
        await expectRecommendationReadsFetchedAgainCandidatesStale(reads);
        reads.stop();
    });

    test("a hook cannot claim the slot for another kind of command", async () => {
        const other: PurchaseOrderRevisionCommand = kind === "approve"
            ? { kind: "return", revision_slug: "rev-1", body: { reason: "x" } }
            : { kind: "approve", revision_slug: "rev-1", body: { document: sharedFile } };
        const { result } = setup();
        await act(async () => { expect(await result.current.outcome.submit(other)).toMatchObject({ sent: false }); });
        expect(result.current.slot.attempt).toBeNull();
        expect(mock).not.toHaveBeenCalled();
    });
});

const sharedFile = pdf("ttd.pdf");

describe("approve revision files", () => {
    const setup = () => renderHook(() => {
        const slot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
        return useActionRevisionApprove({ slug: "po-a", slot });
    }, { wrapper });

    test("passes both files of a split to the service", async () => {
        const document = pdf("a.pdf");
        const document_b = pdf("b.pdf");
        approve.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.submit({ kind: "approve", revision_slug: "rev-1", body: { document, document_b } }); });
        expect(approve.mock.calls[0]?.[2].document).toBe(document);
        expect(approve.mock.calls[0]?.[2].document_b).toBe(document_b);
    });

    test("a changed document_b alone gets a new key after a refusal (U16)", async () => {
        const document = pdf("a.pdf");
        approve.mockRejectedValueOnce(rejection(422, "SIGNED_DOCUMENT_INVALID")).mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.submit({ kind: "approve", revision_slug: "rev-1", body: { document, document_b: pdf("b.pdf") } }).catch(() => undefined); });
        act(() => { result.current.acknowledge(result.current.firstSendFailure!.key); });
        await act(async () => { await result.current.submit({ kind: "approve", revision_slug: "rev-1", body: { document, document_b: pdf("b.pdf") } }); });
        expect(approve.mock.calls[1]?.[2].idempotency_key).not.toBe(approve.mock.calls[0]?.[2].idempotency_key);
    });

    test("a cancel of the open quantity sends no file keys", async () => {
        approve.mockResolvedValueOnce({ slug: "po-a" });
        const { result } = setup();
        await act(async () => { await result.current.submit({ kind: "approve", revision_slug: "rev-1", body: {} }); });
        expect(approve.mock.calls[0]?.[2]).not.toHaveProperty("document");
        expect(approve.mock.calls[0]?.[2]).not.toHaveProperty("document_b");
    });
});
