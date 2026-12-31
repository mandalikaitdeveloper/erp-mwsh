/** @vitest-environment jsdom */
// T16 (BR9, BR18, ui.md U6, U10, FQ08): the READ hooks of the panel "Ubah Supplier" and the write hook on the outcome layer.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { RequestSupplierChangeDTO, ResponseSupplierChangeDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";

const optionsMock = vi.fn();
const previewMock = vi.fn();
const changeMock = vi.fn();
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: (...args: unknown[]) => optionsMock(...args),
    previewSupplierChange: (...args: unknown[]) => previewMock(...args),
    changeSupplier: (...args: unknown[]) => changeMock(...args),
}));

import { useActionSupplierChange, useSupplierChangePreview, useSupplierOptions } from "@/features/purchase/po/supplier-change/use.supplier-change";

type Body = Omit<RequestSupplierChangeDTO, "idempotency_key">;
const BODY: Body = { expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "poi-a", quantity: 3000 }], target: { kind: "NEW" }, note: "Harga lebih murah" };
const OTHER_BODY: Body = { ...BODY, note: "Supplier lama menolak" };
const FIRST: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 2 }, target: null, replayed: false };
const REPLAY: ResponseSupplierChangeDTO = { ...FIRST, replayed: true };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
let store: ReturnType<typeof createStore>;
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });
const setup = (options?: Parameters<typeof useActionSupplierChange>[1]) => renderHook(() => useActionSupplierChange("po-a", options), { wrapper });
const keyOf = (call: number): unknown => (changeMock.mock.calls[call]?.[1] as { idempotency_key?: string } | undefined)?.idempotency_key;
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
    for (const mock of [optionsMock, previewMock, changeMock]) mock.mockReset();
    // The page keeps the detail of the draft mounted: it is the read that a save refreshes (a missing target counts as stale).
    await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => ({ slug: "po-a" }) });
});
afterEach(() => { onlineManager.setOnline(true); });

describe("READ hooks (ui.md U6)", () => {
    test("the options and the preview wait for their input: no request without it", async () => {
        const { result } = renderHook(() => ({ preview: useSupplierChangePreview("po-a", null), options: useSupplierOptions("po-a", undefined, false) }), { wrapper });
        await act(async () => { await Promise.resolve(); });
        expect(previewMock).not.toHaveBeenCalled();
        expect(optionsMock).not.toHaveBeenCalled();
        expect(result.current.preview.isLoading).toBe(false);
        expect(result.current.preview.data).toBeUndefined();
    });

    test("the preview reads with the input, and a changed input is a new read", async () => {
        previewMock.mockResolvedValue({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] });
        const { rerender } = renderHook(({ body }) => useSupplierChangePreview("po-a", body), { wrapper, initialProps: { body: { expected_version: 3, supplier_slug: "sinar" } } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(1));
        rerender({ body: { expected_version: 3, supplier_slug: "mekar" } });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        expect(previewMock.mock.calls).toEqual([
            ["po-a", { expected_version: 3, supplier_slug: "sinar" }],
            ["po-a", { expected_version: 3, supplier_slug: "mekar" }],
        ]);
    });

    test("T18 follow-up: two preview inputs inside 300 ms send one preview, with the last input", async () => {
        previewMock.mockResolvedValue({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] });
        type Input = { expected_version: number; supplier_slug: string };
        const { rerender } = renderHook(({ body }: { body: Input | null }) => useSupplierChangePreview("po-a", body), { wrapper, initialProps: { body: null as Input | null } });
        rerender({ body: { expected_version: 3, supplier_slug: "sinar" } });
        await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
        rerender({ body: { expected_version: 3, supplier_slug: "mekar" } });
        await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
        expect(previewMock.mock.calls).toEqual([["po-a", { expected_version: 3, supplier_slug: "mekar" }]]);
    });

    test("the options read with the lines as a comma list", async () => {
        optionsMock.mockResolvedValue({ line_count: 2, suppliers: [] });
        renderHook(() => useSupplierOptions("po-a", ["line-a", "line-b"]), { wrapper });
        await waitFor(() => expect(optionsMock).toHaveBeenCalledTimes(1));
        expect(optionsMock.mock.calls).toEqual([["po-a", { line_slugs: "line-a,line-b" }]]);
    });
});

describe("useActionSupplierChange (BR18, ui.md U10)", () => {
    test("sends the body with one idempotency_key (a UUID) and the identity guard of the outcome layer", async () => {
        changeMock.mockResolvedValue(FIRST);
        const hook = setup();
        await sendBody(hook);
        expect(changeMock.mock.calls).toEqual([["po-a", { ...BODY, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)]]);
        expect(hook.result.current.status).toBe("success");
    });

    test("invalidates the PO list, detail, history, and approvals after a commit", async () => {
        changeMock.mockResolvedValue(FIRST);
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
        [409, "STALE_PURCHASE_ORDER_VERSION", undefined],
        [422, "PO_ACTION_BLOCKED", { blockers: [{ cause: "SUPPLIER_NOT_LINKED", owners: ["PURCHASE_STAFF"], action: "ADD_SUPPLIER_LINK", item_slugs: ["line-a"], details: null }] }],
    ] as const)("FQ08-1: a %s %s rejection is a confirmed failure, the form unlocks, and no uncertain state shows", async (status, code, details) => {
        changeMock.mockRejectedValueOnce(rejection(status, code, details));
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
        changeMock.mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockRejectedValueOnce(rejection(422, "PO_ACTION_BLOCKED")).mockResolvedValueOnce(FIRST);
        const hook = setup();
        const acknowledge = () => act(() => { hook.result.current.acknowledge(hook.result.current.firstSendFailure?.key ?? "none"); });

        await sendBody(hook);
        acknowledge();
        await sendBody(hook);
        acknowledge();
        await sendBody(hook, OTHER_BODY);

        expect(changeMock).toHaveBeenCalledTimes(3);
        expect(keyOf(0)).toMatch(UUID);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).not.toBe(keyOf(1));
        expect(changeMock.mock.calls[2]?.[1]).toMatchObject({ note: "Supplier lama menolak" });
    });

    // FQ08 (2): the commit whose answer is lost; "Kirim Ulang" sends the same key and payload and gets the replay.
    test("FQ08-2: a lost answer is uncertain; Kirim Ulang sends the same key and payload and the replay is the success path", async () => {
        changeMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(REPLAY);
        client.setQueryData(purchasePoKeys.list({ page: 1, take: 10 }), { cached: true });
        const hook = setup();
        await sendBody(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.canResend).toBe(true);
        expect(client.getQueryState(purchasePoKeys.list({ page: 1, take: 10 }))?.isInvalidated).toBe(false);

        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(changeMock).toHaveBeenCalledTimes(2);
        expect(changeMock.mock.calls[1]?.[0]).toBe(changeMock.mock.calls[0]?.[0]);
        expect(changeMock.mock.calls[1]?.[1]).toEqual(changeMock.mock.calls[0]?.[1]);
        expect(changeMock.mock.calls[1]?.[2]).toEqual(expect.any(Function));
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
        changeMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code)).mockResolvedValueOnce(REPLAY);
        const hook = setup();
        await sendBody(hook);
        await resend(hook);
        expect(hook.result.current.status).toBe("uncertain");
        expect(hook.result.current.firstSendFailure).toBeNull();

        await sendBody(hook, OTHER_BODY);
        expect(changeMock).toHaveBeenCalledTimes(2);

        await resend(hook);
        expect(changeMock).toHaveBeenCalledTimes(3);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(keyOf(2)).toBe(keyOf(0));
        expect(hook.result.current.status).toBe("success");
    });

    // FQ08 (4): the identity changed before the resend: zero requests and the identity message.
    test("FQ08-4: another account before Kirim Ulang sends nothing and shows the identity error", async () => {
        changeMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        act(() => { store.set(currentUserAtom, user("b")); });
        let sent: Awaited<ReturnType<typeof hook.result.current.resend>> | undefined;
        await act(async () => { sent = await hook.result.current.resend(); });

        expect(sent).toMatchObject({ sent: false });
        expect(changeMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.error).toBeInstanceOf(ApiOutcomeUnknownError);
        expect(hook.result.current.error).toMatchObject({ reason: "identity" });
        expect(hook.result.current.canResend).toBe(false);
    });

    test("FQ08-4: a resend that waited offline sends nothing when the account changed meanwhile", async () => {
        changeMock.mockRejectedValueOnce(lost());
        const hook = setup();
        await sendBody(hook);

        onlineManager.setOnline(false);
        let waiting: Promise<unknown> | undefined;
        await act(async () => { waiting = hook.result.current.resend().catch(() => undefined); await Promise.resolve(); });
        act(() => { store.set(currentUserAtom, user("b")); });
        onlineManager.setOnline(true);
        await act(async () => { await waiting; });

        expect(changeMock).toHaveBeenCalledTimes(1);
        expect(hook.result.current.canResend).toBe(false);
    });

    // FQ08 (5): the commit stands when the refresh fails; the page shows the saved-but-stale notice.
    test("FQ08-5: a commit whose refresh fails stays a success, and the saved-but-stale state shows", async () => {
        let fail = false;
        await client.query({ queryKey: purchasePoKeys.detail("po-a"), queryFn: async () => { if (fail) throw new Error("read failed"); return { slug: "po-a" }; } });
        fail = true;
        changeMock.mockResolvedValueOnce(FIRST);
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
        changeMock.mockImplementationOnce(async () => { onlineManager.setOnline(false); return FIRST; });
        const onRefreshResult = vi.fn();
        const hook = setup({ onRefreshResult });

        await act(async () => { await hook.result.current.submit(BODY); });

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(hook.result.current.status).toBe("refresh-failed");
        expect(hook.result.current.error).toBeNull();
    });
});
