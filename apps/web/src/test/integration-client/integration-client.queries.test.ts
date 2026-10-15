import { describe, expect, test } from "vitest";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";

describe("integrationClientQueries", () => {
    test("keys are namespaced and include params", () => {
        expect(integrationClientQueries.list({ page: 1 }).queryKey).toEqual(["integration-client", "list", { page: 1 }]);
        expect(integrationClientQueries.detail("pos").queryKey).toEqual(["integration-client", "detail", "pos"]);
    });
});
