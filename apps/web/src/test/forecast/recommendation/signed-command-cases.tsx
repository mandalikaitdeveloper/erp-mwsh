import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useLayoutEffect, type ReactNode } from "react";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { CommandOutcomeResult, CommandOutcomeStatus } from "@/hooks/use-command-outcome";
import {
    useRecommendationCommandSlot,
    type RecommendationCommandOptions,
    type RecommendationCommandSlot,
    type RecommendationCommandUnit,
    type RecommendationRefreshKeys,
} from "@/features/forecast/recommendation/use.recommendation";
import type { RecommendationUnitRefDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { LIFECYCLE_ID, UNIT, UNIT_B, unitResponse } from "./fixtures";
import { RECOMMENDATION_READS_INVALIDATIONS } from "./recommendation-reads";

/** S1-R1-F5: the Recommendation reads, then the factory prefixes of the three lists (ui.md:35), never a module root. */
export const LIST_PREFIX_INVALIDATIONS = [
    ...RECOMMENDATION_READS_INVALIDATIONS,
    [{ queryKey: ["forecast-rm", "list"], type: "all" }],
    [{ queryKey: ["forecast-rm", "workorders"], type: "all" }],
    // S1-R2-F1: the WO history of Forecast RM shows the PRIORITY_UPDATED event (api.md:219, ui.md:143).
    [{ queryKey: ["forecast-rm", "history"], type: "all" }],
    [{ queryKey: ["prodev", "recommendation"], type: "all" }],
    [{ queryKey: ["forecast.discontinue", "materials"], type: "all" }],
];

/** The PO list and detail prefixes that a signed action adds (ui.md:35), never `purchasePoKeys.all`. */
const PO_PREFIX_INVALIDATIONS = [
    [{ queryKey: ["purchase-po", "list"], type: "all" }],
    [{ queryKey: ["purchase-po", "feed"], type: "all" }],
    [{ queryKey: ["purchase-po", "lines"], type: "all" }],
    [{ queryKey: ["purchase-po", "lines-feed"], type: "all" }],
    [{ queryKey: ["purchase-po", "detail"], type: "all" }],
];

/** What a signed hook returns for these cases: the outcome layer plus a typed `submit(body, key)`. */
export interface SignedCommandHook<TBody, TResponse> {
    status: CommandOutcomeStatus;
    canResend: boolean;
    firstSendFailure: { key: string } | null;
    postReplayRejection: { key: string } | null;
    submit: (body: TBody, key: string) => Promise<CommandOutcomeResult<TResponse>>;
    resend: () => Promise<CommandOutcomeResult<TResponse>>;
    acknowledge: (key: string) => boolean;
}

export interface SignedCommandCase<TBody, TResponse> {
    name: string;
    /** The mocked service call: (body with idempotency_key, isCurrent). */
    service: Mock;
    body: TBody;
    response: TResponse;
    useHook: (options: RecommendationCommandOptions) => SignedCommandHook<TBody, TResponse>;
    /** True when a commit refreshes the Kandidat WO query (approve, revise; AC53). */
    refreshesCandidates: boolean;
    /** The stored first result that a resend of the same key answers: `replayed: true` (ui.md:35, S1-R1-F7). */
    replayedResponse: TResponse;
    /** A refusal that the server raises only after its replay check for this action (S1-R1-F3). */
    postReplayRefusal?: { status: number; code: string; /** The body that makes the server raise it (default: `body`). */ body?: TBody };
}

export const DIALOG_KEY = "5a4f9d7b-0c1e-4ab2-9d3e-546f708192a3";
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string) => new ApiClientError(status, code, { code });
const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Rina", last_name: null, photo: null } });
const UNITS: RecommendationCommandUnit[] = [{ unit: UNIT, lifecycle_id: LIFECYCLE_ID }];

/** FQ08 cases of one signed Recommendation hook (frontend-testing → Mutation outcome, plan T18). */
export function describeSignedCommand<TBody, TResponse>(config: SignedCommandCase<TBody, TResponse>) {
    const { service, body, response, replayedResponse, useHook } = config;
    let store: ReturnType<typeof createStore>;
    let client: QueryClient;
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const sentBody = { ...body, idempotency_key: DIALOG_KEY };

    function setup(initial: { units?: RecommendationCommandUnit[]; refreshQueryKeys?: RecommendationRefreshKeys; onRefreshResult?: RecommendationCommandOptions["onRefreshResult"] } = {}) {
        return renderHook(({ units }: { units: RecommendationCommandUnit[] }) => {
            const slot = useRecommendationCommandSlot();
            const outcome = useHook({ slot, units, refreshQueryKeys: initial.refreshQueryKeys, onRefreshResult: initial.onRefreshResult });
            return { outcome, slot };
        }, { wrapper, initialProps: { units: initial.units ?? UNITS } });
    }

    describe(`${config.name} command outcome`, () => {
        beforeEach(() => {
            store = createStore();
            store.set(currentUserAtom, user("a"));
            client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
            service.mockReset();
        });
        afterEach(() => { onlineManager.setOnline(true); });

        test("sends the body with the dialog key and the identity guard", async () => {
            service.mockResolvedValueOnce(response);
            const { result } = setup();
            let sent: CommandOutcomeResult<TResponse> | undefined;
            await act(async () => { sent = await result.current.outcome.submit(body, DIALOG_KEY); });
            expect(sent).toEqual({ sent: true, response });
            expect(service.mock.calls).toEqual([[sentBody, expect.any(Function)]]);
            expect(result.current.outcome.status).toBe("success");
        });

        test("a server rejection unlocks the form without an uncertain state", async () => {
            service.mockRejectedValueOnce(rejection(409, "SIGN_OFF_STALE"));
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            expect(result.current.outcome.status).toBe("failure");
            expect(result.current.outcome.canResend).toBe(false);
            act(() => { expect(result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key)).toBe(true); });
            expect(result.current.slot.attempt).toBeNull();
        });

        test("a lost answer, then Kirim Ulang with the same key and body, passes the stored replay on", async () => {
            service.mockRejectedValueOnce(lost()).mockResolvedValueOnce(replayedResponse);
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            expect(result.current.outcome.status).toBe("uncertain");
            expect(result.current.outcome.canResend).toBe(true);
            await act(async () => { expect(await result.current.outcome.resend()).toEqual({ sent: true, response: replayedResponse }); });
            expect(replayedResponse).toMatchObject({ replayed: true });
            expect(service.mock.calls).toEqual([[sentBody, expect.any(Function)], [sentBody, expect.any(Function)]]);
            expect(result.current.slot.attempt).toBeNull();
            expect(result.current.outcome.status).toBe("success");
        });

        if (config.postReplayRefusal) {
            const refusal = config.postReplayRefusal;
            test(`a resend refused with ${refusal.code} is acknowledged and releases the slot`, async () => {
                service.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(refusal.status, refusal.code));
                const { result } = setup();
                await act(async () => { await result.current.outcome.submit(refusal.body ?? body, DIALOG_KEY).catch(() => undefined); });
                await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
                expect(result.current.outcome.postReplayRejection?.key).toBe(DIALOG_KEY);
                expect(result.current.outcome.canResend).toBe(false);
                act(() => { expect(result.current.outcome.acknowledge(DIALOG_KEY)).toBe(true); });
                expect(result.current.slot.attempt).toBeNull();
            });
        }

        // S1-R1-F4: the unit and lifecycle are checked before the send; the answer checks only the session.
        test("a parallel read that shows a new lifecycle id before the 201 is processed keeps the commit and its refresh", async () => {
            // As apiFetch does, the service checks `isCurrent` again when it reads the answer (lib/api.ts).
            let answer: (value: TResponse) => void = () => undefined;
            service.mockImplementationOnce((_body: unknown, isCurrent: () => boolean) => new Promise<TResponse>((resolve, reject) => {
                answer = (value) => (isCurrent() ? resolve(value) : reject(new ApiOutcomeUnknownError("identity", new Error("identity changed"))));
            }));
            const invalidate = vi.spyOn(client, "invalidateQueries");
            const { result, rerender } = setup();
            let pending: Promise<CommandOutcomeResult<TResponse>> | undefined;
            await act(async () => { pending = result.current.outcome.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));
            const isCurrent = service.mock.calls[0]![1] as () => boolean;

            rerender({ units: [{ unit: UNIT, lifecycle_id: "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b" }] });
            expect(isCurrent()).toBe(true);
            let sent: CommandOutcomeResult<TResponse> | undefined;
            await act(async () => { answer(response); sent = await pending?.catch(() => undefined); });

            expect(sent).toEqual({ sent: true, response });
            expect(result.current.outcome.status).toBe("success");
            expect(result.current.slot.attempt).toBeNull();
            expect(invalidate.mock.calls).toEqual(expect.arrayContaining(RECOMMENDATION_READS_INVALIDATIONS));
        });

        // S1-R2-F5: hold the answer, change the session, then let the answer arrive.
        test("a session change before the 201 is processed drops the answer: no result and no refresh", async () => {
            let answer: (value: TResponse) => void = () => undefined;
            service.mockImplementationOnce((_body: unknown, isCurrent: () => boolean) => new Promise<TResponse>((resolve, reject) => {
                answer = (value) => (isCurrent() ? resolve(value) : reject(new ApiOutcomeUnknownError("identity", new Error("identity changed"))));
            }));
            const invalidate = vi.spyOn(client, "invalidateQueries");
            const { result } = setup();
            let pending: Promise<CommandOutcomeResult<TResponse>> | undefined;
            await act(async () => { pending = result.current.outcome.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));

            act(() => { store.set(currentUserAtom, user("b")); });
            let sent: CommandOutcomeResult<TResponse> | undefined;
            let failure: unknown;
            await act(async () => { answer(response); sent = await pending?.catch((error: unknown) => { failure = error; return undefined; }); });

            expect(sent).toBeUndefined();
            expect(failure).toBeInstanceOf(ApiOutcomeUnknownError);
            expect(result.current.outcome.status).toBe("uncertain");
            expect(result.current.slot.attempt).toBeNull();
            expect(invalidate).not.toHaveBeenCalled();
        });

        // S1-R2-F3: the answer check reads the session; the check before a send reads the whole identity.
        test("the guard has a before-send check of the whole identity next to the session check of the answer", async () => {
            service.mockImplementationOnce(() => new Promise(() => undefined));
            const { result, rerender } = setup();
            await act(async () => { void result.current.outcome.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));
            const guard = service.mock.calls[0]![1] as (() => boolean) & { beforeSend?: () => boolean };
            expect(guard()).toBe(true);
            expect(guard.beforeSend?.()).toBe(true);

            rerender({ units: [{ unit: UNIT_B, lifecycle_id: LIFECYCLE_ID }] });
            expect(guard()).toBe(true);
            expect(guard.beforeSend?.()).toBe(false);

            rerender({ units: UNITS });
            act(() => { store.set(currentUserAtom, user("b")); });
            expect(guard()).toBe(false);
            expect(guard.beforeSend?.()).toBe(false);
        });

        test("an unreadable 2xx answer gives the uncertain state", async () => {
            service.mockRejectedValueOnce(new ApiOutcomeUnknownError("unreadable", new SyntaxError("Unexpected end of JSON")));
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            expect(result.current.outcome.status).toBe("uncertain");
            expect(result.current.slot.attempt?.key).toBe(DIALOG_KEY);
        });

        test.each([[429, "RATE_LIMIT_EXCEEDED"], [422, "VALIDATION_ERROR"]])("a rejected resend %s %s keeps the uncertain state", async (status, code) => {
            service.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejection(status, code));
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
            expect(result.current.outcome.status).toBe("uncertain");
            expect(result.current.outcome.postReplayRejection).toBeNull();
            expect(result.current.outcome.canResend).toBe(true);
            await act(async () => { expect(await result.current.outcome.submit(body, "6b5a0e8c-1d2f-4bc3-8e4f-657081920ab4")).toMatchObject({ sent: false }); });
            expect(service).toHaveBeenCalledTimes(2);
        });

        const identityChanges: Array<[string, (rerender: (props: { units: RecommendationCommandUnit[] }) => void) => void]> = [
            ["the actor", () => store.set(currentUserAtom, user("b"))],
            ["the act-as identity", () => store.set(actAsTokenAtom, "act-as-token")],
            ["the unit", (rerender) => rerender({ units: [{ unit: UNIT_B, lifecycle_id: LIFECYCLE_ID }] })],
            ["the lifecycle id", (rerender) => rerender({ units: [{ unit: UNIT, lifecycle_id: null }] })],
        ];

        test.each(identityChanges.filter(([label]) => label !== "the lifecycle id"))("a change of %s before Kirim Ulang sends nothing", async (_label, change) => {
            service.mockRejectedValueOnce(lost());
            const { result, rerender } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            act(() => change(rerender));
            await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
            expect(service).toHaveBeenCalledTimes(1);
        });

        // T61 r1 (R1-R1-F1, R2-R1-F1): "Periksa Data" after a lost answer shows the lifecycle id that the save made. The attempt
        // keeps the first body and key, and the unit, the actor, and the act-as session are still checked.
        test("a new lifecycle id of the same unit after the request left keeps the attempt: Kirim Ulang sends the first body and key", async () => {
            service.mockRejectedValueOnce(lost());
            const { result, rerender } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            act(() => rerender({ units: [{ unit: UNIT, lifecycle_id: null }] }));
            expect(result.current.outcome.canResend).toBe(true);
            await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
            expect(service).toHaveBeenCalledTimes(2);
            expect(service.mock.calls[1]![0]).toEqual(service.mock.calls[0]![0]);
        });

        test.each(identityChanges)("a change of %s while the send waits offline sends nothing", async (_label, change) => {
            onlineManager.setOnline(false);
            const { result, rerender } = setup();
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = result.current.outcome.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
            act(() => change(rerender));
            onlineManager.setOnline(true);
            await act(async () => { await pending?.catch(() => undefined); });
            expect(service).not.toHaveBeenCalled();
        });

        // S1-R2-F3: a send that still waits offline is not a request that left. Any change of the identity ends it, also A, B, A.
        test.each(identityChanges.filter(([label]) => label === "the unit" || label === "the lifecycle id"))(
            "a change of %s and back while the send waits offline sends nothing",
            async (_label, change) => {
                onlineManager.setOnline(false);
                const { result, rerender } = setup();
                let pending: Promise<unknown> | undefined;
                await act(async () => { pending = result.current.outcome.submit(body, DIALOG_KEY); await Promise.resolve(); });
                await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
                act(() => change(rerender));
                act(() => rerender({ units: UNITS }));
                onlineManager.setOnline(true);
                await act(async () => { await pending?.catch(() => undefined); });
                expect(service).not.toHaveBeenCalled();
                expect(result.current.slot.attempt).toBeNull();
            },
        );

        // S1-R3-F2: the sent state lives in the slot of the page. A dialog that mounts later reads it, and the old guard
        // stops the resend when its dialog is gone.
        test("a dialog that remounts for another unit while the token refresh is pending stops the resend", async () => {
            let refreshed: () => void = () => undefined;
            service.mockImplementationOnce(async (_body: unknown, guard: (() => boolean) & { beforeSend?: () => boolean }) => {
                await new Promise<void>((resolve) => { refreshed = resolve; });
                // As apiFetch does after a refresh that succeeded: the resend is a new send.
                if (guard.beforeSend && !guard.beforeSend()) throw new ApiOutcomeUnknownError("identity", new Error("identity changed"));
                return response;
            });
            const invalidate = vi.spyOn(client, "invalidateQueries");
            const page = renderHook(() => useRecommendationCommandSlot(), { wrapper });
            const slot: RecommendationCommandSlot = page.result.current;
            const dialogA = renderHook(() => useHook({ slot, units: UNITS }), { wrapper });
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = dialogA.result.current.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));
            expect(page.result.current.attempt).toMatchObject({ key: DIALOG_KEY, phase: "sending", left: true });

            dialogA.unmount();
            const dialogB = renderHook(() => useHook({ slot: page.result.current, units: [{ unit: UNIT_B, lifecycle_id: LIFECYCLE_ID }] }), { wrapper });
            expect(page.result.current.attempt).toMatchObject({ key: DIALOG_KEY, phase: "sending" });

            let failure: unknown;
            await act(async () => { refreshed(); await pending?.catch((error: unknown) => { failure = error; }); });
            expect(failure).toBeInstanceOf(ApiOutcomeUnknownError);
            expect(invalidate).not.toHaveBeenCalled();
            expect(page.result.current.attempt).toBeNull();
            dialogB.unmount();
        });

        // R4-F2: a resend that only the owner guard refuses (the form is gone, session and target are the same) is not a lost command.
        test("a resend that the owner guard refuses because the form unmounted keeps the same attempt, and the next form resends it", async () => {
            let refreshed: () => void = () => undefined;
            service
                .mockRejectedValueOnce(lost())
                .mockImplementationOnce(async (_body: unknown, guard: (() => boolean) & { beforeSend?: () => boolean }) => {
                    await new Promise<void>((resolve) => { refreshed = resolve; });
                    if (guard.beforeSend && !guard.beforeSend()) throw new ApiOutcomeUnknownError("identity", new Error("identity changed"));
                    return replayedResponse;
                })
                .mockResolvedValueOnce(replayedResponse);
            const page = renderHook(() => useRecommendationCommandSlot(), { wrapper });
            const slot: RecommendationCommandSlot = page.result.current;
            const dialogA = renderHook(() => useHook({ slot, units: UNITS }), { wrapper });
            await act(async () => { await dialogA.result.current.submit(body, DIALOG_KEY).catch(() => undefined); });
            const stored = page.result.current.attempt;
            expect(stored).toMatchObject({ key: DIALOG_KEY, phase: "uncertain" });

            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = dialogA.result.current.resend(); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(2));
            dialogA.unmount();
            await act(async () => { refreshed(); await pending?.catch(() => undefined); });

            expect(page.result.current.attempt).toMatchObject({ key: DIALOG_KEY, phase: "uncertain", payload: stored?.payload });
            const dialogB = renderHook(() => useHook({ slot: page.result.current, units: UNITS }), { wrapper });
            // R5-F1: the stored result is a lost answer, not an access error, so the replacement dialog can offer Kirim Ulang.
            expect(dialogB.result.current.status).toBe("uncertain");
            expect(dialogB.result.current.canResend).toBe(true);
            await act(async () => { expect(await dialogB.result.current.resend()).toEqual({ sent: true, response: replayedResponse }); });
            expect(service.mock.calls.map(([sent]) => (sent as { idempotency_key: string }).idempotency_key)).toEqual([DIALOG_KEY, DIALOG_KEY, DIALOG_KEY]);
            expect(page.result.current.attempt).toBeNull();
            dialogB.unmount();
        });

        // R5-F1: an identity change (here the unit) after the refusal still blocks: the next form for another unit gets no resend.
        test("a replacement dialog for another unit gets no Kirim Ulang after an owner refusal", async () => {
            let refreshed: () => void = () => undefined;
            service
                .mockRejectedValueOnce(lost())
                .mockImplementationOnce(async (_body: unknown, guard: (() => boolean) & { beforeSend?: () => boolean }) => {
                    await new Promise<void>((resolve) => { refreshed = resolve; });
                    if (guard.beforeSend && !guard.beforeSend()) throw new ApiOutcomeUnknownError("identity", new Error("identity changed"));
                    return replayedResponse;
                });
            const page = renderHook(() => useRecommendationCommandSlot(), { wrapper });
            const slot: RecommendationCommandSlot = page.result.current;
            const dialogA = renderHook(() => useHook({ slot, units: UNITS }), { wrapper });
            await act(async () => { await dialogA.result.current.submit(body, DIALOG_KEY).catch(() => undefined); });
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = dialogA.result.current.resend(); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(2));
            dialogA.unmount();
            await act(async () => { refreshed(); await pending?.catch(() => undefined); });

            const dialogB = renderHook(() => useHook({ slot: page.result.current, units: [{ unit: UNIT_B, lifecycle_id: LIFECYCLE_ID }] }), { wrapper });
            await waitFor(() => expect(page.result.current.attempt).toBeNull());
            expect(dialogB.result.current.canResend).toBe(false);
            dialogB.unmount();
        });

        test("a resend that a session change refuses still ends the attempt", async () => {
            let refreshed: () => void = () => undefined;
            service
                .mockRejectedValueOnce(lost())
                .mockImplementationOnce(async (_body: unknown, guard: (() => boolean) & { beforeSend?: () => boolean }) => {
                    await new Promise<void>((resolve) => { refreshed = resolve; });
                    if (guard.beforeSend && !guard.beforeSend()) throw new ApiOutcomeUnknownError("identity", new Error("identity changed"));
                    return replayedResponse;
                });
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = result.current.outcome.resend(); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(2));
            act(() => { store.set(currentUserAtom, user("b")); });
            await act(async () => { refreshed(); await pending?.catch(() => undefined); });
            expect(result.current.slot.attempt).toBeNull();
        });

        // R4-F1: React replaces dialog A by dialog B in one commit. The layout cleanup of A runs there, the passive one later.
        test("the owner guard of dialog A is closed in the commit that replaces A by B, before any passive cleanup", async () => {
            service.mockImplementationOnce(() => new Promise(() => undefined));
            const page = renderHook(() => useRecommendationCommandSlot(), { wrapper });
            const slot: RecommendationCommandSlot = page.result.current;
            let submitA: () => Promise<unknown> = async () => undefined;
            let seenByB: boolean | null = null;
            function DialogA() {
                const outcome = useHook({ slot, units: UNITS });
                submitA = () => outcome.submit(body, DIALOG_KEY);
                return null;
            }
            function DialogB() {
                useHook({ slot, units: UNITS });
                // The layout effect of B runs in the same commit, after the layout cleanup of A and before the passive cleanup of A.
                useLayoutEffect(() => {
                    const guard = service.mock.calls[0]![1] as (() => boolean) & { beforeSend?: () => boolean };
                    seenByB = guard.beforeSend?.() ?? null;
                }, []);
                return null;
            }
            const Host = ({ which }: { which: "A" | "B" }) => (which === "A" ? <DialogA key="a" /> : <DialogB key="b" />);
            const view = render(<Host which="A" />, { wrapper });
            await act(async () => { void submitA(); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));

            view.rerender(<Host which="B" />);

            expect(seenByB).toBe(false);
            view.unmount();
        });

        test("a dialog that unmounts while the request runs leaves the outcome in the mounted slot", async () => {
            let fail: (error: unknown) => void = () => undefined;
            service.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
            const page = renderHook(() => useRecommendationCommandSlot(), { wrapper });
            const slot: RecommendationCommandSlot = page.result.current;
            const dialog = renderHook(() => useHook({ slot, units: UNITS }), { wrapper });
            let pending: Promise<unknown> | undefined;
            await act(async () => { pending = dialog.result.current.submit(body, DIALOG_KEY); await Promise.resolve(); });
            await waitFor(() => expect(service).toHaveBeenCalledTimes(1));
            dialog.unmount();
            await act(async () => { fail(lost()); await pending?.catch(() => undefined); });
            expect(page.result.current.attempt).toMatchObject({ key: DIALOG_KEY, phase: "uncertain" });
        });

        test.each(["failed", "paused"] as const)("a commit whose refresh is %s keeps the success and shows the saved-but-stale notice", async (mode) => {
            const unitKey = recommendationQueries.unit(UNIT).queryKey;
            const refresh = vi.fn().mockRejectedValue(new Error("unit unavailable"));
            client.setQueryDefaults(unitKey, { queryFn: refresh });
            client.setQueryData(unitKey, unitResponse);
            service.mockImplementationOnce(async () => {
                if (mode === "paused") onlineManager.setOnline(false);
                return response;
            });
            const report = vi.fn();
            const { result } = setup({ refreshQueryKeys: [unitKey], onRefreshResult: report });
            await act(async () => { expect(await result.current.outcome.submit(body, DIALOG_KEY)).toMatchObject({ sent: true }); });
            // R3-F3: the result names the units of its own save.
            await waitFor(() => expect(report).toHaveBeenCalledWith(false, [expect.objectContaining({ month: UNIT.month, year: UNIT.year })]));
            await waitFor(() => expect(result.current.outcome.status).toBe("refresh-failed"));
            await client.cancelQueries();
        });

        test("R3-F2: a function of refresh keys gets the units of the confirmed save, and the result of that refresh gets the same units", async () => {
            service.mockResolvedValueOnce(response);
            const keysOf = vi.fn((units: readonly RecommendationUnitRefDTO[]) => [["probe", units.map((unit) => unit.month).join(",")]] as QueryKey[]);
            const report = vi.fn();
            const { result } = setup({ refreshQueryKeys: keysOf, onRefreshResult: report });
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY); });
            await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
            // A target that does not exist is not fresh; the point is the units that the function and the result were given.
            const committed = report.mock.calls[0]![1] as RecommendationUnitRefDTO[];
            expect(committed).toHaveLength(1);
            expect(keysOf).toHaveBeenLastCalledWith(committed);
        });

        test("a commit marks the Recommendation reads, the preview, the three list prefixes, and the PO list and detail stale", async () => {
            service.mockResolvedValueOnce(response);
            const invalidate = vi.spyOn(client, "invalidateQueries");
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY); });
            expect(invalidate.mock.calls).toEqual([
                ...LIST_PREFIX_INVALIDATIONS,
                ...PO_PREFIX_INVALIDATIONS,
                ...(config.refreshesCandidates ? [[{ queryKey: candidatesKeys.all, type: "all" }]] : []),
            ]);
        });

        test("a commit keeps the PO settings, the PO approval policy, and the Forecast RM settings fresh", async () => {
            service.mockResolvedValueOnce(response);
            const untouched = [["purchase-po", "settings"], ["purchase-po", "approval-policy"], ["forecast-rm", "settings"], ["prodev", "bom", "p-1"]];
            for (const queryKey of untouched) client.setQueryData(queryKey, { kept: true });
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY); });
            expect(untouched.map((queryKey) => client.getQueryState(queryKey)?.isInvalidated)).toEqual([false, false, false, false]);
        });

        test(`with an active Kandidat WO query, a successful commit ${config.refreshesCandidates ? "fetches" : "does not fetch"} it again and a failed one does not`, async () => {
            const candidates = vi.fn().mockResolvedValue({ items: [] });
            const active = new QueryObserver(client, { queryKey: [...candidatesKeys.all, "list", "FRAGRANCE", {}], queryFn: candidates });
            const stop = active.subscribe(() => undefined);
            await waitFor(() => expect(candidates).toHaveBeenCalledTimes(1));

            service.mockRejectedValueOnce(rejection(409, "SIGN_OFF_STALE")).mockResolvedValueOnce(response);
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            expect(candidates).toHaveBeenCalledTimes(1);
            act(() => { result.current.outcome.acknowledge(result.current.outcome.firstSendFailure!.key); });
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY); });
            if (config.refreshesCandidates) await waitFor(() => expect(candidates).toHaveBeenCalledTimes(2));
            else expect(candidates).toHaveBeenCalledTimes(1);
            stop();
        });
    });
}
