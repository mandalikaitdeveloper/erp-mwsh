import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateRawMaterialListQueries, invalidateRawMaterialQueries } from "@/lib/rm-cache";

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

describe("invalidateItemMasterQueries (IM20)", () => {
    it("invalidates the FG root, the RM root, RM issuance, and RM forecast keys with type all", async () => {
        const { invalidateItemMasterQueries } = await import("@/lib/rm-cache");
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        invalidateItemMasterQueries(client);

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["inventory.fg"], type: "all" }],
            [{ queryKey: ["inventory.rm"], type: "all" }],
            [{ queryKey: ["inventory", "issuance", "rm"], type: "all" }],
            [{ queryKey: ["forecast-rm"], type: "all" }],
        ]);
    });
});

describe("invalidateItemMasterListQueries (IM20, L113)", () => {
    it("invalidates the FG root, the RM root, and RM issuance, and never the forecast-rm key", async () => {
        const { invalidateItemMasterListQueries } = await import("@/lib/rm-cache");
        const client = new QueryClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");

        invalidateItemMasterListQueries(client);

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["inventory.fg"], type: "all" }],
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
