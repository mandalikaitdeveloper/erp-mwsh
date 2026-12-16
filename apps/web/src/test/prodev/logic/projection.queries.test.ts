import { describe, expect, it } from "vitest";
import { PRODEV_KEY, projectionQueries } from "@/features/prodev/projection.queries";
import { PRODEV_OPTION_KEY, optionQueries } from "@/features/prodev/option.queries";

const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const LIST = { page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" } as const;

describe("prodev projection query factory", () => {
    it("nests every key under the feature root", () => {
        const keys = [
            projectionQueries.list(LIST).queryKey,
            projectionQueries.detail(ID).queryKey,
            projectionQueries.sales(ID).queryKey,
            projectionQueries.bom(ID).queryKey,
            projectionQueries.forecast(ID).queryKey,
            projectionQueries.recommendation(ID, { page: 1, take: 20 }).queryKey,
        ];
        for (const key of keys) expect(key[0]).toBe(PRODEV_KEY);
    });

    it("splits list keys by params and keeps the detail key per id", () => {
        expect(projectionQueries.list(LIST).queryKey).toEqual([PRODEV_KEY, "list", LIST]);
        expect(projectionQueries.list({ ...LIST, page: 2 }).queryKey).not.toEqual(projectionQueries.list(LIST).queryKey);
        expect(projectionQueries.detail(ID).queryKey).toEqual([PRODEV_KEY, "detail", ID]);
        expect(projectionQueries.recommendation(ID, { page: 1, take: 20, search: "a" }).queryKey).not.toEqual(
            projectionQueries.recommendation(ID, { page: 1, take: 20 }).queryKey,
        );
    });

    it("uses the 30 second stale time of the module docs for both paged lists", () => {
        expect(projectionQueries.list(LIST).staleTime).toBe(30_000);
        expect(projectionQueries.recommendation(ID, { page: 1, take: 20 }).staleTime).toBe(30_000);
    });
});

describe("prodev option query factory", () => {
    it("nests every key under the option root and splits by params", () => {
        const fg = optionQueries.fgOptions({ page: 1, take: 20, reference_group_id: ID, abbreviation: "MAG" }).queryKey;
        expect(fg[0]).toBe(PRODEV_OPTION_KEY);
        expect(fg).not.toEqual(
            optionQueries.fgOptions({ page: 1, take: 20, reference_group_id: ID, abbreviation: "MAG", adopt_group_id: ID }).queryKey,
        );
        expect(optionQueries.adoptableGroups({ page: 1, take: 20 }).queryKey).toEqual([
            PRODEV_OPTION_KEY,
            "adoptable-groups",
            { page: 1, take: 20 },
        ]);
        expect(optionQueries.componentOptions({ page: 1, take: 20, search: "a" }).queryKey).not.toEqual(
            optionQueries.componentOptions({ page: 1, take: 20 }).queryKey,
        );
        expect(optionQueries.referenceRecipe(ID).queryKey).toEqual([PRODEV_OPTION_KEY, "reference-recipe", ID]);
        expect(optionQueries.referenceMembers(ID, { page: 1, take: 100 }).queryKey[0]).toBe(PRODEV_OPTION_KEY);
        expect(optionQueries.referenceGroups({ page: 1, take: 20 }).queryKey[0]).toBe(PRODEV_OPTION_KEY);
    });
});
