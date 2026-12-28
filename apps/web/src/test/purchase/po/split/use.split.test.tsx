/** @vitest-environment jsdom */
// T16 (BR9, BR18, ui.md U6, U10, FQ08): the READ hook of the Pisah Draft page and the write hook on the outcome layer.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { RequestSplitDTO, RequestSplitPreviewDTO, ResponseSplitDTO } from "@erp/shared/purchase/po/split/split.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";

const previewMock = vi.fn();
const splitMock = vi.fn();
vi.mock("@/features/purchase/po/split/split.service", () => ({
    previewSplit: (...args: unknown[]) => previewMock(...args),
    splitDraft: (...args: unknown[]) => splitMock(...args),
}));

import { useActionSplitDraft, useSplitPreview } from "@/features/purchase/po/split/use.split";

type Body = Omit<RequestSplitDTO, "idempotency_key">;
const PARTS: RequestSplitPreviewDTO = { expected_version: 3, kind: "LINES", parts: [{ lines: [{ line_slug: "line-a", quantity: 4000 }] }], keep: [{ line_slug: "line-a", quantity: 6000 }] };
const BODY: Body = { ...PARTS, reason: "Dua pengiriman" };
const OTHER_BODY: Body = { ...BODY, reason: "Supplier minta dua kali kirim" };
const FIRST: ResponseSplitDTO = { origin: { slug: "po-a", version: 4, line_count: 1 }, created: [{ slug: "po-b", version: 1, line_count: 1 }], replayed: false };
const REPLAY: ResponseSplitDTO = { ...FIRST, replayed: true };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });
const setup = (options?: Parameters<typeof useActionSplitDraft>[1]) => renderHook(() => useActionSplitDraft("po-a", options), { wrapper });
const keyOf = (call: number): unknown => (splitMock.mock.calls[call]?.[1] as { idempotency_key?: string } | undefined)?.idempotency_key;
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
    for (const mock of [previewMock, splitMock]) mock.mockReset();
    // The page keeps the detail of the draft mounted: it is the read that a save refreshes (a missing target counts as stale).
    await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => ({ slug: "po-a" }) });
});
afterEach(() => { onlineManager.setOnline(true); });

describe("useSplitPreview (ui.md U6)", () => {
    test("waits for its input: no request without it", async () => {
        const { result } = renderHook(() => useSplitPreview("po-a", null), { wrapper });
        await act(async () => { await Promise.resolve(); });
        expect(previewMock).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.data).toBeUndefined();
    });

    test("reads with the input, and a changed quantity is a new read", async () => {
        previewMock.mockResolvedValue({ drafts: [], blockers: [] });
        const preview: RequestSplitPreviewDTO = { ...PARTS };
        const next: RequestSplitPreviewDTO = { ...PARTS, parts: [{ lines: [{ line_slug: "line-a", quantity: 3000 }] }], keep: [{ line_slug: "line-a", quantity: 7000 }] };
        const { rerender } = renderHook(({ body }) => useSplitPreview("po-a", body), { wrapper, initialProps: { body: preview } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(1));
        rerender({ body: next });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        expect(previewMock.mock.calls).toEqual([["po-a", preview], ["po-a", next]]);
    });

    test("T18 follow-up: two inputs inside 300 ms send one preview, with the last input", async () => {
        previewMock.mockResolvedValue({ drafts: [], blockers: [] });
        const next: RequestSplitPreviewDTO = { ...PARTS, parts: [{ lines: [{ line_slug: "line-a", quantity: 3000 }] }], keep: [{ line_slug: "line-a", quantity: 7000 }] };
        const { rerender } = renderHook(({ body }: { body: RequestSplitPreviewDTO | null }) => useSplitPreview("po-a", body), { wrapper, initialProps: { body: null as RequestSplitPreviewDTO | null } });
        rerender({ body: PARTS });
        await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
        rerender({ body: next });
        await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
        expect(previewMock.mock.calls).toEqual([["po-a", next]]);
    });
});

describe("useActionSplitDraft (BR18, ui.md U10)", () => {
    test("sends the body with one idempotency_key (a UUID) and the identity guard of the outcome layer", async () => {
        splitMock.mockResolvedValue(FIRST);
        const hook = setup();
        await sendBody(hook);
        expect(splitMock.mock.calls).toEqual([["po-a", { ...BODY, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
        expect(hook.result.current.status).toBe("success");
    });

    test("invalidates the PO list, detail, history, and approvals after a commit", async () => {
        splitMock.mockResolvedValue(FIRST);
        const keys = {
            list: purchasePoKeys.list({ page: 1, take: 10 }),
            feed: purchasePoKeys.feed({}),
            // Reads with no query function: a fetch of them fails, so the mark of the invalidation stays to be seen.
            detail: purchasePoKeys.detail("po-z"),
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
        [409, "STALE_PURCHASE_ORDER_VERSION", { slugs: ["po-a"] }],
        [422, "PO_ACTION_BLOCKED", { blockers: [{ cause: "UNALLOCATED_QUANTITY", owners: ["PURCHASE_STAFF"], action: "ALLOCATE_ALL_QUANTITY", item_slugs: ["line-a"], details: null }] }],
    ] as const)("FQ08-1: a %s %s rejection is a confirmed failure, the form unlocks, and no uncertain state shows", async (status, code, details) => {
        splitMock.mockRejectedValueOnce(rejection(status, code, details));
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
        splitMock.mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockResolvedValueOnce(FIRST);
        const hook = setup();
        const acknowledge = () => act(() => { hook.result.current.acknowledge(hook.result.current.firstSendFailure?.key ?? "none"); });

        await sendBody(hook);
        acknowledge();
        await sendBody(hook);
        acknowledge();
        await sendBody(hook, OTHER_BODY);

        expect(splitMock).toHaveBeenCalledTimes(3);
        expect(keyOf(0)).toMatch(UUID);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).not.toBe(keyOf(1));
        expect(splitMock.mock.calls[2]?.[1]).toMatchObject({ reason: "Supplier minta dua kali kirim" });
    });

    // FQ08 (2): the commit whose answer is lost; "Kirim Ulang" sends the same key and payload and gets the replay.
    test("FQ08-2: a lost answer is uncertain; Kirim Ulang sends the same key and payload and the replay is the success path", async () => {
        splitMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(REPLAY);
        client.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { cached: true });
        const hook = setup();
        await sendBody(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.canResend).toBe(true);
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(false);

        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(splitMock).toHaveBeenCalledTimes(2);
        expect(splitMock.mock.calls[1]?.[0]).toBe(splitMock.mock.calls[0]?.[0]);
        expect(splitMock.mock.calls[1]?.[1]).toEqual(splitMock.mock.calls[0]?.[1]);
        expect(splitMock.mock.calls[1]?.[2]).toEqual(expect.any(Function));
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
        splitMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code)).mockResolvedValueOnce(REPLAY);
        const hook = setup();
        await sendBody(hook);
        await resend(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.firstSendFailure).toBeNull();

        await sendBody(hook, OTHER_BODY);
        expect(splitMock).toHaveBeenCalledTimes(2);

        await resend(hook);
        expect(splitMock).toHaveBeenCalledTimes(3);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).toBe(keyOf(0));
        expect(hook.result.current.status).toBe("success");
    });

    // FQ08 (4): the identity changed before the resend: zero requests and the identity message.
    test("FQ08-4: another account before Kirim Ulang sends nothing and shows the identity error", async () => {
        splitMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        act(() => { store.set(currentUserAtom, user("b")); });
        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(sent).toMatchObject({ sent: false });
        expect(splitMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
        expect(hook.result.current.error).toMatchObject({ reason: "identity" });
        expect(hook.result.current.canResend).toBe(false);
    });

    test("FQ08-4: a resend that waited offline sends nothing when the account changed meanwhile", async () => {
        splitMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        onlineManager.setOnline(false);
        let waiting: Promise<unknown> | undefined;
        await act(async () => { waiting = hook.result.current.resend().catch(() => undefined); await Promise.resolve(); });
        act(() => { store.set(currentUserAtom, user("b")); });
        onlineManager.setOnline(true);
        await act(async () => { await waiting; });

        expect(splitMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.canResend).toBe(false);
    });

    // FQ08 (5): the commit stands when the refresh fails; the page shows the saved-but-stale notice.
    test("FQ08-5: a commit whose refresh fails stays a success, and the saved-but-stale state shows", async () => {
        let fail = false;
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => { if (fail) throw new Error("read failed"); return { slug: "po-a" }; } });
        fail = true;
        splitMock.mockResolvedValueOnce(FIRST);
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
        splitMock.mockImplementationOnce(async () => { onlineManager.setOnline(false); return FIRST; });
        const onRefreshResult = vi.fn();
        const hook = setup({ onRefreshResult });

        await act(async () => { await hook.result.current.submit(BODY); });

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(hook.result.current.status).toBe("refresh-failed");
        expect(hook.result.current.error).toBeNull();
    });
});
