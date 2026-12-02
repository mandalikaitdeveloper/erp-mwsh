import { describe, expect, it } from "vitest";
import { QueryClient, skipToken } from "@tanstack/react-query";
import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ApiClientError } from "@/lib/api";
import { ITEM_STOCK_IMPORT_KEY, itemStockImportQueries } from "@/features/warehouse/item-stock/import/import.queries";

const ID = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";

function statusData(state: ResponseItemStockImportStatusDTO["state"]): ResponseItemStockImportStatusDTO {
  return {
    import_id: ID,
    state,
    total: 0,
    processed: 0,
    posted: 0,
    skipped: 0,
    failed: 0,
    failed_reason: state === "FAILED" ? "failed" : null,
    rows: [],
  };
}

/** Builds the status query and gives its refetch interval, so a test can set the state of the query. */
function pollOf() {
  const options = itemStockImportQueries.status("acc-a", "fg", ID);
  const client = new QueryClient();
  const query = client
    .getQueryCache()
    .build<ResponseItemStockImportStatusDTO, Error, ResponseItemStockImportStatusDTO, string[]>(client, options);
  const interval = options.refetchInterval;
  if (typeof interval !== "function") throw new Error("Expected polling function");
  return {
    query,
    next: () => interval(query),
    setState: (data: ResponseItemStockImportStatusDTO | undefined, error: Error | null) =>
      query.setState({ ...query.state, data, error }),
  };
}

describe("import query keys", () => {
  it("keys preview and status by account, type, kind, and id", () => {
    expect(itemStockImportQueries.preview("acc-a", "fg", ID).queryKey).toEqual([
      ITEM_STOCK_IMPORT_KEY,
      "acc-a",
      "fg",
      "preview",
      ID,
    ]);
    expect(itemStockImportQueries.status("acc-a", "rm", ID).queryKey).toEqual([
      ITEM_STOCK_IMPORT_KEY,
      "acc-a",
      "rm",
      "status",
      ID,
    ]);
  });

  it("isolates one account from another (the endpoints are owner scoped)", () => {
    expect(itemStockImportQueries.preview("acc-b", "fg", ID).queryKey)
      .not.toEqual(itemStockImportQueries.preview("acc-a", "fg", ID).queryKey);
    expect(itemStockImportQueries.status("acc-b", "fg", ID).queryKey)
      .not.toEqual(itemStockImportQueries.status("acc-a", "fg", ID).queryKey);
  });

  it("reads the preview once per import id: it never changes", () => {
    expect(itemStockImportQueries.preview("acc-a", "fg", ID).staleTime).toBe(Infinity);
  });
});

describe("import query gating", () => {
  it.each(["preview", "status"] as const)("does not read the %s without an import id", (kind) => {
    expect(itemStockImportQueries[kind]("acc-a", "fg", "").queryFn).toBe(skipToken);
  });

  it.each(["preview", "status"] as const)("does not read the %s without an account", (kind) => {
    expect(itemStockImportQueries[kind]("", "fg", ID).queryFn).toBe(skipToken);
  });

  it.each(["preview", "status"] as const)("reads the %s with an account and an import id", (kind) => {
    expect(itemStockImportQueries[kind]("acc-a", "fg", ID).queryFn).not.toBe(skipToken);
  });
});

describe("status polling", () => {
  it.each(["QUEUED", "RUNNING"] as const)("polls every second while the state is %s", (state) => {
    const poll = pollOf();
    expect(poll.next()).toBe(1000);
    poll.setState(statusData(state), null);
    expect(poll.next()).toBe(1000);
  });

  it.each(["DONE", "FAILED"] as const)("stops at the terminal state %s", (state) => {
    const poll = pollOf();
    poll.setState(statusData(state), null);
    expect(poll.next()).toBe(false);
  });

  it.each([401, 403, 404, 429])("stops on an answer of %i", (code) => {
    const poll = pollOf();
    poll.setState(undefined, new ApiClientError(code, "error"));
    expect(poll.next()).toBe(false);
  });

  it.each([401, 403, 404, 429])("stops on an answer of %i even when the last data is RUNNING", (code) => {
    const poll = pollOf();
    poll.setState(statusData("RUNNING"), new ApiClientError(code, "error"));
    expect(poll.next()).toBe(false);
  });

  it.each([
    ["a 500 answer", new ApiClientError(500, "server")],
    ["a plain network error", new Error("offline")],
  ])("keeps polling after %s", (_label, error) => {
    const poll = pollOf();
    poll.setState(undefined, error);
    expect(poll.next()).toBe(1000);
  });
});
