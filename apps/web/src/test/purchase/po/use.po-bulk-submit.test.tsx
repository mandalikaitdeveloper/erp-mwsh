/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createStore, Provider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { actAsGenerationAtom, currentUserAtom } from "@/features/auth/auth.store";

const service = vi.hoisted(() => ({ bulkSubmit: vi.fn(), list: vi.fn() }));
// Hook test: only the service below the hook is mocked (FQ03).
vi.mock("@/features/purchase/po/po.service", () => service);

import { poQueries } from "@/features/purchase/po/po.queries";
import { useActionBulkSubmitPurchaseOrders, useActionPoBulkSubmit } from "@/features/purchase/po/use.po-bulk-submit";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const body = { items: [{ slug: "po-a", expected_version: 2 }, { slug: "po-b", expected_version: 1 }], expected_policy_revision: "persisted:3" };
const answer = {
    results: [
        { slug: "po-a", po_number: null, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: null, missing: [] },
        { slug: "po-b", po_number: null, outcome: "FAILED", status: "DRAFT", code: "PO_INCOMPLETE", missing: ["items"] },
    ],
    submitted_count: 1, published_count: 0, failed_count: 1, replayed: false,
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const sentKeys = (): unknown[] => service.bulkSubmit.mock.calls.map(([sent]) => (sent as { idempotency_key?: unknown }).idempotency_key);

async function send(result: { current: ReturnType<typeof useActionBulkSubmitPurchaseOrders> }, sent: typeof body): Promise<void> {
    await act(async () => {
        await result.current.mutateAsync(sent).catch(() => undefined);
    });
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    service.bulkSubmit.mockReset();
    service.list.mockReset();
});

describe("useActionBulkSubmitPurchaseOrders (BR12)", () => {
    test("sends the drafts with a UUID key and returns one result per draft", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        expect(service.bulkSubmit.mock.calls).toEqual([[{ ...body, idempotency_key: expect.stringMatching(UUID_REGEX) }]]);
        await waitFor(() => expect(result.current.data).toEqual(answer));
    });

    test("a retry of the same payload after a network error sends the same key", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, { ...body });
        const [first, second] = sentKeys();
        expect(first).toMatch(UUID_REGEX);
        expect(second).toBe(first);
    });

    test("a changed selection gets a new key", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, { ...body, items: [body.items[0]!] });
        const [first, second] = sentKeys();
        expect(second).toMatch(UUID_REGEX);
        expect(second).not.toBe(first);
    });

    test("a success gets a new key for the next run of the same payload", async () => {
        service.bulkSubmit.mockResolvedValue(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("a 409 IDEMPOTENCY_CONFLICT gets a new key for the same payload", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(409, "Idempotency key sudah dipakai", { code: "IDEMPOTENCY_CONFLICT" }));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("opening the dialog again gets a new key", async () => {
        service.bulkSubmit.mockRejectedValue(new ApiClientError(0, "Request gagal (0)"));
        const { result, rerender } = renderHook(({ open }) => useActionBulkSubmitPurchaseOrders(open), { wrapper, initialProps: { open: true } });
        await send(result, body);
        rerender({ open: false });
        rerender({ open: true });
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("a success invalidates the PO list keys and the forecast and candidate roots", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const spy = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        const keys = spy.mock.calls.flatMap(([filters]) => (filters?.queryKey ? [filters.queryKey] : []));
        expect(keys).toContainEqual(["purchase-po"]);
        expect(keys).toContainEqual(["purchase-po-candidates"]);
        expect(keys).toContainEqual(["forecast-rm"]);
        expect(spy.mock.calls.find(([filters]) => filters?.queryKey?.[0] === "purchase-po")?.[0]).toMatchObject({ type: "all" });
    });

    test("a failed request invalidates nothing", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));
        const spy = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        expect(spy).not.toHaveBeenCalled();
        await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiClientError));
    });
});

// T16 fix (FS12, DS-M07): the dialog hook on the outcome layer. A lost answer is an uncertain state, not a failure.
describe("useActionPoBulkSubmit (outcome layer, FS12)", () => {
    const user = { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } } as const;
    const command = { body };
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    let store: ReturnType<typeof createStore>;
    const outcomeWrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );

    beforeEach(() => {
        store = createStore();
        store.set(currentUserAtom, { ...user, permissions: [] });
    });

    test("sends the body with a UUID key and the identity guard, and keeps the response", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command); });
        expect(service.bulkSubmit.mock.calls).toEqual([[{ ...body, idempotency_key: expect.stringMatching(UUID_REGEX) }, expect.any(Function)]]);
        await waitFor(() => expect(result.current.response).toEqual(answer));
        expect(result.current.status).toBe("success");
    });

    test("a lost answer is the uncertain state, and Kirim Ulang resends the same key and payload", async () => {
        service.bulkSubmit.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        expect(result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });
        expect(service.bulkSubmit).toHaveBeenCalledTimes(2);
        const [first, second] = service.bulkSubmit.mock.calls.map(([sent]) => sent);
        expect(second).toEqual(first);
        await waitFor(() => expect(result.current.response).toEqual(answer));
    });

    test("a confirmed refusal is a failure with no key reuse blocked", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command).catch(() => undefined); });
        expect(result.current.response).toBeNull();
        expect(result.current.error).toBeInstanceOf(ApiClientError);
    });

    test("the guard goes to the service; after an account switch it is false and the result is dropped", async () => {
        let guard: () => boolean = () => true;
        service.bulkSubmit.mockImplementationOnce((_sent: unknown, isCurrent: () => boolean) => {
            guard = isCurrent;
            expect(isCurrent()).toBe(true);
            store.set(actAsGenerationAtom, 1);
            // As apiFetch does, the service checks `isCurrent` again when it reads the answer.
            return isCurrent() ? Promise.resolve(answer) : Promise.reject(new ApiOutcomeUnknownError("identity", new Error("identity changed")));
        });
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command).catch(() => undefined); });
        expect(guard()).toBe(false);
        expect(result.current.response).toBeNull();
        expect(result.current.status).not.toBe("success");
    });

    test("a success marks the PO list keys stale", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const spy = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command); });
        const keys = spy.mock.calls.flatMap(([filters]) => (filters?.queryKey ? [filters.queryKey] : []));
        expect(keys).toContainEqual(["purchase-po"]);
    });

    test("a success marks the Recommendation purchase totals, the candidates, and Forecast RM stale without a second fetch", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const totalsKey = ["forecast.recommendation", "purchase-totals", { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 }];
        client.setQueryData(totalsKey, { pages: [], pageParams: [] });
        client.setQueryData(["purchase-po-candidates", "x"], 1);
        client.setQueryData(["forecast-rm", "x"], 1);
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command); });
        expect(client.getQueryState(totalsKey)?.isInvalidated).toBe(true);
        expect(client.getQueryState(["purchase-po-candidates", "x"])?.isInvalidated).toBe(true);
        expect(client.getQueryState(["forecast-rm", "x"])?.isInvalidated).toBe(true);
    });

    // CODE r1 (FS12, DS-M07, FQ08): the outcome layer observes the refresh of the reads that the submit changed.
    const cachedFeed = async () => {
        service.list.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });
        await client.infiniteQuery(poQueries.feed({ tab: "draft" }));
        service.list.mockClear();
    };

    test("a confirmed submit whose refresh fails shows the saved-but-stale state", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        await cachedFeed();
        service.list.mockRejectedValue(new ApiClientError(500, "Server error"));
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command); });
        await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
        expect(service.list).toHaveBeenCalledTimes(1);
        expect(result.current.response).toEqual(answer);
    });

    test("a confirmed submit whose refresh succeeds reads the cached feed again and stays a success", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        await cachedFeed();
        service.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command); });
        await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
        expect(result.current.status).toBe("success");
    });

    test("a rejected Kirim Ulang keeps the attempt uncertain with the same key and payload", async () => {
        service.bulkSubmit.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(new ApiClientError(503, "Service unavailable"));
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        await act(async () => { await result.current.resend().catch(() => undefined); });
        expect(service.bulkSubmit).toHaveBeenCalledTimes(2);
        const [first, second] = service.bulkSubmit.mock.calls.map(([sent]) => sent);
        expect(second).toEqual(first);
        expect(result.current.status).toBe("uncertain");
        expect(result.current.response).toBeNull();
        expect(result.current.canResend).toBe(true);
    });

    test("an identity change before Kirim Ulang sends no request", async () => {
        service.bulkSubmit.mockRejectedValueOnce(lostAnswer());
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        await act(async () => { await result.current.submit(command).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        act(() => { store.set(actAsGenerationAtom, 1); });
        let sent: unknown;
        await act(async () => { sent = await result.current.resend().catch(() => "threw"); });
        expect(service.bulkSubmit).toHaveBeenCalledTimes(1);
        expect(sent).toMatchObject({ sent: false });
    });

    // CODE r2 (FQ08, FS12): a send that still waits offline has not left, so any change of the identity ends it.
    test("an identity change while the first send waits offline sends nothing and ends the attempt", async () => {
        onlineManager.setOnline(false);
        try {
            const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = result.current.submit(command); await Promise.resolve(); });
            await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
            act(() => { store.set(actAsGenerationAtom, 1); });
            onlineManager.setOnline(true);
            await act(async () => { await pending?.catch(() => undefined); });
            expect(service.bulkSubmit).not.toHaveBeenCalled();
            // The request never left, so the end is a clean failure of the first send (not an uncertain commit): no resend, no response.
            await waitFor(() => expect(result.current.status).toBe("failure"));
            expect(result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
            expect((result.current.error as ApiOutcomeUnknownError).reason).toBe("identity");
            expect(result.current.canResend).toBe(false);
            expect(result.current.response).toBeNull();
        } finally {
            onlineManager.setOnline(true);
        }
    });

    test("two parallel submits send one request", async () => {
        let release: (value: unknown) => void = () => undefined;
        service.bulkSubmit.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
        const { result } = renderHook(() => useActionPoBulkSubmit(), { wrapper: outcomeWrapper });
        let results: Array<{ sent: boolean }> = [];
        await act(async () => {
            const pending = Promise.all([result.current.submit(command), result.current.submit(command)]);
            release(answer);
            results = await pending;
        });
        expect(service.bulkSubmit).toHaveBeenCalledTimes(1);
        expect(results.filter((entry) => entry.sent)).toHaveLength(1);
    });
});
