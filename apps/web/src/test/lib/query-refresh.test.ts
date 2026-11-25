import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver, onlineManager } from "@tanstack/react-query";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";

const makeClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("refetchQueryTargetsFresh", () => {
  it("is fresh when no target is named", async () => {
    expect(await refetchQueryTargetsFresh(makeClient(), [])).toBe(true);
  });

  it("refetches every target and is fresh when each one updated", async () => {
    const client = makeClient();
    const a = vi.fn(async () => "a");
    const b = vi.fn(async () => "b");
    await client.query({ queryKey: ["a"], queryFn: a });
    await client.query({ queryKey: ["b"], queryFn: b });

    expect(await refetchQueryTargetsFresh(client, [["a"], ["b"]])).toBe(true);
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([2, 2]);
  });

  it("refetches the available targets when another one is missing, and reports not fresh (M2)", async () => {
    const client = makeClient();
    const detail = vi.fn(async () => "detail");
    await client.query({ queryKey: ["detail"], queryFn: detail });

    expect(await refetchQueryTargetsFresh(client, [["missing"], ["detail"]])).toBe(false);
    expect(detail).toHaveBeenCalledTimes(2);
  });

  it("refetches the available targets when another one is disabled, and reports not fresh (M2)", async () => {
    const client = makeClient();
    const detail = vi.fn(async () => "detail");
    await client.query({ queryKey: ["detail"], queryFn: detail });
    // Built but never fetched and without an observer: a disabled entry, like the empty shipment key of a new shipment.
    client.getQueryCache().build(client, { queryKey: ["empty"] });

    expect(await refetchQueryTargetsFresh(client, [["empty"], ["detail"]])).toBe(false);
    expect(detail).toHaveBeenCalledTimes(2);
  });

  it("reports not fresh when a target read fails, and still refetches the others", async () => {
    const client = makeClient();
    let fails = false;
    const ok = vi.fn(async () => "ok");
    await client.query({ queryKey: ["bad"], queryFn: async () => { if (fails) throw new Error("read failed"); return "old"; } });
    await client.query({ queryKey: ["ok"], queryFn: ok });
    fails = true;

    expect(await refetchQueryTargetsFresh(client, [["bad"], ["ok"]])).toBe(false);
    expect(ok).toHaveBeenCalledTimes(2);
  });

  it("never reuses a fetch that started before the refresh (M4)", async () => {
    const client = makeClient();
    const resolvers: Array<(value: string) => void> = [];
    const read = vi.fn(() => new Promise<string>((resolve) => { resolvers.push(resolve); }));
    // A mounted screen starts its first read; it has no cached data yet, so a plain refetch would join its promise.
    const stop = new QueryObserver(client, { queryKey: ["history"], queryFn: read }).subscribe(() => undefined);
    expect(read).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(["history"])).toBeUndefined();

    const refreshed = refetchQueryTargetsFresh(client, [["history"]], "all");
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    resolvers[0]?.("before the save");
    resolvers[1]?.("after the save");

    expect(await refreshed).toBe(true);
    expect(client.getQueryData(["history"])).toBe("after the save");
    stop();
  });

  it("a paused refresh that a second refresh cancels raises no unhandled rejection (R3-M2)", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const client = makeClient();
    const read = vi.fn(async () => "data");
    // An active read without cached data, while the device is offline: both refreshes wait and the second cancels the first.
    onlineManager.setOnline(false);
    const stop = new QueryObserver(client, { queryKey: ["offline"], queryFn: read }).subscribe(() => undefined);

    const first = refetchQueryTargetsFresh(client, [["offline"]], "all");
    const second = refetchQueryTargetsFresh(client, [["offline"]], "all");
    await vi.waitFor(() => expect(client.getQueryState(["offline"])?.fetchStatus).toBe("paused"));
    onlineManager.setOnline(true);
    const results = await Promise.all([first, second]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Leaving the screen cancels what is still pending: that must not raise one either.
    stop();
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off("unhandledRejection", unhandled);

    expect(unhandled).not.toHaveBeenCalled();
    expect(results).toHaveLength(2);
  });
});

afterEach(() => onlineManager.setOnline(true));
