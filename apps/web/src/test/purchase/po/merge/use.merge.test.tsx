/** @vitest-environment jsdom */
// T16 (BR9, BR18, ui.md U6, U10, FQ08): the READ hook of the Gabung Draft page and the write hook on the outcome layer.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { RequestMergeDTO, ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";

const previewMock = vi.fn();
const mergeMock = vi.fn();
vi.mock("@/features/purchase/po/merge/merge.service", () => ({
    previewMerge: (...args: unknown[]) => previewMock(...args),
    mergeDrafts: (...args: unknown[]) => mergeMock(...args),
}));

import { useActionMergeDrafts, useMergePreview } from "@/features/purchase/po/merge/use.merge";

type Body = Omit<RequestMergeDTO, "idempotency_key">;
const BODY: Body = { drafts: [{ slug: "po-a", expected_version: 3 }, { slug: "po-b", expected_version: 2 }], main_slug: "po-a", reason: "Satu supplier" };
const OTHER_BODY: Body = { ...BODY, reason: "Hemat ongkos kirim" };
const FIRST: ResponseMergeDTO = { main: { slug: "po-a", version: 4, line_count: 5 }, removed: [{ slug: "po-b", po_label: "DPO-002" }], replayed: false };
const REPLAY: ResponseMergeDTO = { ...FIRST, replayed: true };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });
const setup = (options?: Parameters<typeof useActionMergeDrafts>[0]) => renderHook(() => useActionMergeDrafts(options), { wrapper });
const keyOf = (call: number): unknown => (mergeMock.mock.calls[call]?.[0] as { idempotency_key?: string } | undefined)?.idempotency_key;
const sendBody = async (hook: ReturnType<typeof setup>, body: Body = BODY): Promise<void> => {
    await act(async () => { await hook.result.current.submit(body).catch(() => undefined); });
};
const resend = async (hook: ReturnType<typeof setup>): Promise<void> => {
    await act(async () => { await hook.result.current.resend().catch(() => undefined); });
};

beforeEach(async () => {
    store = createStore();
    store.set(currentUserAtom, user("a"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [previewMock, mergeMock]) mock.mockReset();
    // The page keeps the detail of the main draft mounted: it is the read that a save refreshes (a missing target counts as stale).
    await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => ({ slug: "po-a" }) });
});
afterEach(() => { onlineManager.setOnline(true); });

describe("useMergePreview (ui.md U6)", () => {
    test("waits for its input: no request without it", async () => {
        const { result } = renderHook(() => useMergePreview(null), { wrapper });
        await act(async () => { await Promise.resolve(); });
        expect(previewMock).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.data).toBeUndefined();
    });

    test("reads with the input, and a changed main draft is a new read", async () => {
        previewMock.mockResolvedValue({ drafts: [], differences: [], result: null, blockers: [] });
        const preview = { drafts: BODY.drafts, main_slug: "po-a" };
        const { rerender } = renderHook(({ body }) => useMergePreview(body), { wrapper, initialProps: { body: preview } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(1));
        rerender({ body: { ...preview, main_slug: "po-b" } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        expect(previewMock.mock.calls).toEqual([[preview], [{ ...preview, main_slug: "po-b" }]]);
    });

    test("T18 follow-up: two inputs inside 300 ms send one preview, with the last input", async () => {
        previewMock.mockResolvedValue({ drafts: [], differences: [], result: null, blockers: [] });
        const first = { drafts: BODY.drafts, main_slug: "po-a" };
        const last = { ...first, main_slug: "po-b" };
        const { rerender } = renderHook(({ body }: { body: typeof first | null }) => useMergePreview(body), { wrapper, initialProps: { body: null as typeof first | null } });
        rerender({ body: first });
        await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
        rerender({ body: last });
        await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
        expect(previewMock.mock.calls).toEqual([[last]]);
    });
});

describe("useActionMergeDrafts (BR18, ui.md U10)", () => {
    test("sends the body with one idempotency_key (a UUID) and the identity guard of the outcome layer", async () => {
        mergeMock.mockResolvedValue(FIRST);
        const hook = setup();
        await sendBody(hook);
        expect(mergeMock.mock.calls).toEqual([[{ ...BODY, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
        expect(hook.result.current.status).toBe("success");
    });

    test("invalidates the PO list, detail, history, and approvals after a commit", async () => {
        mergeMock.mockResolvedValue(FIRST);
        const keys = {
            list: purchasePoKeys.list({ page: 1, take: 10 }),
            feed: purchasePoKeys.feed({}),
            // Reads with no query function: a fetch of them fails, so the mark of the invalidation stays to be seen.
            removedDetail: purchasePoKeys.detail("po-b"),
            history: purchasePoKeys.history("po-a"),
            approvals: purchasePoKeys.approvals({ page: 1, take: 10 }),
        };
        for (const key of Object.values(keys)) client.setQueryData(key, { cached: true });
        const hook = setup();
        await sendBody(hook);
        for (const [name, key] of Object.entries(keys)) expect(client.getQueryState(key)?.isInvalidated, name).toBe(true);
    });

    // FQ08 (1): a server rejection unlocks the form; nothing is uncertain; nothing is invalidated.
    test.each([
        [409, "STALE_PURCHASE_ORDER_VERSION", { slugs: ["po-b"] }],
        [422, "PO_ACTION_BLOCKED", { blockers: [{ cause: "INCOMPATIBLE_SUPPLIER", owners: ["PURCHASE_STAFF"], action: "PICK_SAME_SUPPLIER", item_slugs: [], details: null }] }],
    ] as const)("FQ08-1: a %s %s rejection is a confirmed failure, the form unlocks, and no uncertain state shows", async (status, code, details) => {
        mergeMock.mockRejectedValueOnce(rejection(status, code, details));
        client.setQueryData(purchasePoKeys.detail("po-a"), { cached: true });
        const hook = setup();
        await sendBody(hook);
        expect(hook.result.current.status).toBe("failure");
        expect(hook.result.current.canResend).toBe(false);
        expect(hook.result.current.firstSendFailure?.error).toMatchObject({ status, body: { code } });
        expect(client.getQueryState(purchasePoKeys.detail("po-a"))?.isInvalidated).toBe(false);
        const key = hook.result.current.firstSendFailure?.key ?? "none";
        act(() => { expect(hook.result.current.acknowledge(key)).toBe(true); });
        expect(hook.result.current.attempt).toBeNull();
        expect(hook.result.current.status).toBe("failure");
    });

    test("U10: one key per page open: an unchanged retry after a refusal keeps it, a changed input after a refusal renews it", async () => {
        mergeMock.mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockResolvedValueOnce(FIRST);
        const hook = setup();
        const acknowledge = () => act(() => { hook.result.current.acknowledge(hook.result.current.firstSendFailure?.key ?? "none"); });

        await sendBody(hook);
        acknowledge();
        await sendBody(hook);
        acknowledge();
        await sendBody(hook, OTHER_BODY);

        expect(mergeMock).toHaveBeenCalledTimes(3);
        expect(keyOf(0)).toMatch(UUID);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).not.toBe(keyOf(1));
        expect(mergeMock.mock.calls[2]?.[0]).toMatchObject({ reason: "Hemat ongkos kirim" });
    });

    // FQ08 (2): the commit whose answer is lost; "Kirim Ulang" sends the same key and payload and gets the replay.
    test("FQ08-2: a lost answer is uncertain; Kirim Ulang sends the same key and payload and the replay is the success path", async () => {
        mergeMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(REPLAY);
        client.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { cached: true });
        const hook = setup();
        await sendBody(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.canResend).toBe(true);
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(false);

        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(mergeMock).toHaveBeenCalledTimes(2);
        expect(mergeMock.mock.calls[1]?.[0]).toEqual(mergeMock.mock.calls[0]?.[0]);
        expect(mergeMock.mock.calls[1]?.[1]).toEqual(expect.any(Function));
        expect(sent).toEqual({ sent: true, response: REPLAY });
        expect(hook.result.current.status).toBe("success");
        expect(hook.result.current.attempt).toBeNull();
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(true);
    });

    // FQ08 (3): a rejected resend that proves nothing about the first request keeps the uncertain state and the key.
    test.each([
        [429, "TOO_MANY_REQUESTS"],
        [422, "VALIDATION_ERROR"],
    ] as const)("FQ08-3: a resend rejected with %s %s keeps the uncertain state, the key, and refuses another payload", async (status, code) => {
        mergeMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code)).mockResolvedValueOnce(REPLAY);
        const hook = setup();
        await sendBody(hook);
        await resend(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.firstSendFailure).toBeNull();

        await sendBody(hook, OTHER_BODY);
        expect(mergeMock).toHaveBeenCalledTimes(2);

        await resend(hook);
        expect(mergeMock).toHaveBeenCalledTimes(3);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).toBe(keyOf(0));
        expect(hook.result.current.status).toBe("success");
    });

    // FQ08 (4): the identity changed before the resend: zero requests and the identity message.
    test("FQ08-4: another account before Kirim Ulang sends nothing and shows the identity error", async () => {
        mergeMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        act(() => { store.set(currentUserAtom, user("b")); });
        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(sent).toMatchObject({ sent: false });
        expect(mergeMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
        expect(hook.result.current.error).toMatchObject({ reason: "identity" });
        expect(hook.result.current.canResend).toBe(false);
    });

    test("FQ08-4: a resend that waited offline sends nothing when the account changed meanwhile", async () => {
        mergeMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        onlineManager.setOnline(false);
        let waiting: Promise<unknown> | undefined;
        await act(async () => { waiting = hook.result.current.resend().catch(() => undefined); await Promise.resolve(); });
        act(() => { store.set(currentUserAtom, user("b")); });
        onlineManager.setOnline(true);
        await act(async () => { await waiting; });

        expect(mergeMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.canResend).toBe(false);
    });

    // FQ08 (5): the commit stands when the refresh fails; the page shows the saved-but-stale notice.
    test("FQ08-5: a commit whose refresh fails stays a success, and the saved-but-stale state shows", async () => {
        let fail = false;
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => { if (fail) throw new Error("read failed"); return { slug: "po-a" }; } });
        fail = true;
        mergeMock.mockResolvedValueOnce(FIRST);
        const hook = setup();

        let sent: Awaited<ReturnType<typeof hook.result.current.submit>> | undefined;
        await act(async () => { sent = await hook.result.current.submit(BODY); });

        expect(sent).toEqual({ sent: true, response: FIRST });
        await waitFor(() => expect(hook.result.current.status).toBe("refresh-failed"));
        expect(hook.result.current.error).toBeNull();
        expect(hook.result.current.attempt).toBeNull();
    });

    test("FQ08-5: a commit whose refresh stays paused offline counts as stale, and the commit stands", async () => {
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => ({ slug: "po-a" }) });
        mergeMock.mockImplementationOnce(async () => { onlineManager.setOnline(false); return FIRST; });
        const onRefreshResult = vi.fn();
        const hook = setup({ onRefreshResult });

        await act(async () => { await hook.result.current.submit(BODY); });

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(hook.result.current.status).toBe("refresh-failed");
        expect(hook.result.current.error).toBeNull();
    });
});
