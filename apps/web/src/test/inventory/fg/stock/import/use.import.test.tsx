/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Provider, createStore } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as importService from "@/features/inventory/fg/stock/import/import.service";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { QueryFGStockSchema, QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { QueryRejectFGSchema } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { QueryOutletStockSchema } from "@erp/shared/outlet/stock/stock.schema";
import { useFGStockImportActions } from "@/features/inventory/fg/stock/import/use.import";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { rejectQueries } from "@/features/inventory/fg/stock/reject/reject.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { recipeKeys } from "@/features/forecast/recipe/recipe.queries";

vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn() }));

describe("FG stock import downloadTemplate action", () => {
  const setup = () => {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </Provider>
    );
    const hook = renderHook(() => useFGStockImportActions(), { wrapper });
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
    expect(downloadTableReportCsv).toHaveBeenCalledWith(blob, "template-import-stok-fg.csv");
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

describe("FG stock import completion invalidation", () => {
  it("refreshes every FG stock consumer and the recipe BOM caches", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, queryFn: async () => "fresh" } },
    });
    const consumers: QueryKey[] = [
      stockQueries.list(QueryFGStockSchema.parse({})).queryKey,
      stockQueries.summary(QueryFGStockSummarySchema.parse({})).queryKey,
      rejectQueries.list(QueryRejectFGSchema.parse({})).queryKey,
      outletStockQueries.list("account", QueryOutletStockSchema.parse({})).queryKey,
      [...forecastKeys.all, "list"],
      [...forecastOthersKeys.all, "list"],
      forecastRmKeys.recommendationSettings(),
      recipeKeys.all,
      recipeKeys.materialBom,
    ];
    for (const queryKey of consumers) client.setQueryData(queryKey, "stale");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useFGStockImportActions(), { wrapper });

    await act(async () => {
      await result.current.invalidateFGStock();
    });

    for (const queryKey of consumers) expect({ queryKey, data: client.getQueryData(queryKey) }).toEqual({ queryKey, data: "fresh" });
  });
});
