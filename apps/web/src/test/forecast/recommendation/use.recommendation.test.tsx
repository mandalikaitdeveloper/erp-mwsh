/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { MakeQueryClient } from "@/lib/query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const service = vi.hoisted(() => ({
    unit: vi.fn(),
    draftPos: vi.fn(),
    history: vi.fn(),
    purchaseTotals: vi.fn(),
    units: vi.fn(),
    setWorkOrderPriority: vi.fn(),
    submit: vi.fn(),
    revise: vi.fn(),
    reject: vi.fn(),
    confirmEmpty: vi.fn(),
}));
vi.mock("@/features/forecast/recommendation/recommendation.service", () => service);

import { ApiClientError } from "@/lib/api";
import {
    RECOMMENDATION_POST_REPLAY_CODES,
    useActionRecommendationConfirmEmpty,
    useActionRecommendationPriority,
    useActionRecommendationReject,
    useActionRecommendationRevise,
    useActionRecommendationSubmit,
    useRecommendationDialogKey,
    useRecommendationDraftPos,
    useRecommendationHistory,
    useRecommendationPurchaseTotals,
    useRecommendationUnit,
    useRecommendationUnits,
} from "@/features/forecast/recommendation/use.recommendation";
import { describeSignedCommand, LIST_PREFIX_INVALIDATIONS } from "./signed-command-cases";
import {
    APPROVER_ID, confirmEmptyResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, rejectResponse, replayedOf, reviseResponse, submitResponse, UNIT, UNIT_B, unitResponse,
} from "./fixtures";

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
);

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of Object.values(service)) mock.mockReset();
});

describeSignedCommand({
    name: "submit", replayedResponse: replayedOf(submitResponse), service: service.submit, response: submitResponse, refreshesCandidates: false,
    body: { unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID },
    useHook: useActionRecommendationSubmit,
});
describeSignedCommand({
    name: "revise", replayedResponse: replayedOf(reviseResponse), service: service.revise, response: reviseResponse, refreshesCandidates: true,
    body: { unit: UNIT, approver_sign_off_id: APPROVER_ID },
    useHook: useActionRecommendationRevise,
});
describeSignedCommand({
    name: "reject", replayedResponse: replayedOf(rejectResponse), service: service.reject, response: rejectResponse, refreshesCandidates: false,
    body: { units: [{ unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }], reason: "Qty salah" },
    useHook: useActionRecommendationReject,
});
describeSignedCommand({
    name: "confirm-empty", replayedResponse: replayedOf(confirmEmptyResponse), service: service.confirmEmpty, response: confirmEmptyResponse, refreshesCandidates: false,
    body: { units: [{ unit: UNIT_B, fingerprint: FINGERPRINT, lifecycle_id: null }] },
    useHook: useActionRecommendationConfirmEmpty,
});

describe("post-replay codes", () => {
    test("lists per action only the codes the server raises after its replay check (flow.md → Order of checks)", () => {
        expect(RECOMMENDATION_POST_REPLAY_CODES).toEqual({
            submit: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_EMPTY", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED"],
            // transaction-control BR12: the revise no longer refuses for an open PO.
            revise: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE"],
            // T61 r1 (R2-R1-F3): T31 checks the batch bound under the unit locks, after the replay check, for both actions.
            reject: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_BATCH_TOO_LARGE"],
            "confirm-empty": ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_NOT_EMPTY", "RECOMMENDATION_BATCH_TOO_LARGE"],
            approve: [
                "RECOMMENDATION_BATCH_TOO_LARGE", "RECOMMENDATION_GROUPING_REQUIRED", "RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE",
                "RM_PERIOD_FINALIZED", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED", "RECOMMENDATION_RATE_MISSING",
                "RECOMMENDATION_NOT_EMPTY",
            ],
        });
    });
});

describe("recommendation reads", () => {
    test("the unit read waits for a unit (skipToken)", async () => {
        service.unit.mockResolvedValue(unitResponse);
        const { result, rerender } = renderHook(({ unit }) => useRecommendationUnit(unit), { wrapper, initialProps: { unit: null as typeof UNIT | null } });
        expect(result.current.fetchStatus).toBe("idle");
        rerender({ unit: UNIT });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(service.unit.mock.calls).toEqual([[UNIT]]);
    });

    test("the Draft PO and history tabs wait for a unit page", async () => {
        service.draftPos.mockResolvedValue({ items: [], total: 0, page: 1, take: 20 });
        service.history.mockResolvedValue({ items: [], total: 0, page: 1, take: 20 });
        const query = { ...UNIT, page: 2, take: 20 };
        const { result, rerender } = renderHook(({ q }) => ({ draftPos: useRecommendationDraftPos(q), history: useRecommendationHistory(q) }), {
            wrapper, initialProps: { q: null as typeof query | null },
        });
        expect(result.current.draftPos.fetchStatus).toBe("idle");
        expect(result.current.history.fetchStatus).toBe("idle");
        rerender({ q: query });
        await waitFor(() => expect(result.current.history.isSuccess && result.current.draftPos.isSuccess).toBe(true));
        expect(service.draftPos.mock.calls).toEqual([[query]]);
        expect(service.history.mock.calls).toEqual([[query]]);
    });

    test("the purchase totals wait for a unit, append the next page, and expose the summary (BR18)", async () => {
        const summary = { wo_count: 25, fully_allocated_count: 5, open_count: 20 };
        service.purchaseTotals
            .mockResolvedValueOnce({ items: [], total: 25, page: 1, take: 20, summary })
            .mockResolvedValueOnce({ items: [], total: 25, page: 2, take: 20, summary });
        const { result, rerender } = renderHook(({ unit }) => useRecommendationPurchaseTotals(unit), { wrapper, initialProps: { unit: null as typeof UNIT | null } });
        expect(result.current.fetchStatus).toBe("idle");
        await result.current.refetch();
        expect(service.purchaseTotals).not.toHaveBeenCalled();
        rerender({ unit: UNIT });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data?.pages[0]?.summary).toEqual(summary);
        expect(result.current.hasNextPage).toBe(true);
        await act(async () => {
            await result.current.fetchNextPage();
        });
        expect(service.purchaseTotals.mock.calls).toEqual([[{ ...UNIT, page: 1, take: 20 }], [{ ...UNIT, page: 2, take: 20 }]]);
        await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    });

    test("the Sheet list waits for its months and appends the next page", async () => {
        const counts = { all: 2, ready: 2, empty: 0, not_ready: 0, done: 0 };
        service.units.mockResolvedValueOnce({ units: [], next_cursor: "c2", counts }).mockResolvedValueOnce({ units: [], next_cursor: null, counts });
        const sheet = { months: [{ month: 3, year: 2027 }], filter: "ALL" as const };
        const { result, rerender } = renderHook(({ query }) => useRecommendationUnits(query), { wrapper, initialProps: { query: null as typeof sheet | null } });
        expect(result.current.fetchStatus).toBe("idle");
        rerender({ query: sheet });
        await waitFor(() => expect(result.current.hasNextPage).toBe(true));
        await act(async () => { await result.current.fetchNextPage(); });
        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
        expect(result.current.hasNextPage).toBe(false);
        expect(service.units.mock.calls).toEqual([[{ ...sheet, limit: 50 }], [{ ...sheet, cursor: "c2", limit: 50 }]]);
    });
});

// S1-R3-F1, S2-R3-F1, S2-R3-F2: the production hooks on the app QueryClient (staleTime 15 minutes, no refetch on focus).
describe("recommendation reads on the app QueryClient", () => {
    const query = { ...UNIT, page: 1, take: 20 };
    const sheet = { months: [{ month: 3, year: 2027 }], filter: "ALL" as const };
    const counts = { all: 0, ready: 0, empty: 0, not_ready: 0, done: 0 };
    type ReadCase = readonly [string, () => { isSuccess: boolean; isFetching: boolean }, Mock, unknown];
    const reads: readonly ReadCase[] = [
        ["unit", () => useRecommendationUnit(UNIT), service.unit, unitResponse],
        ["Draft PO", () => useRecommendationDraftPos(query), service.draftPos, { items: [], total: 0, page: 1, take: 20 }],
        ["history", () => useRecommendationHistory(query), service.history, { items: [], total: 0, page: 1, take: 20 }],
        ["Sheet list", () => useRecommendationUnits(sheet), service.units, { units: [], next_cursor: null, counts }],
    ];

    beforeEach(() => { client = MakeQueryClient(); });

    test.each(reads)("the %s read is fetched again when its screen opens again with a filled cache", async (_name, useRead, mock, data) => {
        mock.mockResolvedValue(data);
        const first = renderHook(useRead, { wrapper });
        await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
        first.unmount();
        const second = renderHook(useRead, { wrapper });
        await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(second.result.current.isFetching).toBe(false));
    });

    test.each(reads)("the open %s read is fetched again when the window gets the focus back", async (_name, useRead, mock, data) => {
        mock.mockResolvedValue(data);
        const { result } = renderHook(useRead, { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
        await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
        focusManager.setFocused(undefined);
    });
});

describe("useActionRecommendationPriority", () => {
    const body = { unit: UNIT, rows: [{ work_order_id: 7, expected_version: 2 }], priority: "PRIORITY" as const };

    // S1-R1-F5: the factory prefixes of the reads that show a Priority, never a module root.
    test("saves without an idempotency key and refreshes the unit and the three list prefixes", async () => {
        service.setWorkOrderPriority.mockResolvedValueOnce({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] });
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRecommendationPriority(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });
        expect(service.setWorkOrderPriority.mock.calls).toEqual([[body]]);
        expect(invalidate.mock.calls).toEqual(LIST_PREFIX_INVALIDATIONS);
    });

    // S1-R2-F1: the WO history of Forecast RM reads the PRIORITY_UPDATED event (api.md:219), so an open history refetches.
    test("a saved Priority fetches an active Forecast RM WO history read again", async () => {
        service.setWorkOrderPriority.mockResolvedValueOnce({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] });
        const history = vi.fn().mockResolvedValue({ items: [] });
        const observer = new QueryObserver(client, { queryKey: ["forecast-rm", "history", "rm-1", { page: 1 }], queryFn: history });
        const stop = observer.subscribe(() => undefined);
        await waitFor(() => expect(history).toHaveBeenCalledTimes(1));
        const { result } = renderHook(() => useActionRecommendationPriority(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });
        await waitFor(() => expect(history).toHaveBeenCalledTimes(2));
        stop();
    });

    test("a saved Priority keeps the Forecast RM settings, the model history, and the Prodev BOM fresh", async () => {
        service.setWorkOrderPriority.mockResolvedValueOnce({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] });
        const untouched = [["forecast-rm", "settings"], ["forecast-rm", "model-history", "rm-1"], ["prodev", "bom", "p-1"], ["purchase-po", "settings"]];
        for (const queryKey of untouched) client.setQueryData(queryKey, { kept: true });
        const { result } = renderHook(() => useActionRecommendationPriority(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });
        expect(untouched.map((queryKey) => client.getQueryState(queryKey)?.isInvalidated)).toEqual([false, false, false, false]);
    });

    test("a refused save refreshes nothing", async () => {
        service.setWorkOrderPriority.mockRejectedValueOnce(new ApiClientError(409, "Work Order berubah", { code: "STALE_RM_WORK_ORDER" }));
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRecommendationPriority(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body).catch(() => undefined); });
        await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiClientError));
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useRecommendationDialogKey", () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    test("makes one key per dialog open and keeps it while the dialog stays open", () => {
        const { result, rerender } = renderHook(({ open }) => useRecommendationDialogKey(open), { initialProps: { open: true } });
        const first = result.current;
        expect(first).toMatch(UUID);
        rerender({ open: true });
        expect(result.current).toBe(first);
        rerender({ open: false });
        rerender({ open: true });
        expect(result.current).toMatch(UUID);
        expect(result.current).not.toBe(first);
    });

    // S1-R1-F6 (FS10): the key exists from the first render of an open, and a closed dialog has none.
    test("a closed dialog has no key, and an open makes exactly one key in its first render", () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        const renders: Array<string | null> = [];
        const { rerender } = renderHook(({ open }) => {
            const key = useRecommendationDialogKey(open);
            renders.push(key);
            return key;
        }, { initialProps: { open: false } });
        expect(renders).toEqual([null]);
        expect(uuid).not.toHaveBeenCalled();

        rerender({ open: true });
        const opened = renders.at(-1);
        expect(opened).toMatch(UUID);
        expect(uuid).toHaveBeenCalledTimes(1);
        uuid.mockRestore();
    });

    test("the first render after a new open never returns the key of the earlier open", () => {
        const renders: Array<string | null> = [];
        const { rerender } = renderHook(({ open }) => {
            const key = useRecommendationDialogKey(open);
            renders.push(key);
            return key;
        }, { initialProps: { open: true } });
        const first = renders.at(-1);
        rerender({ open: false });
        expect(renders.at(-1)).toBeNull();
        const before = renders.length;
        rerender({ open: true });
        expect(renders.slice(before).every((key) => key !== null && key !== first)).toBe(true);
    });

    test("a dialog that mounts open makes one key", () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        renderHook(() => useRecommendationDialogKey(true));
        expect(uuid).toHaveBeenCalledTimes(1);
        uuid.mockRestore();
    });
});
