/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { useFormInventoryFG } from "@/features/inventory/fg/use.fg";
import * as service from "@/features/inventory/fg/fg.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";
vi.mock("@/features/inventory/fg/fg.service", () => ({ update: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
const change = { current: { id: "11111111-1111-4111-8111-111111111111", version: 2 }, next: null };
test.each([true, false])("update forecast invalidation requires change present: %s", async changed => {
    vi.mocked(service.update).mockResolvedValue(fgGroupingFixture());
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><Provider>{children}</Provider></QueryClientProvider>;
    const { result } = renderHook(() => useFormInventoryFG(), { wrapper });
    const body = { name: "Renamed", ...(changed ? { forecast_group_change: change } : {}) };
    await act(async () => { await result.current.update.mutateAsync({ slug: "fg-a", body }); });
    expect(service.update).toHaveBeenCalledWith("fg-a", body);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg"], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["master.fg"], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast"], type: "all" });
    const extra = invalidate.mock.calls.some(([options]) => options?.queryKey?.[0] === "forecast-others");
    expect(extra).toBe(changed);
    const rmFilter = invalidate.mock.calls.find(([options]) => Boolean(options?.predicate))?.[0]?.predicate;
    expect(Boolean(rmFilter)).toBe(changed);
});
test.each([400, 409])("failed grouping update %i does not invalidate caches", async status => {
    vi.mocked(service.update).mockRejectedValue(new ApiClientError(status, "Conflict"));
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><Provider>{children}</Provider></QueryClientProvider>;
    const { result } = renderHook(() => useFormInventoryFG(), { wrapper });
    await act(async () => { await expect(result.current.update.mutateAsync({ slug: "fg-a", body: { forecast_group_change: change } })).rejects.toThrow("Conflict"); });
    expect(invalidate).not.toHaveBeenCalled();
});
