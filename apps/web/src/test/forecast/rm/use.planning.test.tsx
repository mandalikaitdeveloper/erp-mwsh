/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const service = vi.hoisted(() => ({ setHorizon: vi.fn(), saveOverride: vi.fn(), resetOverride: vi.fn(), setVisibility: vi.fn() }));
const notices = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/features/forecast/rm/planning.service", () => service);
vi.mock("@/shared/store", () => ({ notificationAtom: "notification", errorAtom: "error" }));
vi.mock("jotai", () => ({ useSetAtom: (atom: string) => atom === "notification" ? notices.success : notices.error }));
import { useActionRmPlanningHorizon, useFormRmPlanningOverride, useActionRmPlanningReset, useActionRmPlanningVisibility } from "@/features/forecast/rm/use.planning";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";

const ITEM_ID = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const keys = [["forecast-rm", "list"], ["forecast-rm", "workorders"], ["forecast-rm", "run", "job"], candidatesKeys.list("LOCAL", { month: 12, year: 2026 })];
  keys.forEach(key => client.setQueryData(key, {}));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, keys, wrapper };
}

describe("planning mutations", () => {
  beforeEach(() => { vi.clearAllMocks(); Object.values(service).forEach(mock => mock.mockResolvedValue({ message: "Tersimpan", count: 1 })); });

  test("zero override is preserved and refreshes RM/Purchase excluding run jobs", async () => {
    const { wrapper, client, keys } = setup();
    const { result } = renderHook(useFormRmPlanningOverride, { wrapper });
    const body = { item_id: ITEM_ID, month: 12, year: 2026, quantity: 0 };
    await act(() => result.current.mutateAsync(body));
    expect(service.saveOverride).toHaveBeenCalledWith(body);
    expect(keys.map(key => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, false, true]);
    expect(notices.success).toHaveBeenCalledOnce();
  });

  test("visibility refreshes planning without changing Purchase coverage cache", async () => {
    const { wrapper, client, keys } = setup();
    const { result } = renderHook(useActionRmPlanningVisibility, { wrapper });
    await act(() => result.current.mutateAsync({ item_ids: [ITEM_ID], month: 12, year: 2026, hidden: true }));
    expect(keys.map(key => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, false, false]);
  });

  test("failed write reports error without success or invalidating data", async () => {
    const { wrapper, client, keys } = setup();
    service.saveOverride.mockRejectedValue(new ApiClientError(409, "Periode sudah di-finalize"));
    const { result } = renderHook(useFormRmPlanningOverride, { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ item_id: ITEM_ID, month: 12, year: 2026, quantity: 10 })).rejects.toThrow("finalize");
    });
    expect(notices.success).not.toHaveBeenCalled();
    expect(notices.error).toHaveBeenCalledWith({ message: "Periode sudah di-finalize" });
    expect(keys.map(key => client.getQueryState(key)?.isInvalidated)).toEqual([false, false, false, false]);
  });

  test("horizon and reset invoke only their designated services", async () => {
    const { wrapper } = setup();
    const horizon = renderHook(useActionRmPlanningHorizon, { wrapper });
    const reset = renderHook(useActionRmPlanningReset, { wrapper });
    await act(() => horizon.result.current.mutateAsync({ item_ids: [ITEM_ID], total_need_horizon: 2 }));
    await act(() => reset.result.current.mutateAsync({ item_id: ITEM_ID, month: 12, year: 2026 }));
    expect(service.setHorizon).toHaveBeenCalledWith({ item_ids: [ITEM_ID], total_need_horizon: 2 });
    expect(service.resetOverride).toHaveBeenCalledWith(ITEM_ID, { month: 12, year: 2026 });
    expect(service.saveOverride).not.toHaveBeenCalled();
  });
});
