import { beforeEach, describe, expect, it, vi } from "vitest";

const units = vi.fn();
const unit = vi.fn();
const preview = vi.fn();
const purchaseTotals = vi.fn();
vi.mock("@/features/purchase/po/recommendation-approval/recommendation-approval.service", () => ({
    preview: (...args: unknown[]) => preview(...args),
    approve: vi.fn(),
}));
vi.mock("@/features/forecast/recommendation/recommendation.service", () => ({
    unit: (...args: unknown[]) => unit(...args),
    draftPos: vi.fn(),
    history: vi.fn(),
    purchaseTotals: (...args: unknown[]) => purchaseTotals(...args),
    units: (...args: unknown[]) => units(...args),
}));

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
    invalidateRecommendationQueries, invalidateRecommendationReads, RECOMMENDATION_KEY, RECOMMENDATION_PURCHASE_TOTALS_PAGE_SIZE, RECOMMENDATION_UNITS_PAGE_SIZE, recommendationKeys, recommendationQueries,
} from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { RECOMMENDATION_APPROVAL_KEY, recommendationApprovalQueries } from "@/features/purchase/po/recommendation-approval/recommendation-approval.queries";
import { UNIT, unitResponse } from "./fixtures";

const SHEET = { months: [{ month: 3, year: 2027 }], filter: "READY" as const };
const page = (next_cursor: string | null) => ({ units: [], next_cursor, counts: { all: 0, ready: 0, empty: 0, not_ready: 0, done: 0 } });

beforeEach(() => {
    units.mockReset();
    unit.mockReset();
    preview.mockReset();
    purchaseTotals.mockReset();
});

describe("recommendation query keys", () => {
    it("nests every read under the feature root", () => {
        expect(recommendationKeys.all).toEqual([RECOMMENDATION_KEY]);
        expect(recommendationQueries.unit(UNIT).queryKey).toEqual([RECOMMENDATION_KEY, "unit", UNIT]);
        expect(recommendationQueries.draftPos({ ...UNIT, page: 1, take: 20 }).queryKey).toEqual([RECOMMENDATION_KEY, "draft-pos", { ...UNIT, page: 1, take: 20 }]);
        expect(recommendationQueries.history({ ...UNIT, page: 1, take: 20 }).queryKey).toEqual([RECOMMENDATION_KEY, "history", { ...UNIT, page: 1, take: 20 }]);
        expect(recommendationQueries.units(SHEET).queryKey).toEqual([RECOMMENDATION_KEY, "units", SHEET]);
    });

    it("splits the Sheet key per tab and per month set", () => {
        expect(recommendationQueries.units(SHEET).queryKey).not.toEqual(recommendationQueries.units({ ...SHEET, filter: "EMPTY" }).queryKey);
        expect(recommendationQueries.units(SHEET).queryKey).not.toEqual(
            recommendationQueries.units({ ...SHEET, months: [{ month: 4, year: 2027 }] }).queryKey,
        );
    });

    // S2-R2-F1: a user who leaves the import wizard before its job ends sees current data when a screen opens.
    it("reads fresh data on every mount and window focus (staleTime 0)", () => {
        expect(recommendationQueries.unit(UNIT).staleTime).toBe(0);
        expect(recommendationQueries.units(SHEET).staleTime).toBe(0);
        expect(recommendationQueries.draftPos({ ...UNIT, page: 1, take: 20 }).staleTime).toBe(0);
        expect(recommendationQueries.history({ ...UNIT, page: 1, take: 20 }).staleTime).toBe(0);
    });

    it("an unchanged default query client reads a unit again on the next mount", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15 * 60 * 1000 } } });
        unit.mockResolvedValue(unitResponse);
        const first = new QueryObserver(client, recommendationQueries.unit(UNIT));
        const stopFirst = first.subscribe(() => undefined);
        await vi.waitFor(() => expect(first.getCurrentResult().isSuccess).toBe(true));
        stopFirst();
        const second = new QueryObserver(client, recommendationQueries.unit(UNIT));
        const stopSecond = second.subscribe(() => undefined);
        await vi.waitFor(() => expect(unit).toHaveBeenCalledTimes(2));
        stopSecond();
    });
});

describe("invalidateRecommendationQueries", () => {
    it("marks the Recommendation reads, the Setujui preview, and the Kandidat WO totals stale", async () => {
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        await invalidateRecommendationQueries(client);
        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: [RECOMMENDATION_KEY], type: "all" }],
            [{ queryKey: [RECOMMENDATION_APPROVAL_KEY] }],
            [{ queryKey: candidatesKeys.all, type: "all" }],
        ]);
    });

    it("the reads helper leaves the Kandidat WO root to the writer that already lists it (S2-R1-F2, S2-R1-F4)", async () => {
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        await invalidateRecommendationReads(client);
        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: [RECOMMENDATION_KEY], type: "all" }],
            [{ queryKey: [RECOMMENDATION_APPROVAL_KEY] }],
        ]);
    });

    // S1-R1-F8: an active observer proves the refetch, not only the call arguments.
    it.each([
        ["invalidateRecommendationQueries", invalidateRecommendationQueries],
        ["invalidateRecommendationReads", invalidateRecommendationReads],
    ] as const)("%s fetches an active unit read again", async (_name, helper) => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
        unit.mockResolvedValue(unitResponse);
        const observer = new QueryObserver(client, recommendationQueries.unit(UNIT));
        const stop = observer.subscribe(() => undefined);
        await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
        expect(unit).toHaveBeenCalledTimes(1);

        await helper(client);

        await vi.waitFor(() => expect(unit).toHaveBeenCalledTimes(2));
        stop();
    });
});

// S1-R2-F2: TanStack Query reuses a running request while the cache holds no data, so the helper cancels it first.
describe("a commit while the first Setujui preview request runs", () => {
    const scope = { units: [{ mode: "EMPTY" as const, unit: UNIT, fingerprint: "a".repeat(64), lifecycle_id: null }] };

    it("discards the response of that request and reads the preview again", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        let answerFirst: (value: unknown) => void = () => undefined;
        preview.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; })).mockResolvedValueOnce({ unit_count: 2 });
        const observer = new QueryObserver(client, recommendationApprovalQueries.preview(scope));
        const shown: unknown[] = [];
        const stop = observer.subscribe((result) => shown.push(result.data));
        await vi.waitFor(() => expect(preview).toHaveBeenCalledTimes(1));

        await invalidateRecommendationReads(client);
        answerFirst({ unit_count: 1 });

        await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual({ unit_count: 2 }));
        expect(preview).toHaveBeenCalledTimes(2);
        expect(shown).not.toContainEqual({ unit_count: 1 });
        stop();
    });
});

describe("Sheet append mode", () => {
    it("reads 50 units a page and follows next_cursor until it is null", async () => {
        units.mockResolvedValueOnce(page("cursor-2")).mockResolvedValueOnce(page(null));
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const options = recommendationQueries.units(SHEET);

        const data = await client.infiniteQuery({ ...options, pages: 2 });

        expect(data.pageParams).toEqual([null, "cursor-2"]);
        expect(RECOMMENDATION_UNITS_PAGE_SIZE).toBe(50);
        expect(units.mock.calls).toEqual([
            [{ ...SHEET, limit: 50 }],
            [{ ...SHEET, cursor: "cursor-2", limit: 50 }],
        ]);
        expect(options.getNextPageParam(page(null), [], "cursor-2", [])).toBeNull();
    });
});

describe("purchase totals query (BR18, ui.md → List loading mode)", () => {
    const TOTALS = { kind: UNIT.kind, key: UNIT.key, month: UNIT.month, year: UNIT.year };
    const totalsPage = (page: number, total: number) => ({ items: [], total, page, take: 20, summary: { wo_count: total, fully_allocated_count: 0, open_count: total } });

    it("nests the key under the feature root and keeps the page window out of the key", () => {
        expect(recommendationKeys.purchaseTotals(TOTALS)).toEqual([RECOMMENDATION_KEY, "purchase-totals", TOTALS]);
        expect(recommendationQueries.purchaseTotals(TOTALS).queryKey).toEqual(recommendationKeys.purchaseTotals(TOTALS));
    });

    it("is infinite, takes 20 rows a page, and stays fresh for 30 seconds", async () => {
        expect(RECOMMENDATION_PURCHASE_TOTALS_PAGE_SIZE).toBe(20);
        const options = recommendationQueries.purchaseTotals(TOTALS);
        expect(options.staleTime).toBe(30_000);
        purchaseTotals.mockResolvedValueOnce(totalsPage(1, 45));
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.infiniteQuery(options);
        expect(purchaseTotals.mock.calls).toEqual([[{ ...TOTALS, page: 1, take: 20 }]]);
        expect(options.getNextPageParam(totalsPage(1, 45), [], 1, [])).toBe(2);
        expect(options.getNextPageParam(totalsPage(3, 45), [], 3, [])).toBeUndefined();
    });

    it("is refreshed by invalidateRecommendationReads", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        purchaseTotals.mockResolvedValue(totalsPage(1, 1));
        await client.infiniteQuery(recommendationQueries.purchaseTotals(TOTALS));
        await invalidateRecommendationReads(client);
        // `type: "all"` reads an unobserved query again too.
        expect(purchaseTotals).toHaveBeenCalledTimes(2);
    });
});
