/** @vitest-environment jsdom */
import { describe, test, expect, vi } from "vitest";
import { visibleSteps } from "@/features/inventory/fg/builder/use.fg-builder";

const none = { has_recipe: false, create_paired_rm: false, items: [] };

describe("visibleSteps", () => {
  test("authorized forecast step appears before review after materials", () => {
    expect(visibleSteps({ ...none, can_forecast: true, create_paired_rm: true }))
      .toEqual(["product", "recipe", "materials", "forecast", "review"]);
  });
  test("plain FG shows only product and review", () => {
    expect(visibleSteps(none)).toEqual(["product", "review"]);
  });

  test("has_recipe opens the recipe step", () => {
    expect(visibleSteps({ ...none, has_recipe: true })).toEqual(["product", "recipe", "review"]);
  });

  test("pairing opens both recipe and materials", () => {
    expect(visibleSteps({ ...none, create_paired_rm: true }))
      .toEqual(["product", "recipe", "materials", "review"]);
  });

  test("a NEW item opens the materials step", () => {
    expect(visibleSteps({ has_recipe: true, create_paired_rm: false, items: [{ mode: "NEW" }] }))
      .toEqual(["product", "recipe", "materials", "review"]);
  });

  test("only EXISTING items keep the materials step hidden", () => {
    expect(visibleSteps({ has_recipe: true, create_paired_rm: false, items: [{ mode: "EXISTING" }] }))
      .toEqual(["product", "recipe", "review"]);
  });
});

import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/fg/builder/builder.service", () => ({
  create: vi.fn(),
}));
import * as builderService from "@/features/inventory/fg/builder/builder.service";
import { useFormFGBuilder } from "@/features/inventory/fg/builder/use.fg-builder";

const createMock = vi.mocked(builderService.create);

function makeWrapper() {
  const store = createStore();
  const qc = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <JotaiProvider store={store}>{children}</JotaiProvider>
    </QueryClientProvider>
  );
  return { store, qc, wrapper };
}

describe("useFormFGBuilder invalidation", () => {
  test("invalidates all four cache keys on success", async () => {
    const { qc, wrapper } = makeWrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    createMock.mockResolvedValueOnce({
      fg: {} as any,
      paired_rm_slug: null,
      recipe_item_count: 0,
      created_rm_slugs: [],
      created_supplier_slugs: [],
    });

    const { result } = renderHook(() => useFormFGBuilder(), { wrapper });

    await act(async () => {
      await result.current.create.mutateAsync({
        fg: { code: "1", name: "1", size: 1, gender: "UNISEX", status: "ACTIVE", unit: "PCS" },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["inventory.fg"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["inventory.rm"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast.recipes"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["suppliers"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast-others"], type: "all" });
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ predicate: expect.any(Function), type: "all" }));
  });
});
