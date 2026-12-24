import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { CommandOutcomeResult, CommandOutcomeStatus } from "@/hooks/use-command-outcome";
import {
    useRecommendationCommandSlot,
    type RecommendationCommandOptions,
    type RecommendationCommandSlot,
    type RecommendationCommandUnit,
} from "@/features/forecast/recommendation/use.recommendation";
import { recommendationKeys, recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { PRODEV_KEY } from "@/features/prodev/projection.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { LIFECYCLE_ID, UNIT, UNIT_B, unitResponse } from "./fixtures";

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
}

export const DIALOG_KEY = "5a4f9d7b-0c1e-4ab2-9d3e-546f708192a3";
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejection = (status: number, code: string) => new ApiClientError(status, code, { code });
const user = (id: string): AuthUser => ({ id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Rina", last_name: null, photo: null } });
const UNITS: RecommendationCommandUnit[] = [{ unit: UNIT, lifecycle_id: LIFECYCLE_ID }];

/** FQ08 cases of one signed Recommendation hook (frontend-testing → Mutation outcome, plan T18). */
export function describeSignedCommand<TBody, TResponse>(config: SignedCommandCase<TBody, TResponse>) {
    const { service, body, response, useHook } = config;
    let store: ReturnType<typeof createStore>;
    let client: QueryClient;
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const sentBody = { ...body, idempotency_key: DIALOG_KEY };

    function setup(initial: { units?: RecommendationCommandUnit[]; refreshQueryKeys?: readonly QueryKey[]; onRefreshResult?: (fresh: boolean) => void } = {}) {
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

        test("a lost answer, then Kirim Ulang with the same key and body, gets the stored replay", async () => {
            service.mockRejectedValueOnce(lost()).mockResolvedValueOnce(response);
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            expect(result.current.outcome.status).toBe("uncertain");
            expect(result.current.outcome.canResend).toBe(true);
            await act(async () => { expect(await result.current.outcome.resend()).toEqual({ sent: true, response }); });
            expect(service.mock.calls).toEqual([[sentBody, expect.any(Function)], [sentBody, expect.any(Function)]]);
            expect(result.current.slot.attempt).toBeNull();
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

        test.each(identityChanges)("a change of %s before Kirim Ulang sends nothing", async (_label, change) => {
            service.mockRejectedValueOnce(lost());
            const { result, rerender } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY).catch(() => undefined); });
            act(() => change(rerender));
            await act(async () => { await result.current.outcome.resend().catch(() => undefined); });
            expect(service).toHaveBeenCalledTimes(1);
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
            await waitFor(() => expect(report).toHaveBeenCalledWith(false));
            await waitFor(() => expect(result.current.outcome.status).toBe("refresh-failed"));
            await client.cancelQueries();
        });

        test("a commit marks the Recommendation reads, the three lists, and the PO reads stale", async () => {
            service.mockResolvedValueOnce(response);
            const invalidate = vi.spyOn(client, "invalidateQueries");
            const { result } = setup();
            await act(async () => { await result.current.outcome.submit(body, DIALOG_KEY); });
            const roots = [recommendationKeys.all, forecastRmKeys.all, [PRODEV_KEY], [DISCONTINUE_KEY], purchasePoKeys.all];
            expect(invalidate.mock.calls).toEqual([
                ...roots.map((queryKey) => [{ queryKey, type: "all" }]),
                ...(config.refreshesCandidates ? [[{ queryKey: candidatesKeys.all, type: "all" }]] : []),
            ]);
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
