/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
const saveWorkOrderMock = vi.fn();
const getWorkOrderHistoryMock = vi.fn();
const getModelHistoryMock = vi.fn();
const finalizeMock = vi.fn();
const resetWorkOrderMock = vi.fn();
const unfinalizeMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: (...args: unknown[]) => getRunStatusMock(...args),
  saveWorkOrder: (...args: unknown[]) => saveWorkOrderMock(...args),
  resetWorkOrder: (...args: unknown[]) => resetWorkOrderMock(...args),
  getWorkOrderHistory: (...args: unknown[]) => getWorkOrderHistoryMock(...args),
  getModelHistory: (...args: unknown[]) => getModelHistoryMock(...args),
  finalize: (...args: unknown[]) => finalizeMock(...args),
  unfinalize: (...args: unknown[]) => unfinalizeMock(...args),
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
import {
  useActionRunForecastRm,
  useForecastRmRunStatus,
  useForecastRmTableState, useApplyRmFilters,
  useActionForecastRmWorkOrder,
  useForecastRmWorkOrderHistory,
  useForecastRmModelHistory,
  useActionFinalizeForecastRm,
  useActionUnfinalizeForecastRm,
} from "@/features/forecast/rm/use.rm";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import {
  blockerAdded,
  blockerCleared,
  expectRecommendationReadsFetchedAgain,
  expectRecommendationReadsNotFetchedAgain,
  expectUnitBlockers,
  observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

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
  beforeEach(() => saveWorkOrderMock.mockReset());

  test("exposes save and reset only; approval moved to Purchase Candidates", () => {
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper });
    expect(Object.keys(result.current).sort()).toEqual(["reset", "save"]);
  });

  test("save invalidates forecast-rm AND purchase candidates caches", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Populate both caches so an invalidation is observable as isInvalidated.
    qc.setQueryData(forecastRmKeys.workOrders({ page: 1, take: 25 } as never), { items: [] });
    const candidatesKey = candidatesKeys.list("LOCAL", { month: 8, year: 2026 });
    qc.setQueryData(candidatesKey, []);
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    saveWorkOrderMock.mockResolvedValue({ status: "DRAFT", quantity: 50, id: 1, version: 1 });

    const qcWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper: qcWrapper });
    await result.current.save.mutateAsync({ item_id: "rm-a", month: 8, year: 2026, work_order_quantity: 50, expected_work_order_id: null, expected_version: 0 });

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
        skipped_rm_count: 0, skipped_items: [],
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
  test.each(["FFO", "FP_IMPORT", "FP_LOCAL"] as const)("%s sends Sales descending to list and reports", group => {
    searchState = { group };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.queryParams.sortBy).toBeUndefined();
    expect(result.current.queryParams.sortOrder).toBe("desc");
  });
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

describe("useForecastRmTableState category filter (rm-category-filter BR5, AC4)", () => {
  type Navigate = { search: (p: Record<string, unknown>) => Record<string, unknown> };
  beforeEach(() => {
    navigateMock.mockReset();
    searchState = {};
  });

  test("reads the URL list into categorySlugs and queryParams", () => {
    searchState = { category_slugs: "botol,kemasan" };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.categorySlugs).toEqual(["botol", "kemasan"]);
    expect(result.current.queryParams.category_slugs).toBe("botol,kemasan");
  });

  test("setCategorySlugs writes one comma-separated value and resets page to 1", () => {
    searchState = { page: 3 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setCategorySlugs(["botol", "kemasan"]);
    expect((navigateMock.mock.calls.at(-1)![0] as Navigate).search({ page: 3 })).toMatchObject({ category_slugs: "botol,kemasan", page: 1 });
    result.current.setCategorySlugs([]);
    expect((navigateMock.mock.calls.at(-1)![0] as Navigate).search({ category_slugs: "botol" })).toMatchObject({ category_slugs: undefined, page: 1 });
  });

  test("toggleCategorySlug adds and removes one slug against the search the router passes", () => {
    searchState = { page: 3 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.toggleCategorySlug("kemasan");
    const toggle = navigateMock.mock.calls.at(-1)![0] as Navigate;
    // A pending location that already holds an earlier tick (UIT C-01).
    expect(toggle.search({ page: 3, category_slugs: "botol" })).toMatchObject({ category_slugs: "botol,kemasan", page: 1 });
    expect(toggle.search({ category_slugs: "botol,kemasan" })).toMatchObject({ category_slugs: "botol", page: 1 });
    expect(toggle.search({ category_slugs: "kemasan" })).toMatchObject({ category_slugs: undefined, page: 1 });
  });

  test("reset clears the filter; a group switch keeps it", () => {
    searchState = { category_slugs: "botol", group: "FFO" };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.resetFilters();
    expect((navigateMock.mock.calls.at(-1)![0] as Navigate).search(searchState)).toMatchObject({ category_slugs: undefined });
    result.current.setGroup("FP_LOCAL");
    expect((navigateMock.mock.calls.at(-1)![0] as Navigate).search(searchState)).toMatchObject({ category_slugs: "botol", group: "FP_LOCAL" });
  });
});

describe("useForecastRmWorkOrderHistory", () => {
  beforeEach(() => getWorkOrderHistoryMock.mockReset());

  test("loads work order history via queryOptions", async () => {
    getWorkOrderHistoryMock.mockResolvedValue({
      items: [{ id: "h1", type: "CREATED" }],
      total: 1,
      page: 1,
      take: 25,
      query: { month: 8, year: 2026 },
    });
    const { result } = renderHook(
      () => useForecastRmWorkOrderHistory("rm-a", { month: 8, year: 2026 }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items).toHaveLength(1);
    expect(getWorkOrderHistoryMock).toHaveBeenCalledWith("rm-a", { month: 8, year: 2026 });
  });
});

describe("useForecastRmModelHistory", () => {
  beforeEach(() => getModelHistoryMock.mockReset());

  test("loads the model history of one RM", async () => {
    getModelHistoryMock.mockResolvedValue({ item_id: "rm-a", sku: "RM-001", name: "RM A", item_type: "RM", items: [] });
    const { result } = renderHook(() => useForecastRmModelHistory("rm-a"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getModelHistoryMock).toHaveBeenCalledWith("rm-a");
    expect(result.current.data?.name).toBe("RM A");
  });

  test("does not fetch while disabled or without a slug", async () => {
    const { result: closed } = renderHook(() => useForecastRmModelHistory("rm-a", false), { wrapper });
    const { result: empty } = renderHook(() => useForecastRmModelHistory(""), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(getModelHistoryMock).not.toHaveBeenCalled();
    expect(closed.current.fetchStatus).toBe("idle");
    expect(empty.current.fetchStatus).toBe("idle");
  });

  test("a run invalidation of forecastRmKeys.all marks an open dialog query stale (N5)", async () => {
    getModelHistoryMock.mockResolvedValue({ item_id: "rm-a", sku: "RM-001", name: "RM A", item_type: "RM", items: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const w = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useForecastRmModelHistory("rm-a"), { wrapper: w });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await qc.invalidateQueries({ queryKey: forecastRmKeys.all });
    await waitFor(() => expect(getModelHistoryMock).toHaveBeenCalledTimes(2));
  });
});

describe("RM finalize, unfinalize, and legacy WO writes refresh the Recommendation reads (T19, BR24)", () => {
  beforeEach(() => {
    finalizeMock.mockReset();
    unfinalizeMock.mockReset();
  });

  const period = { month: 3, year: 2027 };
  const qcWrapper = (qc: QueryClient) => ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );

  test("a finalize fetches the unit again, so it shows RM_PERIOD_FINALIZED, with history, Sheet list, and totals", async () => {
    finalizeMock.mockResolvedValue({ count: 1 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc, blockerAdded("RM_PERIOD_FINALIZED"));
    await reads.ready();
    const { result } = renderHook(() => useActionFinalizeForecastRm(), { wrapper: qcWrapper(qc) });

    await result.current.mutateAsync(period);

    await expectRecommendationReadsFetchedAgain(reads);
    await expectUnitBlockers(reads, ["RM_PERIOD_FINALIZED"]);
    reads.stop();
  });

  test("an unfinalize fetches the unit again, so RM_PERIOD_FINALIZED goes away", async () => {
    unfinalizeMock.mockResolvedValue({ count: 1 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc, blockerCleared("RM_PERIOD_FINALIZED"));
    await reads.ready();
    await expectUnitBlockers(reads, ["RM_PERIOD_FINALIZED"]);
    const { result } = renderHook(() => useActionUnfinalizeForecastRm(), { wrapper: qcWrapper(qc) });

    await result.current.mutateAsync(period);

    await expectRecommendationReadsFetchedAgain(reads);
    await expectUnitBlockers(reads, []);
    reads.stop();
  });

  // The legacy General WO save and reset write `rm_work_orders`: the content, fingerprint, totals, and Sheet counts of
  // the unit (rm-forecast.service.ts:266-330, sign-off-content.shared.ts:83-98; T19 extension).
  test("a legacy WO save fetches the unit, history, Sheet list, and totals again", async () => {
    saveWorkOrderMock.mockReset();
    saveWorkOrderMock.mockResolvedValue({ status: "DRAFT", quantity: 50, id: 1, version: 1 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc);
    await reads.ready();
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper: qcWrapper(qc) });

    await result.current.save.mutateAsync({ item_id: "rm-a", month: 3, year: 2027, work_order_quantity: 50, expected_work_order_id: null, expected_version: 0 });

    await expectRecommendationReadsFetchedAgain(reads);
    reads.stop();
  });

  test("a legacy WO reset fetches the Recommendation reads again", async () => {
    resetWorkOrderMock.mockReset();
    resetWorkOrderMock.mockResolvedValue({ status: "DRAFT", quantity: 0, id: 1, version: 2 });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc);
    await reads.ready();
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper: qcWrapper(qc) });

    await result.current.reset.mutateAsync({ item_id: "rm-a", month: 3, year: 2027, work_order_id: 1, expected_version: 1 });

    await expectRecommendationReadsFetchedAgain(reads);
    reads.stop();
  });

  test("a failed legacy WO save fetches no Recommendation read again", async () => {
    saveWorkOrderMock.mockReset();
    saveWorkOrderMock.mockRejectedValue(new Error("Konflik"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc);
    await reads.ready();
    const { result } = renderHook(() => useActionForecastRmWorkOrder(), { wrapper: qcWrapper(qc) });

    await expect(result.current.save.mutateAsync({ item_id: "rm-a", month: 3, year: 2027, work_order_quantity: 50, expected_work_order_id: null, expected_version: 0 })).rejects.toThrow();

    expectRecommendationReadsNotFetchedAgain(reads);
    reads.stop();
  });

  test("a failed finalize fetches no Recommendation read again", async () => {
    finalizeMock.mockRejectedValue(new Error("Gagal"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(qc);
    await reads.ready();
    const { result } = renderHook(() => useActionFinalizeForecastRm(), { wrapper: qcWrapper(qc) });

    await expect(result.current.mutateAsync(period)).rejects.toThrow();

    expectRecommendationReadsNotFetchedAgain(reads);
    reads.stop();
  });
});
test("applies a complete filter draft in one navigation and retains period and sort", () => {
    navigateMock.mockClear();
    const { result } = renderHook(() => useApplyRmFilters(), { wrapper });
    result.current({ category_slugs: "glass", priority: "PRIORITY", status: undefined, work_order_review: undefined });
    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(navigateMock.mock.calls[0]![0].search({ page: 4, start_month: 9, sortOrder: "desc", status: "DRAFT" }))
      .toEqual({ page: 1, start_month: 9, sortOrder: "desc", category_slugs: "glass", priority: "PRIORITY", status: undefined, work_order_review: undefined });
});
