/** @vitest-environment jsdom */
// P2-R1-F1 to F5 (DS-M07, FD05, FS12): the page-level Hapus Draf flow classifies the outcome, keeps the first body until an
// answer proves the result, refreshes before a new confirmation, and binds the attempt to the identity that confirmed it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";

const deleteDraftMock = vi.fn();
const detailMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionPoDeleteDraft } from "@/features/purchase/po/use.po-delete-draft";
import { buildPurchaseOrder } from "./fixtures";

const draft = (version = 3) => ({ ...buildPurchaseOrder({ status: "DRAFT" }), slug: "po-a", version });
const BODY = { expected_version: 3, reason: "Salah supplier" };
const lost = () => new ApiOutcomeUnknownError("network", new Error("offline"));
const apiError = (status: number, body: unknown = { success: false, code: "SOME_CODE" }) => new ApiClientError(status, "x", body);
const bodylessError = (status: number) => new ApiClientError(status, "Bad Gateway");

let client: QueryClient;
let store: ReturnType<typeof createStore>;
function mount() {
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return renderHook(() => useActionPoDeleteDraft("po-a"), { wrapper });
}
const act$ = async <T,>(run: () => Promise<T>): Promise<T> => {
    let value!: T;
    await act(async () => { value = await run(); });
    return value;
};

beforeEach(() => {
    deleteDraftMock.mockReset();
    detailMock.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:delete"], profile: { first_name: "A", last_name: null, photo: null } });
});
afterEach(() => onlineManager.setOnline(true));

describe("the outcome is classified (P2-R1-F1)", () => {
    test("a 502 without a body is uncertain, not a failure, and the body stays for the resend", async () => {
        deleteDraftMock.mockRejectedValueOnce(bodylessError(502));
        const { result } = mount();
        const outcome = await act$(() => result.current.start(BODY));
        expect(outcome.kind).toBe("uncertain");
        expect(result.current.phase).toBe("uncertain");
        expect(result.current.attempt?.body).toEqual(BODY);
    });

    test("a 429 on the resend keeps the phase and the body, and the next resend sends the first body", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(429)).mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const second = await act$(() => result.current.resend());
        expect(second.kind).toBe("uncertain");
        expect(result.current.phase).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        const third = await act$(() => result.current.resend());
        expect(third.kind).toBe("deleted");
        expect(deleteDraftMock.mock.calls.map((call) => call[1])).toEqual([BODY, BODY, BODY]);
    });

    test.each([[401], [403], [503], [500]])("a %i with a code on the resend does not prove the first request: the state stays uncertain", async (status) => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(status, { success: false, code: "SOME_CODE" }));
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const outcome = await act$(() => result.current.resend());
        expect(outcome.kind).toBe("uncertain");
        expect(result.current.phase).toBe("uncertain");
        expect(result.current.attempt?.body).toEqual(BODY);
    });

    test("a 404 on the resend proves the first request: the draft is gone", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(404, { success: false, code: "NOT_FOUND" }));
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const outcome = await act$(() => result.current.resend());
        expect(outcome.kind).toBe("gone");
        expect(result.current.phase).toBe("gone");
    });

    test.each([[400], [422]])("a %i on the resend proves the body was refused: the state is certain again", async (status) => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(status, { success: false, details: [{ path: ["reason"], message: "Alasan penghapusan wajib diisi" }] }));
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const outcome = await act$(() => result.current.resend());
        expect(outcome.kind).toBe("rejected");
        expect(result.current.phase).toBe("idle");
        expect(result.current.attempt).toBeNull();
    });

    test("a first-send refusal with a body is a plain failure, and the flow is ready again", async () => {
        deleteDraftMock.mockRejectedValueOnce(apiError(403));
        const { result } = mount();
        const outcome = await act$(() => result.current.start(BODY));
        expect(outcome.kind).toBe("rejected");
        expect(result.current.phase).toBe("idle");
    });

    test("a first-send 404 stays a plain refusal: only a resend reads 404 as the proof of the first request (T63)", async () => {
        deleteDraftMock.mockRejectedValueOnce(apiError(404, { success: false, code: "NOT_FOUND" }));
        const { result } = mount();
        const outcome = await act$(() => result.current.start(BODY));
        expect(outcome.kind).toBe("rejected");
        expect(result.current.phase).toBe("idle");
    });

    test("a success ends the flow as deleted", async () => {
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        const { result } = mount();
        const outcome = await act$(() => result.current.start(BODY));
        expect(outcome.kind).toBe("deleted");
        expect(result.current.attempt).toBeNull();
    });
});

describe("Periksa Data and a version conflict use the newest detail (P2-R1-F2)", () => {
    test("Periksa Data stores the fresh detail in the cache, so the next confirmation reads its version and status", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost());
        const { result } = mount();
        client.setQueryData(purchasePoKeys.detail("po-a"), draft(3));
        await act$(() => result.current.start(BODY));
        detailMock.mockResolvedValueOnce(draft(5));

        const check = await act$(() => result.current.check());

        expect(check.state).toBe("EXISTS");
        expect(result.current.phase).toBe("idle");
        expect(result.current.attempt).toBeNull();
        expect((client.getQueryData(purchasePoKeys.detail("po-a")) as { version: number }).version).toBe(5);
    });

    test("Periksa Data with a 404 ends in gone", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost());
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        detailMock.mockRejectedValueOnce(apiError(404, { success: false, code: "NOT_FOUND" }));
        const check = await act$(() => result.current.check());
        expect(check.state).toBe("GONE");
        expect(result.current.phase).toBe("gone");
    });

    test("a 409 reloads the detail, and a new start waits until that reload has finished", async () => {
        deleteDraftMock.mockRejectedValueOnce(apiError(409, { success: false, code: "VERSION_CONFLICT" }));
        let finishReload: ((po: ReturnType<typeof draft>) => void) | undefined;
        detailMock.mockImplementationOnce(() => new Promise((resolve) => { finishReload = resolve; }));
        const { result } = mount();

        const outcome = await act$(() => result.current.start(BODY));
        expect(outcome.kind).toBe("conflict");
        await waitFor(() => expect(result.current.reloading).toBe(true));
        const blocked = await act$(() => result.current.start({ expected_version: 3, reason: "Salah" }));
        expect(blocked.kind).toBe("blocked");
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);

        await act(async () => { finishReload?.(draft(5)); });
        await waitFor(() => expect(result.current.reloading).toBe(false));
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 5 });
        const next = await act$(() => result.current.start({ expected_version: 5, reason: "Salah" }));
        expect(next.kind).toBe("deleted");
    });

    test("a 409 on the resend proves the first request did not commit: the flow is ready after the reload", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(409, { success: false, code: "VERSION_CONFLICT" }));
        detailMock.mockResolvedValue(draft(5));
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const outcome = await act$(() => result.current.resend());
        expect(outcome.kind).toBe("conflict");
        await waitFor(() => expect(result.current.reloading).toBe(false));
        expect(result.current.phase).toBe("idle");
        expect(result.current.attempt).toBeNull();
    });
});

describe("the attempt is bound to the identity that confirmed it (P2-R1-F5)", () => {
    test("a send that waited offline while the act-as session began sends nothing", async () => {
        const { result } = mount();
        onlineManager.setOnline(false);
        let pending!: Promise<{ kind: string }>;
        act(() => { pending = result.current.start(BODY); });
        store.set(actAsTokenAtom, "act-as-token");
        onlineManager.setOnline(true);

        const outcome = await act$(() => pending);

        expect(deleteDraftMock).not.toHaveBeenCalled();
        expect(outcome.kind).toBe("identity");
        expect(result.current.phase).toBe("idle");
        expect(result.current.message).toBe("Sesi berubah. Muat ulang halaman.");
    });

    test("a resend after the identity changed sends nothing, and the first result stays unknown", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost());
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        store.set(actAsTokenAtom, "act-as-token");

        const outcome = await act$(() => result.current.resend());

        expect(outcome.kind).toBe("identity");
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);
        expect(result.current.phase).toBe("uncertain");
        expect(result.current.canResend).toBe(false);
        expect(result.current.message).toBe("Sesi berubah. Muat ulang halaman.");
    });

    test("the transport guard of the request carries the confirming identity", async () => {
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        const { result } = mount();
        await act$(() => result.current.start(BODY));
        const guard = deleteDraftMock.mock.calls[0]?.[2] as (() => boolean) | undefined;
        expect(guard?.()).toBe(true);
        store.set(actAsTokenAtom, "act-as-token");
        expect(guard?.()).toBe(false);
    });
});

describe("the deleted draft detail is evicted after the page unmounts (P2-R1-F4)", () => {
    test("a gone draft leaves no cached detail behind", async () => {
        deleteDraftMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(apiError(404, { success: false, code: "NOT_FOUND" }));
        const view = mount();
        client.setQueryData(purchasePoKeys.detail("po-a"), draft(3));
        await act$(() => view.result.current.start(BODY));
        await act$(() => view.result.current.resend());
        expect(client.getQueryData(purchasePoKeys.detail("po-a"))).toBeDefined();

        view.unmount();

        expect(client.getQueryData(purchasePoKeys.detail("po-a"))).toBeUndefined();
    });

    test("a flow that did not end in a deletion keeps the cached detail", async () => {
        const view = mount();
        client.setQueryData(purchasePoKeys.detail("po-a"), draft(3));
        view.unmount();
        expect(client.getQueryData(purchasePoKeys.detail("po-a"))).toBeDefined();
    });
});
