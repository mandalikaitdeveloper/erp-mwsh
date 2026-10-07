import { expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import { historyKeys, historyQueries, retryHistory } from "@/features/forecast/history/history.queries";
vi.mock("@tanstack/react-query", async (original) => ({ ...await original<typeof import("@tanstack/react-query")>(), useQuery: vi.fn((options) => options) }));
import { useQuery } from "@tanstack/react-query";
import { useHistory, useHistoryPeriod, useHistoryDetail, useHistoryRows, useHistoryRow } from "@/features/forecast/history/use.history";
it("separates archives, filters and scope/anchor keys", () => {
    expect(historyKeys.rows("a", { group: "FFO" })).not.toEqual(historyKeys.rows("b", { group: "FFO" }));
    expect(historyKeys.rows("a", { page: 1 })).not.toEqual(historyKeys.rows("a", { page: 2 }));
    expect(historyKeys.period({ scope: "RM", month: 10, year: 2026 })).not.toEqual(historyKeys.period({ scope: "FG_GENERAL", month: 10, year: 2026 }));
    expect(historyKeys.period({ scope: "RM", month: 10, year: 2026 })).not.toEqual(historyKeys.period({ scope: "RM", month: 11, year: 2026 }));
});
it("never retries forbidden or unavailable archives", () => {
    for (const status of [401, 403, 409, 429]) expect(retryHistory(0, new ApiClientError(status, "Forbidden"))).toBe(false);
    expect(retryHistory(0, new ApiClientError(409, "Unavailable"))).toBe(false);
    expect(retryHistory(0, new ApiClientError(500, "Temporary"))).toBe(true);
    expect(retryHistory(2, new Error("Network"))).toBe(false);
});
it("keeps immutable archive queries fresh", () => {
    expect(historyQueries.detail("a").staleTime).toBe(Infinity);
    expect(historyQueries.rows("a", {}).staleTime).toBe(Infinity);
    expect(historyQueries.period({ scope: "RM", month: 10, year: 2026 }).staleTime).toBe(0);
});
it("permission denial gates every read with skipToken", () => {
    useHistory({}, false); useHistoryPeriod({ scope: "RM", month: 10, year: 2026 }, false); useHistoryDetail("a", false); useHistoryRows("a", {}, false); useHistoryRow("a", "e", false);
    for (const [options] of vi.mocked(useQuery).mock.calls) expect(options.queryFn).toBe(skipToken);
});

it("missing archive/entity IDs also gate manual refresh requests", () => {
    vi.mocked(useQuery).mockClear();
    useHistoryDetail(undefined); useHistoryRows(undefined); useHistoryRow("a", undefined);
    for (const [options] of vi.mocked(useQuery).mock.calls) expect(options.queryFn).toBe(skipToken);
});
