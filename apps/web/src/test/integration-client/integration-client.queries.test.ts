import { describe, expect, test } from "vitest";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";

describe("integrationClientQueries", () => {
    test("keys are namespaced and include params", () => {
        expect(integrationClientQueries.list({ page: 1 }).queryKey).toEqual(["integration-client", "list", { page: 1 }]);
        expect(integrationClientQueries.detail("pos").queryKey).toEqual(["integration-client", "detail", "pos"]);
    });

    test("the outlet options key sits under the feature root with its params, stale after 30 s", () => {
        const options = integrationClientQueries.stockLocationOptions({ search: "kem", page: 1, take: 20 });
        expect(options.queryKey).toEqual(["integration-client", "stock-location-options", { search: "kem", page: 1, take: 20 }]);
        expect(options.staleTime).toBe(30_000);
    });
});
