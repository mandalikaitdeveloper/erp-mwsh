/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
vi.mock("@/features/inventory/rm/stock/stock.service", () => ({ adjust: vi.fn(async () => ({})) }));
import { useFormRMStockAdjust } from "@/features/inventory/rm/stock/use.stock";

describe("RM stock adjustment BOM refresh", () => {
  it("refreshes stock, recipe list and material allocations after adjustment", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useFormRMStockAdjust(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ rm_slug: "rm-a", location_slug: "warehouse", mode: "IN", qty: 0.25, reason: "Koreksi", idempotency_key: "11111111-1111-4111-8111-111111111111" }); });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const namespace of ["inventory.rm.stock", "forecast.recipes", "forecast.recipe.bom"]) expect(invalidate).toHaveBeenCalledWith({ queryKey: [namespace], type: "all" });
  });
});
