import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { itemStockImportQueries, ITEM_STOCK_IMPORT_KEY } from "@/features/warehouse/item-stock/import/import.queries";

describe("import queries", () => {
  it("keys preview and status by type and id", () => {
    expect(itemStockImportQueries.preview("fg", "id").queryKey).toEqual([ITEM_STOCK_IMPORT_KEY, "fg", "preview", "id"]);
    expect(itemStockImportQueries.status("rm", "id").queryKey).toEqual([ITEM_STOCK_IMPORT_KEY, "rm", "status", "id"]);
  });
  it("polls every second until a terminal state or a 404 or 429", () => {
    const options = itemStockImportQueries.status("fg", "id");
    const client = new QueryClient();
    const query = client.getQueryCache().build<ResponseItemStockImportStatusDTO, Error, ResponseItemStockImportStatusDTO, string[]>(client, options);
    const interval = options.refetchInterval;
    if (typeof interval !== "function") throw new Error("Expected polling function");
    expect(interval(query)).toBe(1000);
    for (const state of ["DONE", "FAILED"] as const) {
      query.setState({ ...query.state, data: { import_id: "id", state, total: 0, processed: 0, posted: 0, skipped: 0, failed: 0, failed_reason: state === "FAILED" ? "failed" : null, rows: [] } });
      expect(interval(query)).toBe(false);
    }
    for (const code of [404, 429]) {
      query.setState({ ...query.state, data: undefined, error: new ApiClientError(code, "error") });
      expect(interval(query)).toBe(false);
    }
  });
});
