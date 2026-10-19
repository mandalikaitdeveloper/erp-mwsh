import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/qc/issue/issue.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "iss-1" })),
}));

import * as issueService from "@/features/qc/issue/issue.service";
import { issueQueries, qcIssueKeys } from "@/features/qc/issue/issue.queries";

afterEach(() => {
    vi.clearAllMocks();
});

describe("qcIssueKeys", () => {
    it("roots every key at qc.issue and separates list from detail", () => {
        expect(qcIssueKeys.all).toEqual(["qc.issue"]);
        expect(qcIssueKeys.lists()).toEqual(["qc.issue", "list"]);
        expect(qcIssueKeys.list({ type: "LOAN" })).toEqual(["qc.issue", "list", { type: "LOAN" }]);
        expect(qcIssueKeys.detail("iss-1")).toEqual(["qc.issue", "detail", "iss-1"]);
    });
});

describe("issueQueries", () => {
    it("list fetches through the service with the same query and caches it under the list key", async () => {
        const client = new QueryClient();
        const query = { status: "POSTED" as const };

        await client.fetchQuery(issueQueries.list(query));

        expect(issueService.list).toHaveBeenCalledWith(query);
        expect(client.getQueryData(["qc.issue", "list", query])).toBeDefined();
    });

    it("detail fetches through the service with the slug and caches it under the detail key", async () => {
        const client = new QueryClient();

        await client.fetchQuery(issueQueries.detail("iss-1"));

        expect(issueService.detail).toHaveBeenCalledWith("iss-1");
        expect(client.getQueryData(["qc.issue", "detail", "iss-1"])).toEqual({ slug: "iss-1" });
    });
});
