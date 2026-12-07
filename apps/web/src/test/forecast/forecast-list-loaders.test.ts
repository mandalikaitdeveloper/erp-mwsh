// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { Route as OthersRoute } from "@/app/(application)/forecast/others";
import { Route as DiscontinueRoute } from "@/app/(application)/forecast/discontinue";
import { Route as SalesAnalyticsRoute } from "@/app/(application)/forecast/sales-analytics";
import { Route as RecipeRoute } from "@/app/(application)/forecast/recipe/index";
import { forecastOthersQueries } from "@/features/forecast/others/others.queries";
import { discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";
import { toFgQuery, toMaterialQuery } from "@/features/forecast/discontinue/discontinue-state";
import { salesAnalyticsQueries } from "@/features/forecast/sales-analytics/sales-analytics.queries";
import { toListQuery } from "@/features/forecast/sales-analytics/sales-analytics-state";
import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import { recipeTableQuery } from "@/features/forecast/recipe/recipe-search";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

// A list loader starts the list request and returns at once (BR1). The recording client never resolves
// its queries, so a loader that still waits for a list is "blocked" (the page skeleton after 300 ms).
// The loader reads only `context.queryClient` and `deps.search`; the rest of the router context is not built here.
interface ListRoute {
    options: { validateSearch?: unknown; loader?: unknown };
}

function validate(route: ListRoute, raw: Record<string, unknown>): unknown {
    const validateSearch = route.options.validateSearch;
    if (typeof validateSearch !== "function") throw new Error("Expected a validateSearch function");
    return validateSearch(raw);
}

function run(route: ListRoute, queryClient: QueryClient, search: unknown) {
    const loader = route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected a loader function");
    return loader({ context: { queryClient }, deps: { search } } as never);
}

describe("Forecast list loaders (BR1: a search change keeps the page)", () => {
    test("Others starts its list under the table key and returns at once", async () => {
        const client = recordingQueryClient();
        const search = validate(OthersRoute, { search: "alpha" });

        expect(await loaderOutcome(() => run(OthersRoute, client, search))).toBe("resolved");

        expect(client.queries.map((q) => q.queryKey)).toEqual([forecastOthersQueries.list(search as never).queryKey]);
        expect(client.queries[0]?.staleTime).toBe("static");
    });

    test("Discontinue starts the FG list on the fg tab", async () => {
        const client = recordingQueryClient();
        const search = validate(DiscontinueRoute, { tab: "fg", search: "alpha" });

        expect(await loaderOutcome(() => run(DiscontinueRoute, client, search))).toBe("resolved");

        expect(client.queries.map((q) => q.queryKey)).toEqual([discontinueQueries.fgList(toFgQuery(search as never)).queryKey]);
    });

    test("Discontinue starts the material list on the material tab", async () => {
        const client = recordingQueryClient();
        const search = validate(DiscontinueRoute, { tab: "material", search: "alpha" });

        expect(await loaderOutcome(() => run(DiscontinueRoute, client, search))).toBe("resolved");

        expect(client.queries.map((q) => q.queryKey)).toEqual([discontinueQueries.materialList(toMaterialQuery(search as never)).queryKey]);
    });

    test("Sales analytics starts the list and the summary without a wait", async () => {
        const client = recordingQueryClient();
        const search = validate(SalesAnalyticsRoute, {});
        const query = toListQuery(search as never);

        expect(await loaderOutcome(() => run(SalesAnalyticsRoute, client, search))).toBe("resolved");

        expect(client.queries.map((q) => q.queryKey)).toEqual([
            salesAnalyticsQueries.list(query).queryKey,
            salesAnalyticsQueries.summary(query).queryKey,
        ]);
    });

    test("Recipe starts the with-recipe and the missing-recipe lists without a wait", async () => {
        const client = recordingQueryClient();
        const search = validate(RecipeRoute, { recipes_search: "alpha" });

        expect(await loaderOutcome(() => run(RecipeRoute, client, search))).toBe("resolved");

        expect(client.queries.map((q) => q.queryKey)).toEqual([
            recipeQueries.list(recipeTableQuery(search as never, "recipes")).queryKey,
            recipeQueries.list(recipeTableQuery(search as never, "missing")).queryKey,
        ]);
    });
});
