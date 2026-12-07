// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Route } from "@/app/(application)/master/unit";
import { inventoryUnitQueries } from "@/features/master/unit/unit.queries";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

const search = { search: "alpha", page: 2, take: 10 } as const;

describe("Satuan route loader (BR1, BR4, BR6, AC2, AC8)", () => {
    it("returns at once while the list request never resolves, under the table query key", async () => {
        const queryClient = recordingQueryClient();
        const loader = Route.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the unit loader function");

        const outcome = await loaderOutcome(() => loader({ context: { queryClient }, deps: { search } } as never));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(inventoryUnitQueries.list(search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("returns at once for the first visit with an empty cache (AC8)", async () => {
        const queryClient = recordingQueryClient();
        const loader = Route.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the unit loader function");

        const outcome = await loaderOutcome(() => loader({ context: { queryClient }, deps: { search: {} } } as never));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries[0]?.queryKey).toEqual(inventoryUnitQueries.list({}).queryKey);
    });

    it("keeps the permission guard in beforeLoad", () => {
        expect(Route.options.beforeLoad).toBeTypeOf("function");
    });
});
