/** @vitest-environment jsdom */
// T61 (BR9, BR10, ui.md U10, U16, FQ08): the READ hook of the impact preview and the write hook on the outcome layer.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type {
    RequestPurchaseOrderWorkOrderReturnDTO,
    RequestPurchaseOrderWorkOrderReturnPreviewDTO,
    ResponsePurchaseOrderWorkOrderReturnDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";

const previewMock = vi.fn();
const returnMock = vi.fn();
vi.mock("@/features/purchase/po/work-order-return/work-order-return.service", () => ({
    previewWorkOrderReturn: (...args: unknown[]) => previewMock(...args),
    returnWorkOrders: (...args: unknown[]) => returnMock(...args),
}));

import { useActionWorkOrderReturn, useWorkOrderReturnPreview } from "@/features/purchase/po/work-order-return/use.work-order-return";

type Body = Omit<RequestPurchaseOrderWorkOrderReturnDTO, "idempotency_key">;
const INPUT: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { expected_version: 3, work_order_ids: [101] };
const BODY: Body = { ...INPUT, reason: "Qty berubah" };
const OTHER_BODY: Body = { ...BODY, reason: "Supplier minta ganti" };
const FIRST: ResponsePurchaseOrderWorkOrderReturnDTO = { po: { slug: "po-a", version: 4, deleted: false }, returned_work_order_ids: [101], replayed: false };
const REPLAY: ResponsePurchaseOrderWorkOrderReturnDTO = { ...FIRST, replayed: true };
const DELETED: ResponsePurchaseOrderWorkOrderReturnDTO = { po: { slug: "po-a", version: null, deleted: true }, returned_work_order_ids: [101], replayed: false };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });
const setup = (options?: Parameters<typeof useActionWorkOrderReturn>[1]) => renderHook(() => useActionWorkOrderReturn("po-a", options), { wrapper });
const keyOf = (call: number): unknown => (returnMock.mock.calls[call]?.[1] as { idempotency_key?: string } | undefined)?.idempotency_key;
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
    for (const mock of [previewMock, returnMock]) mock.mockReset();
    // The detail of the draft is mounted by the page: it is the read that a save refreshes (a missing target counts as stale).
    await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => ({ slug: "po-a" }) });
});
afterEach(() => { onlineManager.setOnline(true); });

describe("useWorkOrderReturnPreview (BR10, ui.md U10)", () => {
    test("waits for its input: no request without it", async () => {
        const { result } = renderHook(() => useWorkOrderReturnPreview("po-a", null), { wrapper });
        await act(async () => { await Promise.resolve(); });
        expect(previewMock).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.data).toBeUndefined();
    });

    test("reads with the input, and another checkbox is a new read", async () => {
        previewMock.mockResolvedValue({ work_orders: [], lines: [], draft_deleted: false });
        const next: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { ...INPUT, work_order_ids: [101, 102] };
        const { rerender } = renderHook(({ body }) => useWorkOrderReturnPreview("po-a", body), { wrapper, initialProps: { body: INPUT } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(1));
        rerender({ body: next });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        expect(previewMock.mock.calls).toEqual([["po-a", INPUT], ["po-a", next]]);
    });

    test("U10: two checkbox changes inside 300 ms send one preview, with the last input", async () => {
        previewMock.mockResolvedValue({ work_orders: [], lines: [], draft_deleted: false });
        const next: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { ...INPUT, work_order_ids: [101, 102] };
        const { rerender } = renderHook(({ body }: { body: RequestPurchaseOrderWorkOrderReturnPreviewDTO | null }) => useWorkOrderReturnPreview("po-a", body), {
            wrapper,
            initialProps: { body: null as RequestPurchaseOrderWorkOrderReturnPreviewDTO | null },
        });
        rerender({ body: INPUT });
        await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
        rerender({ body: next });
        await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
        expect(previewMock.mock.calls).toEqual([["po-a", next]]);
    });

    test("the last answer wins: a late answer of an older input never shows", async () => {
        let resolveOld: (value: unknown) => void = () => undefined;
        const answerOf = (name: string) => ({ work_orders: [{ work_order_id: 1, item_name: name, unit: "pcs", allocated_qty: "1", outcome: "RETURNED" }], lines: [], draft_deleted: false });
        previewMock.mockImplementationOnce(() => new Promise((done) => { resolveOld = done; })).mockResolvedValueOnce(answerOf("Baru"));
        const next: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { ...INPUT, work_order_ids: [101, 102] };
        const { result, rerender } = renderHook(({ body }) => useWorkOrderReturnPreview("po-a", body), { wrapper, initialProps: { body: INPUT } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(1));
        rerender({ body: next });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        await act(async () => { resolveOld(answerOf("Lama")); await Promise.resolve(); });
        await waitFor(() => expect(result.current.data?.work_orders[0]?.item_name).toBe("Baru"));
    });
});

describe("useActionWorkOrderReturn (BR9, ui.md U16)", () => {
    test("sends the body with one idempotency_key (a UUID) and the identity guard of the outcome layer", async () => {
        returnMock.mockResolvedValue(FIRST);
        const hook = setup();
        await sendBody(hook);
        expect(returnMock.mock.calls).toEqual([["po-a", { ...BODY, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
        expect(hook.result.current.status).toBe("success");
    });

    test("BR16: invalidates the PO list, detail, history, and approvals after a commit", async () => {
        returnMock.mockResolvedValue(FIRST);
        const keys = {
            list: purchasePoKeys.list({ page: 1, take: 10 }),
            feed: purchasePoKeys.feed({}),
            detail: purchasePoKeys.detail("po-z"),
            history: purchasePoKeys.history("po-a"),
            approvals: purchasePoKeys.approvals({ page: 1, take: 10 }),
        };
        for (const key of Object.values(keys)) client.setQueryData(key, { cached: true });
        const hook = setup();
        await sendBody(hook);
        for (const [name, key] of Object.entries(keys)) expect(client.getQueryState(key)?.isInvalidated, name).toBe(true);
    });

    test("AC14: a deleted draft is not read again: its detail is marked gone and left alone", async () => {
        returnMock.mockResolvedValue(DELETED);
        const detailFetch = vi.fn(async () => ({ slug: "po-a" }));
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: detailFetch, staleTime: 0 });
        detailFetch.mockClear();
        const hook = setup();
        let sent: Awaited<ReturnType<typeof hook.result.current.submit>> | undefined;
        await act(async () => { sent = await hook.result.current.submit(BODY); });
        expect(sent).toEqual({ sent: true, response: DELETED });
        expect(client.getQueryData(purchasePoKeys.gone("po-a"))).toBe(true);
        expect(detailFetch).not.toHaveBeenCalled();
        expect(hook.result.current.status).toBe("success");
    });

    // FQ08 (1): a server rejection unlocks the form; nothing is uncertain; nothing is invalidated.
    test.each([
        [409, "STALE_PURCHASE_ORDER_VERSION"],
        [409, "WORK_ORDER_RETURN_INVALID_STATUS"],
        [400, "VALIDATION_ERROR"],
    ] as const)("FQ08-1: a %s %s rejection is a confirmed failure, the form unlocks, and no uncertain state shows", async (status, code) => {
        returnMock.mockRejectedValueOnce(rejection(status, code));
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
    });

    test("U16: one key per dialog open: an unchanged retry after a refusal keeps it, a changed input after a refusal renews it", async () => {
        returnMock.mockRejectedValueOnce(rejection(400, "VALIDATION_ERROR")).mockRejectedValueOnce(rejection(400, "VALIDATION_ERROR")).mockResolvedValueOnce(FIRST);
        const hook = setup();
        const acknowledge = () => act(() => { hook.result.current.acknowledge(hook.result.current.firstSendFailure?.key ?? "none"); });

        await sendBody(hook);
        acknowledge();
        await sendBody(hook);
        acknowledge();
        await sendBody(hook, OTHER_BODY);

        expect(returnMock).toHaveBeenCalledTimes(3);
        expect(keyOf(0)).toMatch(UUID);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).not.toBe(keyOf(1));
        expect(returnMock.mock.calls[2]?.[1]).toMatchObject({ reason: "Supplier minta ganti" });
    });

    // FQ08 (2): the commit whose answer is lost; "Kirim Ulang" sends the same key and payload and gets the replay.
    test("FQ08-2: a lost answer is uncertain; Kirim Ulang sends the same key and payload and the replay is the success path", async () => {
        returnMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(REPLAY);
        client.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { cached: true });
        const hook = setup();
        await sendBody(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.canResend).toBe(true);
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(false);

        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(returnMock).toHaveBeenCalledTimes(2);
        expect(returnMock.mock.calls[1]?.[0]).toBe(returnMock.mock.calls[0]?.[0]);
        expect(returnMock.mock.calls[1]?.[1]).toEqual(returnMock.mock.calls[0]?.[1]);
        expect(sent).toEqual({ sent: true, response: REPLAY });
        expect(hook.result.current.status).toBe("success");
        expect(hook.result.current.attempt).toBeNull();
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(true);
    });

    // FQ08 (3): a rejected resend that proves nothing about the first request keeps the uncertain state and the key.
    test.each([
        [429, "TOO_MANY_REQUESTS"],
        [400, "VALIDATION_ERROR"],
    ] as const)("FQ08-3: a resend rejected with %s %s keeps the uncertain state, the key, and refuses another payload", async (status, code) => {
        returnMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code)).mockResolvedValueOnce(REPLAY);
        const hook = setup();
        await sendBody(hook);
        await resend(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.firstSendFailure).toBeNull();

        await sendBody(hook, OTHER_BODY);
        expect(returnMock).toHaveBeenCalledTimes(2);

        await resend(hook);
        expect(returnMock).toHaveBeenCalledTimes(3);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).toBe(keyOf(0));
        expect(hook.result.current.status).toBe("success");
    });

    test("FQ08-3: a resend answered 409 WORK_ORDER_RETURN_INVALID_STATUS is a confirmed refusal (the lookup ran first)", async () => {
        returnMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(409, "WORK_ORDER_RETURN_INVALID_STATUS"));
        const hook = setup();
        await sendBody(hook);
        await resend(hook);
        expect(hook.result.current.postReplayRejection?.error).toMatchObject({ status: 409, body: { code: "WORK_ORDER_RETURN_INVALID_STATUS" } });
        expect(hook.result.current.canResend).toBe(false);
    });

    // FQ08 (4): the identity changed before the resend: zero requests and the identity message.
    test("FQ08-4: another account before Kirim Ulang sends nothing and shows the identity error", async () => {
        returnMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        act(() => { store.set(currentUserAtom, user("b")); });
        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(sent).toMatchObject({ sent: false });
        expect(returnMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
        expect(hook.result.current.error).toMatchObject({ reason: "identity" });
        expect(hook.result.current.canResend).toBe(false);
    });

    test("FQ08-4: a resend that waited offline sends nothing when the account changed meanwhile", async () => {
        returnMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        onlineManager.setOnline(false);
        let waiting: Promise<unknown> | undefined;
        await act(async () => { waiting = hook.result.current.resend().catch(() => undefined); await Promise.resolve(); });
        act(() => { store.set(currentUserAtom, user("b")); });
        onlineManager.setOnline(true);
        await act(async () => { await waiting; });

        expect(returnMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.canResend).toBe(false);
    });

    // FQ08 (5): the commit stands when the refresh fails; the page shows the saved-but-stale notice.
    test("FQ08-5: a commit whose refresh fails stays a success, and the saved-but-stale state shows", async () => {
        let fail = false;
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => { if (fail) throw new Error("read failed"); return { slug: "po-a" }; } });
        fail = true;
        returnMock.mockResolvedValueOnce(FIRST);
        const hook = setup();

        let sent: Awaited<ReturnType<typeof hook.result.current.submit>> | undefined;
        await act(async () => { sent = await hook.result.current.submit(BODY); });

        expect(sent).toEqual({ sent: true, response: FIRST });
        await waitFor(() => expect(hook.result.current.status).toBe("refresh-failed"));
        expect(hook.result.current.error).toBeNull();
        expect(hook.result.current.attempt).toBeNull();
    });
});
