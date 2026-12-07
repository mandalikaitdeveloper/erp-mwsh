// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Route } from "@/app/(application)/integration-client";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

const search = { search: "alpha", page: 2, take: 10 } as const;

describe("Integrasi API route loader (BR1, BR4)", () => {
    it("returns at once while the list request never resolves, under the table query key", async () => {
        const queryClient = recordingQueryClient();
        const loader = Route.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the integration client loader function");

        const outcome = await loaderOutcome(() => loader({ context: { queryClient }, deps: { search } } as never));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(integrationClientQueries.list(search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("keeps the permission guard in beforeLoad", () => {
        expect(Route.options.beforeLoad).toBeTypeOf("function");
    });
});
