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

import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { useActionRunForecastRm, useForecastRmRunStatus } from "@/features/forecast/rm/use.rm";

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