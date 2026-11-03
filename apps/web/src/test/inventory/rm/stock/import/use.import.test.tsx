/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Provider, createStore } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as importService from "@/features/inventory/rm/stock/import/import.service";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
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

vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn() }));

describe("RM stock import downloadTemplate action", () => {
  const setup = () => {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </Provider>
    );
    const hook = renderHook(() => useRMStockImportActions(), { wrapper });
    return { store, hook };
  };

  beforeEach(() => {
    vi.mocked(downloadTableReportCsv).mockClear();
  });

  it("saves the blob with the fixed filename and notifies", async () => {
    const blob = new Blob(["a"], { type: "text/csv" });
    const spy = vi.spyOn(importService, "downloadTemplate").mockResolvedValueOnce(blob);
    const { store, hook } = setup();
    await act(async () => {
      await hook.result.current.downloadTemplate.mutateAsync();
    });
    expect(downloadTableReportCsv).toHaveBeenCalledWith(blob, "template-import-stok-rm.csv");
    expect(store.get(notificationAtom)).toMatchObject({ message: "Template berhasil diunduh" });
    spy.mockRestore();
  });

  it("routes a failure to errorAtom and saves no file", async () => {
    const spy = vi.spyOn(importService, "downloadTemplate").mockRejectedValueOnce(new ApiClientError(500, "gagal", null));
    const { store, hook } = setup();
    await act(async () => {
      await hook.result.current.downloadTemplate.mutateAsync().catch(() => undefined);
    });
    expect(downloadTableReportCsv).not.toHaveBeenCalled();
    expect(store.get(errorAtom)).toMatchObject({ message: expect.any(String) });
    spy.mockRestore();
  });
});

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
