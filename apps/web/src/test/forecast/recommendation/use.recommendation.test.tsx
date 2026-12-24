/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const service = vi.hoisted(() => ({
    unit: vi.fn(),
    draftPos: vi.fn(),
    history: vi.fn(),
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
    useRecommendationUnit,
    useRecommendationUnits,
} from "@/features/forecast/recommendation/use.recommendation";
import { recommendationKeys } from "@/features/forecast/recommendation/recommendation.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { PRODEV_KEY } from "@/features/prodev/projection.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { describeSignedCommand } from "./signed-command-cases";
import {
    APPROVER_ID, confirmEmptyResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, rejectResponse, reviseResponse, submitResponse, UNIT, UNIT_B, unitResponse,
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
    name: "submit", service: service.submit, response: submitResponse, refreshesCandidates: false,
    body: { unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID },
    useHook: useActionRecommendationSubmit,
});
describeSignedCommand({
    name: "revise", service: service.revise, response: reviseResponse, refreshesCandidates: true,
    body: { unit: UNIT, approver_sign_off_id: APPROVER_ID },
    useHook: useActionRecommendationRevise,
});
describeSignedCommand({
    name: "reject", service: service.reject, response: rejectResponse, refreshesCandidates: false,
    body: { units: [{ unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }], reason: "Qty salah" },
    useHook: useActionRecommendationReject,
});
describeSignedCommand({
    name: "confirm-empty", service: service.confirmEmpty, response: confirmEmptyResponse, refreshesCandidates: false,
    body: { units: [{ unit: UNIT_B, fingerprint: FINGERPRINT, lifecycle_id: null }] },
    useHook: useActionRecommendationConfirmEmpty,
});

describe("post-replay codes", () => {
    test("lists per action only the codes the server raises after its replay check (flow.md → Order of checks)", () => {
        expect(RECOMMENDATION_POST_REPLAY_CODES).toEqual({
            submit: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_EMPTY", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED"],
            revise: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_HAS_OPEN_PO"],
            reject: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE"],
            "confirm-empty": ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_NOT_EMPTY"],
            approve: [
                "RECOMMENDATION_BATCH_TOO_LARGE", "RECOMMENDATION_GROUPING_REQUIRED", "RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE",
                "RM_PERIOD_FINALIZED", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED", "RECOMMENDATION_RATE_MISSING",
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

describe("useActionRecommendationPriority", () => {
    const body = { unit: UNIT, rows: [{ work_order_id: 7, expected_version: 2 }], priority: "PRIORITY" as const };

    test("saves without an idempotency key and refreshes the unit and the three lists", async () => {
        service.setWorkOrderPriority.mockResolvedValueOnce({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] });
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRecommendationPriority(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });
        expect(service.setWorkOrderPriority.mock.calls).toEqual([[body]]);
        expect(invalidate.mock.calls).toEqual([recommendationKeys.all, forecastRmKeys.all, [PRODEV_KEY], [DISCONTINUE_KEY]].map((queryKey) => [{ queryKey, type: "all" }]));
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
    test("makes one key per dialog open and keeps it while the dialog stays open", () => {
        const { result, rerender } = renderHook(({ open }) => useRecommendationDialogKey(open), { initialProps: { open: true } });
        const first = result.current;
        expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        rerender({ open: true });
        expect(result.current).toBe(first);
        rerender({ open: false });
        rerender({ open: true });
        expect(result.current).not.toBe(first);
    });
});
