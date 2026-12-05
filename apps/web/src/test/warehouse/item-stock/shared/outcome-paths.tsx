import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";

/** The part of a `useCommandOutcome` result that the outcome paths read. */
interface OutcomeLike<Payload> {
    status: string;
    canResend: boolean;
    attempt: unknown;
    postReplayRejection: unknown;
    firstSendFailure: { key: string } | null;
    submit: (payload: Payload) => Promise<unknown>;
    resend: () => Promise<unknown>;
    acknowledge: (key: string) => boolean;
}

interface ServiceCall {
    /** Queue a lost answer (the request left, the answer never came). */
    lose: () => void;
    succeed: () => void;
    fail: (error: unknown) => void;
    calls: () => ReadonlyArray<readonly unknown[]>;
}

export interface OutcomeCase<Payload> {
    label: string;
    useHook: (slug: string) => OutcomeLike<Payload>;
    /** One call gives one payload; a second call may give a changed one (a new File). */
    payload: () => Payload;
    service: ServiceCall;
    /** The idempotency key of a recorded service call. */
    keyOf: (call: readonly unknown[]) => string;
    /** The post-replay codes of the command (api.md S7e Error cases). */
    codes: readonly string[];
    /** A stock write: a frozen Gudang ends in a first send failure with no resend (BR57). */
    frozen: boolean;
    /** The command belongs to one document: an uncertain attempt of another document is not shown or resent. */
    scoped: boolean;
    /** The same payload object keeps its key; only the upload keys by file identity. */
    changedPayload?: () => Payload;
}

/** The idempotency key of a recorded request body. */
export function requestKey(body: unknown): string {
    if (typeof body === "object" && body !== null && "idempotency_key" in body && typeof body.idempotency_key === "string") return body.idempotency_key;
    throw new Error("The recorded call has no idempotency key.");
}

/** The post-replay codes that every stock write lists (api.md S7e Error cases), written out here on purpose. */
export const STOCK_WRITE_CODES = ["STOCK_DATE_INVALID", "STOCK_LOCATION_NOT_FOUND", "STOCK_LOCATION_INVALID", "STOCK_ITEM_NOT_FOUND", "STOCK_PERIOD_INVALID", "STOCK_QTY_INVALID", "STOCK_QTY_OUT_OF_RANGE", "STOCK_INSUFFICIENT", "STOCK_POSTING_CONFLICT"] as const;
export const STOCK_REVERSE_CODES = [...STOCK_WRITE_CODES, "STALE_VERSION", "STOCK_DOCUMENT_REVERSED", "STOCK_DOCUMENT_STATE_INVALID"] as const;
export const STOCK_UPLOAD_CODES = ["DOCUMENT_LIMIT_REACHED", "DOCUMENT_FILE_TOO_LARGE", "DOCUMENT_FILE_INVALID"] as const;

export const unknownOutcome = () => new ApiOutcomeUnknownError("network", new Error("lost"));

export function setupOutcomeHook() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { client, store, wrapper };
}
const user = (id: string) => ({ id, email: `${id}@b.com`, status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });

/** The FQ08 outcome paths of one write hook of an item stock document. */
export function describeOutcomePaths<Payload>(c: OutcomeCase<Payload>) {
    describe(`${c.label} outcome paths (FQ08)`, () => {
        afterEach(() => { cleanup(); vi.resetAllMocks(); });

        it("resends a lost answer with the same key and payload", async () => {
            const { wrapper } = setupOutcomeHook();
            c.service.lose();
            c.service.succeed();
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            const payload = c.payload();
            await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            expect(result.current.status).toBe("uncertain");
            await act(async () => { await result.current.resend(); });
            const calls = c.service.calls();
            expect(calls).toHaveLength(2);
            expect(c.keyOf(calls[0])).toBe(c.keyOf(calls[1]));
            // The last argument is the identity guard of each send: a new closure, not part of the request.
            expect(calls[0].slice(0, -1)).toEqual(calls[1].slice(0, -1));
        });

        it.each(c.codes)("shows a post-replay rejection %s and offers no more resend", async (code) => {
            const { wrapper } = setupOutcomeHook();
            c.service.lose();
            c.service.fail(new ApiClientError(400, "Ditolak", { code }));
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
            expect(result.current.postReplayRejection).toBeTruthy();
            expect(result.current.canResend).toBe(false);
        });

        it("keeps the attempt uncertain and resendable after a rejected resend with an unlisted code", async () => {
            const { wrapper } = setupOutcomeHook();
            c.service.lose();
            c.service.fail(new ApiClientError(502, "Gateway", { code: "BAD_GATEWAY" }));
            c.service.succeed();
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
            expect(result.current.status).toBe("uncertain");
            expect(result.current.postReplayRejection).toBeNull();
            expect(result.current.canResend).toBe(true);
            await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: true }); });
            const calls = c.service.calls();
            expect(calls).toHaveLength(3);
            expect(new Set(calls.map(c.keyOf)).size).toBe(1);
        });

        it("reuses the key after a confirmed failure with an unchanged payload", async () => {
            const { wrapper } = setupOutcomeHook();
            c.service.fail(new ApiClientError(400, "Invalid", { code: "INVALID" }));
            c.service.succeed();
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            const payload = c.payload();
            await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
            act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
            await act(async () => { await result.current.submit(payload); });
            const calls = c.service.calls();
            expect(c.keyOf(calls[0])).toBe(c.keyOf(calls[1]));
        });

        if (c.changedPayload) {
            const changed = c.changedPayload;
            it("uses a new key after the payload changes following a confirmed failure", async () => {
                const { wrapper } = setupOutcomeHook();
                c.service.fail(new ApiClientError(400, "Invalid", { code: "INVALID" }));
                c.service.succeed();
                const { result } = renderHook(() => c.useHook("doc"), { wrapper });
                await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBeInstanceOf(ApiClientError); });
                act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
                await act(async () => { await result.current.submit(changed()); });
                const calls = c.service.calls();
                expect(c.keyOf(calls[0])).not.toBe(c.keyOf(calls[1]));
            });
        }

        if (c.frozen) {
            it("ends a 409 STOCK_WAREHOUSE_FROZEN in a first send failure and offers no resend (BR57)", async () => {
                const { wrapper } = setupOutcomeHook();
                const message = "Gudang sedang stock opname SO-001.";
                const frozen = new ApiClientError(409, message, { code: "STOCK_WAREHOUSE_FROZEN", message });
                c.service.fail(frozen);
                const { result } = renderHook(() => c.useHook("doc"), { wrapper });
                await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBe(frozen); });
                expect(result.current.status).toBe("failure");
                expect(result.current.firstSendFailure).toMatchObject({ error: frozen });
                expect(result.current.canResend).toBe(false);
                await act(async () => { expect(await result.current.resend()).toEqual({ sent: false, reason: "blocked" }); });
                expect(c.service.calls()).toHaveLength(1);
            });
        }

        it("sends nothing on a resend after the session identity changed", async () => {
            const { wrapper, store } = setupOutcomeHook();
            store.set(currentUserAtom, user("u1"));
            c.service.lose();
            c.service.succeed();
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            act(() => store.set(currentUserAtom, user("u2")));
            await act(async () => { expect(await result.current.resend()).toMatchObject({ sent: false }); });
            expect(result.current.canResend).toBe(false);
            expect(c.service.calls()).toHaveLength(1);
        });

        it("keeps a confirmed save when the refresh after the commit fails", async () => {
            const { wrapper, client } = setupOutcomeHook();
            vi.spyOn(client, "invalidateQueries").mockImplementation(() => { throw new Error("refresh failed"); });
            c.service.succeed();
            const { result } = renderHook(() => c.useHook("doc"), { wrapper });
            await act(async () => { expect(await result.current.submit(c.payload())).toMatchObject({ sent: true }); });
            expect(result.current.status).toBe("refresh-failed");
        });

        if (c.scoped) {
            it("does not show or resend an uncertain attempt for another document", async () => {
                const { wrapper } = setupOutcomeHook();
                c.service.lose();
                const { result, rerender } = renderHook(({ slug }) => c.useHook(slug), { wrapper, initialProps: { slug: "doc-a" } });
                await act(async () => { await expect(result.current.submit(c.payload())).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
                rerender({ slug: "doc-b" });
                expect(result.current.attempt).toBeNull();
                await act(async () => { expect(await result.current.resend()).toEqual({ sent: false, reason: "blocked" }); });
                expect(c.service.calls()).toHaveLength(1);
            });
        }
    });
}
