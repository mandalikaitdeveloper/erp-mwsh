/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: (...args: unknown[]) => getRunStatusMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return { ...actual, useSetAtom: () => vi.fn() };
});

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useSearch: () => searchState,
}));

import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { useActionRunForecastRm, useForecastRmRunStatus, useForecastRmTableState } from "@/features/forecast/rm/use.rm";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useActionRunForecastRm", () => {
  beforeEach(() => runMock.mockReset());

  test("mutate() calls forecastRmService.run and stores the returned jobId", async () => {
    runMock.mockResolvedValue({ jobId: "job-rm-1", state: "queued" });
    const { result } = renderHook(() => useActionRunForecastRm(), { wrapper });
    result.current.mutate({ start_month: 1, start_year: 2026 });
    await waitFor(() => expect(result.current.jobId).toBe("job-rm-1"));
  });
});

describe("useForecastRmRunStatus", () => {
  beforeEach(() => getRunStatusMock.mockReset());

  test("invalidates the forecast-rm cache exactly once when the run completes", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listKey = forecastRmKeys.list({
      page: 1, take: 25, sortBy: "code", sortOrder: "asc", horizon: 4,
    } as never);
    qc.setQueryData(listKey, { items: [] });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    getRunStatusMock.mockResolvedValue({
      jobId: "job-rm-2",
      state: "completed",
      progress: { processed_rm_count: 3, processed_record_count: 60 },
      result: {
        message: "Selesai", processed_rm_count: 3, processed_record_count: 60,
        skipped_rm_count: 0, skipped_rms: [],
      },
    });
    const qcWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { rerender } = renderHook(() => useForecastRmRunStatus("job-rm-2"), { wrapper: qcWrapper });
    await waitFor(() => expect(qc.getQueryState(listKey)?.isInvalidated).toBe(true));
    rerender();
    rerender();
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
  });
});

describe("useForecastRmTableState — recipe recommendation params", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    searchState = {};
  });

  test("defaults recipeSalesMonths to 3 and recipeHorizonMonths to 1", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.recipeSalesMonths).toBe(3);
    expect(result.current.recipeHorizonMonths).toBe(1);
  });

  test("setRecipeSalesMonths navigates with the new value and resets page to 1", () => {
    searchState = { page: 5 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setRecipeSalesMonths(6);
    expect(navigateMock).toHaveBeenCalledTimes(1);
    const call = navigateMock.mock.calls[0]![0] as { search: (p: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ page: 5 })).toMatchObject({ recipe_sales_months: 6, page: 1 });
  });

  test("setRecipeHorizonMonths navigates with the new value and resets page to 1", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setRecipeHorizonMonths(2);
    const call = navigateMock.mock.calls[0]![0] as { search: (p: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({})).toMatchObject({ recipe_horizon_months: 2, page: 1 });
  });
});