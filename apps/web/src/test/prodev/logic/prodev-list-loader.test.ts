// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Route } from "@/app/(application)/prodev/index";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

type ProdevSearch = Parameters<typeof projectionQueries.list>[0];

function validate(raw: Record<string, unknown>): ProdevSearch {
    const validateSearch = Route.options.validateSearch;
    if (typeof validateSearch !== "function") throw new Error("Expected the Prodev validateSearch function");
    // reason: the route search type is the schema output; the helper narrows the unknown validator result once.
    return validateSearch(raw) as ProdevSearch;
}

function runLoader(queryClient: unknown, search: ProdevSearch) {
    const loader = Route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected the Prodev loader function");
    // reason: the loader reads only `context.queryClient` and `deps.search`.
    return loader({ context: { queryClient }, deps: { search } } as never);
}

describe("Prodev list loader (route 25)", () => {
    it("starts the projection list query and returns at once while the list never resolves", async () => {
        const queryClient = recordingQueryClient();
        const search = validate({ search: "alpha", page: "2" });

        const outcome = await loaderOutcome(() => runLoader(queryClient, search));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(projectionQueries.list(search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("has no route pendingComponent: the loader never outlasts the pending delay", () => {
        expect(Route.options.pendingComponent).toBeUndefined();
    });
});
