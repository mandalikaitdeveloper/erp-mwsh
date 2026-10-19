import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "inc-1" })),
}));

import * as incomingService from "@/features/qc/incoming/incoming.service";
import { incomingQueries, qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";

afterEach(() => {
    vi.clearAllMocks();
});

describe("qcIncomingKeys", () => {
    it("roots every key at qc.incoming and separates list from detail", () => {
        expect(qcIncomingKeys.all).toEqual(["qc.incoming"]);
        expect(qcIncomingKeys.lists()).toEqual(["qc.incoming", "list"]);
        expect(qcIncomingKeys.list({ status: "QUANTITY_CHECK", page: 2 })).toEqual(["qc.incoming", "list", { status: "QUANTITY_CHECK", page: 2 }]);
        expect(qcIncomingKeys.detail("inc-1")).toEqual(["qc.incoming", "detail", "inc-1"]);
    });
});

describe("incomingQueries", () => {
    it("list fetches through the service with the same query and caches it under the list key", async () => {
        const client = new QueryClient();
        const query = { po_slug: "po-1", take: 50 };

        await client.fetchQuery(incomingQueries.list(query));

        expect(incomingService.list).toHaveBeenCalledWith(query);
        expect(client.getQueryData(["qc.incoming", "list", query])).toEqual({ items: [], total: 0, page: 1, take: 25, query: {} });
    });

    it("detail fetches through the service with the slug and caches it under the detail key", async () => {
        const client = new QueryClient();

        await client.fetchQuery(incomingQueries.detail("inc-1"));

        expect(incomingService.detail).toHaveBeenCalledWith("inc-1");
        expect(client.getQueryData(["qc.incoming", "detail", "inc-1"])).toEqual({ slug: "inc-1" });
    });
});
