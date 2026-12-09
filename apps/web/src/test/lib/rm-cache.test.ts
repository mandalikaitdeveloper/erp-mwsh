import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateRawMaterialListQueries, invalidateRawMaterialQueries } from "@/features/inventory/rm/rm-cache";

describe("invalidateRawMaterialListQueries", () => {
    it("invalidates only the RM list and RM issuance keys with type all", () => {
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        invalidateRawMaterialListQueries(client);

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["inventory.rm"], type: "all" }],
            [{ queryKey: ["inventory", "issuance", "rm"], type: "all" }],
        ]);
    });
});

describe("invalidateRawMaterialQueries", () => {
    it("invalidates the RM list, RM issuance, and RM forecast keys with type all", () => {
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        invalidateRawMaterialQueries(client);

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["inventory.rm"], type: "all" }],
            [{ queryKey: ["inventory", "issuance", "rm"], type: "all" }],
            [{ queryKey: ["forecast-rm"], type: "all" }],
        ]);
    });
});
