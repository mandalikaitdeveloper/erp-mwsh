/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { QueryRMStockSchema, QueryRMStockSummarySchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { useRMStockImportActions } from "@/features/inventory/rm/stock/import/use.import";
import { stockQueries } from "@/features/inventory/rm/stock/stock.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { recipeKeys } from "@/features/forecast/recipe/recipe.queries";

describe("RM stock import completion invalidation", () => {
  it("refreshes RM stock, summary, forecast, and recipe BOM caches", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, queryFn: async () => "fresh" } },
    });
    const consumers: QueryKey[] = [
      stockQueries.list(QueryRMStockSchema.parse({})).queryKey,
      stockQueries.summary(QueryRMStockSummarySchema.parse({})).queryKey,
      [...forecastKeys.all, "list"],
      forecastRmKeys.recommendationSettings(),
      recipeKeys.all,
      recipeKeys.materialBom,
    ];
    for (const queryKey of consumers) client.setQueryData(queryKey, "stale");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRMStockImportActions(), { wrapper });

    await act(async () => {
      await result.current.invalidateRMStock();
    });

    for (const queryKey of consumers) expect({ queryKey, data: client.getQueryData(queryKey) }).toEqual({ queryKey, data: "fresh" });
  });
});
