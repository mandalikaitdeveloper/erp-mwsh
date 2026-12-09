import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import { decisionRefreshState, type DecisionRefreshInput } from "@/features/qc/incoming/use.incoming-decision-refresh";

// FE-fix-r3 F1 (BR14): one state covers the refresh cycle, the detail read, every chosen version read, and a choice read.
const read = (fetchStatus: "idle" | "fetching" | "paused", error: unknown = null) => ({ fetchStatus, isError: error !== null, error });
const settled: DecisionRefreshInput = { open: true, cycle: "settled", detail: "ready", reads: [read("idle")], choosing: false };
const notPublished = new ApiClientError(409, "Standar sampling tidak terbit", { code: "SAMPLING_STANDARD_NOT_PUBLISHED" });
const unavailable = new ApiClientError(503, "Unavailable");

describe("decisionRefreshState", () => {
  test.each([
    ["a closed dialog reads nothing", { open: false, cycle: "running" }, "idle"],
    ["every read answered", {}, "ready"],
    ["the cycle waits for the detail and the plan reads", { cycle: "running" }, "loading"],
    ["the detail read of the page runs", { detail: "loading" }, "loading"],
    ["a chosen version read runs", { reads: [read("idle"), read("fetching")] }, "loading"],
    ["a read paused offline has not answered", { reads: [read("paused")] }, "loading"],
    ["a choice read runs", { choosing: true }, "loading"],
    ["a running read comes before a failed cycle", { cycle: "failed", reads: [read("fetching")] }, "loading"],
    ["the cycle failed", { cycle: "failed" }, "failed"],
    ["the detail read failed", { detail: "failed" }, "failed"],
    ["a chosen version read failed for a moment", { reads: [read("idle", unavailable)] }, "failed"],
    ["a chosen version that left PUBLISHED is an answer", { reads: [read("idle", notPublished)] }, "ready"],
  ] as const)("%s → %s", (_case, input, state) => {
    expect(decisionRefreshState({ ...settled, ...input })).toBe(state);
  });
});
