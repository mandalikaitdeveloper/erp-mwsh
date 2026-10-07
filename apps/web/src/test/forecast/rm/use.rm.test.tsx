/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const runMock = vi.fn();
const finalizeMock = vi.fn();
const feedbackMock = vi.fn();
const getRunStatusMock = vi.fn();
const approveWorkOrderMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  finalize: (...args: unknown[]) => finalizeMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: (...args: unknown[]) => getRunStatusMock(...args),
  approveWorkOrder: (...args: unknown[]) => approveWorkOrderMock(...args),
  saveWorkOrder: vi.fn(),
  resetWorkOrder: vi.fn(),
}));
vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return { ...actual, useSetAtom: () => feedbackMock };
});

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useSearch: () => searchState,
}));

import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { useActionFinalizeForecastRm, useActionRunForecastRm, useForecastRmRunStatus, useForecastRmTableState, useActionForecastRmWorkOrder } from "@/features/forecast/rm/use.rm";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";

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

describe("useActionForecastRmWorkOrder", () => {
  beforeEach(() => approveWorkOrderMock.mockReset());

  test("approve invalidates forecast-rm AND purchase candidates caches", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Populate both caches so an invalidation is observable as isInvalidated.
    qc.setQueryData(forecastRmKeys.workOrders({ page: 1, take: 25 } as never), { items: [] });
    const candidatesKey = candidatesKeys.list("LOCAL", { month: 8, year: 2026 });
    qc.setQueryData(candidatesKey, []);
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    approveWorkOrderMock.mockResolvedValue({ status: "APPROVED", quantity: 50 });

    const qcWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper: qcWrapper });
    await result.current.approve.mutateAsync({ rm_slug: "rm-a", month: 8, year: 2026 });

    const opts = invalidateSpy.mock.calls.map(([o]) => o as { queryKey?: unknown[]; predicate?: unknown });
    // forecast-rm invalidation is predicate-based (useInvalidateForecastRm).
    expect(opts.some((o) => typeof o.predicate === "function")).toBe(true);
    // purchase candidates invalidation is explicit queryKey-based.
    expect(opts.some((o) => o.queryKey?.[0] === candidatesKeys.all[0])).toBe(true);
    expect(qc.getQueryState(forecastRmKeys.workOrders({ page: 1, take: 25 } as never) as never)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(candidatesKey as never)?.isInvalidated).toBe(true);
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

describe("useForecastRmTableState", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    searchState = {};
  });

  test("exposes horizon, start_month and start_year defaults", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.horizon).toBe(4);
    expect(result.current.start_month).toBe(new Date().getMonth() + 1);
    expect(result.current.start_year).toBe(new Date().getFullYear());
  });

  test("setHorizon navigates with the new value and resets page to 1", () => {
    searchState = { page: 5 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setHorizon(6);
    expect(navigateMock).toHaveBeenCalledTimes(1);
    const call = navigateMock.mock.calls[0]![0] as { search: (p: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ page: 5 })).toMatchObject({ horizon: 6, page: 1 });
  });

  test("queryParams do not include the removed recipe params", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.queryParams).not.toHaveProperty("recipe_sales_months");
    expect(result.current.queryParams).not.toHaveProperty("recipe_horizon_months");
  });

  test("planning filters survive reload and share route defaults", () => {
    searchState = { group: "FP_IMPORT", visibility: "HIDDEN", start_month: 12, start_year: 2026 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.queryParams).toMatchObject({ group: "FP_IMPORT", visibility: "HIDDEN", start_month: 12, start_year: 2026 });
    result.current.setGroup("FFO");
    const call = navigateMock.mock.calls.at(-1)![0];
    expect(call.search(searchState)).toMatchObject({ group: "FFO", visibility: "HIDDEN", page: 1 });
  });

  test("reset planning filters preserves selected period and resets page", () => {
    searchState = { group: "FP_LOCAL", visibility: "HIDDEN", search: "oil", page: 4, start_month: 12, start_year: 2026 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.resetFilters();
    const call = navigateMock.mock.calls.at(-1)![0];
    expect(call.search(searchState)).toMatchObject({ group: "FP_LOCAL", visibility: "VISIBLE", search: undefined, page: 1, start_month: 12, start_year: 2026 });
  });
});


describe("useActionFinalizeForecastRm", () => {
  test("reports complete FG_BOM archive success even without engine records", async () => {
    feedbackMock.mockClear();
    finalizeMock.mockResolvedValue({ count: 0, history: { state: "COMPLETE", source: "FG_BOM" } });
    const { result } = renderHook(() => useActionFinalizeForecastRm(), { wrapper });
    await result.current.mutateAsync({ month: 10, year: 2026, horizon: 4, po_months: 3 });
    expect(feedbackMock).toHaveBeenCalledWith({ title: "Finalize", message: "Arsip periode RM berhasil disimpan" });
  });
});
