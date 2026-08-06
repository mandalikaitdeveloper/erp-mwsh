/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const runMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: vi.fn(),
}));
vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionRunForecastRm } from "@/features/forecast/rm/use.rm";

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