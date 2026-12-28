import { describe, expect, expectTypeOf, it } from "vitest";
import type { RM_WORK_ORDER_PRIORITY } from "@erp/shared";
import { DetailSearchSchema, parseProdevDetailSearch, type ProdevDetailSearch } from "@/features/prodev/detail-search.schema";
import type { useProdevRecommendationState } from "@/features/prodev/use.projection";

type Priority = (typeof RM_WORK_ORDER_PRIORITY)[number];

describe("parseProdevDetailSearch", () => {
    it("keeps today's result for a URL with a month and a year", () => {
        expect(parseProdevDetailSearch({ tab: "rekomendasi", page: "2", take: "50", search: " lilac ", month: "3", year: "2027" })).toEqual({
            tab: "rekomendasi", page: 2, take: 50, search: "lilac", month: 3, year: 2027,
        });
    });

    it("keeps today's result for a URL without a period", () => {
        expect(parseProdevDetailSearch({})).toEqual({ tab: "ringkasan", page: 1, take: 25 });
        expect(parseProdevDetailSearch({ month: "3" })).toEqual({ tab: "ringkasan", page: 1, take: 25 });
    });

    it("keeps the Priority with a full period", () => {
        expect(parseProdevDetailSearch({ priority: "PRIORITY", month: "3", year: "2027" })).toEqual({
            tab: "ringkasan", page: 1, take: 25, priority: "PRIORITY", month: 3, year: 2027,
        });
    });

    it("drops the Priority without a period or with half a period", () => {
        expect(parseProdevDetailSearch({ priority: "NON_PRIORITY" })).toEqual({ tab: "ringkasan", page: 1, take: 25 });
        expect(parseProdevDetailSearch({ priority: "NON_PRIORITY", month: "3" })).toEqual({ tab: "ringkasan", page: 1, take: 25 });
        expect(parseProdevDetailSearch({ priority: "NON_PRIORITY", year: "2027" })).toEqual({ tab: "ringkasan", page: 1, take: 25 });
    });

    it("keeps only the period for an invalid Priority", () => {
        expect(parseProdevDetailSearch({ priority: "URGENT", month: "3", year: "2027" })).toEqual({
            tab: "ringkasan", page: 1, take: 25, month: 3, year: 2027,
        });
    });

    it("types the Priority from the contract", () => {
        const search: ProdevDetailSearch = parseProdevDetailSearch({ priority: "PRIORITY", month: "3", year: "2027" });
        expectTypeOf(search.priority).toEqualTypeOf<Priority | undefined>();
        // Compile check (SE5): the internal `patch` of useProdevRecommendationState takes Partial<ProdevDetailSearch>
        // (use.projection.ts:181-184), so a typed Priority patch compiles there; T52 uses it.
        const patch: Partial<ProdevDetailSearch> = { priority: "PRIORITY" };
        expect(patch.priority).toBe("PRIORITY");
        expectTypeOf<ReturnType<typeof useProdevRecommendationState>["queryParams"]["priority"]>().toEqualTypeOf<Priority | undefined>();
    });
});

describe("DetailSearchSchema", () => {
    it("loads and refuses a Priority without a month and a year", () => {
        expect(DetailSearchSchema.safeParse({ priority: "PRIORITY" }).success).toBe(false);
        expect(DetailSearchSchema.safeParse({ priority: "PRIORITY", month: "3" }).success).toBe(false);
        expect(DetailSearchSchema.safeParse({ priority: "PRIORITY", month: "3", year: "2027" }).success).toBe(true);
        expect(DetailSearchSchema.safeParse({ month: "3", year: "2027" }).success).toBe(true);
    });
});
