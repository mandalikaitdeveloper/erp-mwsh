/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
vi.mock("@/features/forecast/recipe/materials/materials.service", () => ({ detail: vi.fn() }));
import * as materialService from "@/features/forecast/recipe/materials/materials.service";
import { useRecipeMaterial } from "@/features/forecast/recipe/materials/use.materials";

describe("material BOM hook", () => {
  it("cannot fetch an absent slug, including manual refetch", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useRecipeMaterial("", { start_month: 10, start_year: 2026, horizon: 1 }), { wrapper });
    await act(async () => { await result.current.refetch(); });
    expect(materialService.detail).not.toHaveBeenCalled();
  });
  it("uses the selected period with the factory transport", async () => {
    vi.mocked(materialService.detail).mockResolvedValueOnce({} as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const period = { start_month: 12, start_year: 2026, horizon: 2 };
    const { result } = renderHook(() => useRecipeMaterial("rm-a", period), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(materialService.detail).toHaveBeenCalledWith("rm-a", period);
  });
});
