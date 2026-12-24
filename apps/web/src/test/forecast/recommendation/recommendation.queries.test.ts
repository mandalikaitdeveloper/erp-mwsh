import { beforeEach, describe, expect, it, vi } from "vitest";

const units = vi.fn();
const unit = vi.fn();
vi.mock("@/features/forecast/recommendation/recommendation.service", () => ({
    unit: (...args: unknown[]) => unit(...args),
    draftPos: vi.fn(),
    history: vi.fn(),
    units: (...args: unknown[]) => units(...args),
}));

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
    invalidateRecommendationQueries, invalidateRecommendationReads, RECOMMENDATION_KEY, RECOMMENDATION_UNITS_PAGE_SIZE, recommendationKeys, recommendationQueries,
} from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { RECOMMENDATION_APPROVAL_KEY } from "@/features/purchase/po/recommendation-approval/recommendation-approval.queries";
import { UNIT, unitResponse } from "./fixtures";

const SHEET = { months: [{ month: 3, year: 2027 }], filter: "READY" as const };
const page = (next_cursor: string | null) => ({ units: [], next_cursor, counts: { all: 0, ready: 0, empty: 0, not_ready: 0, done: 0 } });

beforeEach(() => {
    units.mockReset();
    unit.mockReset();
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

    it("keeps the default staleTime of the query client on every read (ui.md → List loading mode)", () => {
        expect(recommendationQueries.unit(UNIT)).not.toHaveProperty("staleTime");
        expect(recommendationQueries.units(SHEET)).not.toHaveProperty("staleTime");
        expect(recommendationQueries.draftPos({ ...UNIT, page: 1, take: 20 })).not.toHaveProperty("staleTime");
        expect(recommendationQueries.history({ ...UNIT, page: 1, take: 20 })).not.toHaveProperty("staleTime");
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

describe("Sheet append mode", () => {
    it("reads 50 units a page and follows next_cursor until it is null", async () => {
        units.mockResolvedValueOnce(page("cursor-2")).mockResolvedValueOnce(page(null));
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const options = recommendationQueries.units(SHEET);

        const data = await client.fetchInfiniteQuery({ ...options, pages: 2 });

        expect(data.pageParams).toEqual([null, "cursor-2"]);
        expect(RECOMMENDATION_UNITS_PAGE_SIZE).toBe(50);
        expect(units.mock.calls).toEqual([
            [{ ...SHEET, limit: 50 }],
            [{ ...SHEET, cursor: "cursor-2", limit: 50 }],
        ]);
        expect(options.getNextPageParam(page(null), [], "cursor-2", [])).toBeNull();
    });
});
