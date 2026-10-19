import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/qc/handover/handover.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "hdo-1" })),
    printData: vi.fn(async () => ({ watermark: null })),
}));

import * as handoverService from "@/features/qc/handover/handover.service";
import { handoverQueries, qcHandoverKeys } from "@/features/qc/handover/handover.queries";

afterEach(() => {
    vi.clearAllMocks();
});

describe("qcHandoverKeys", () => {
    it("roots every key at qc.handover and nests print data under the detail", () => {
        expect(qcHandoverKeys.all).toEqual(["qc.handover"]);
        expect(qcHandoverKeys.lists()).toEqual(["qc.handover", "list"]);
        expect(qcHandoverKeys.list({ pending_stage: "RM" })).toEqual(["qc.handover", "list", { pending_stage: "RM" }]);
        expect(qcHandoverKeys.detail("hdo-1")).toEqual(["qc.handover", "detail", "hdo-1"]);
        expect(qcHandoverKeys.printData("hdo-1")).toEqual(["qc.handover", "detail", "hdo-1", "print-data"]);
    });
});

describe("handoverQueries", () => {
    it("list fetches through the service with the same query and caches it under the list key", async () => {
        const client = new QueryClient();
        const query = { pending_stage: "QC" as const };

        await client.fetchQuery(handoverQueries.list(query));

        expect(handoverService.list).toHaveBeenCalledWith(query);
        expect(client.getQueryData(["qc.handover", "list", query])).toBeDefined();
    });

    it("detail fetches through the service with the slug and caches it under the detail key", async () => {
        const client = new QueryClient();

        await client.fetchQuery(handoverQueries.detail("hdo-1"));

        expect(handoverService.detail).toHaveBeenCalledWith("hdo-1");
        expect(client.getQueryData(["qc.handover", "detail", "hdo-1"])).toEqual({ slug: "hdo-1" });
    });

    it("printData fetches through the service and invalidating the detail marks it stale", async () => {
        const client = new QueryClient();

        await client.fetchQuery(handoverQueries.printData("hdo-1"));
        await client.invalidateQueries({ queryKey: ["qc.handover", "detail", "hdo-1"], refetchType: "none" });

        expect(handoverService.printData).toHaveBeenCalledWith("hdo-1");
        expect(client.getQueryState(["qc.handover", "detail", "hdo-1", "print-data"])?.isInvalidated).toBe(true);
    });
});
