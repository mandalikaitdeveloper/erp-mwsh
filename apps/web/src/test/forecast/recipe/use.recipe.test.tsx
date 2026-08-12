/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    upsert: vi.fn(),
    destroy: vi.fn(),
}));

import { useRecipe, useRecipeDetail } from "@/features/forecast/recipe/use.recipe";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

const listMock = vi.mocked(recipeService.list);
const detailMock = vi.mocked(recipeService.detail);

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useRecipe", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        listMock.mockResolvedValue({ items: [{ fg_slug: "fg-a" }], total: 1, page: 1, take: 25, query: {} } as never);
        detailMock.mockResolvedValue({ fg_slug: "fg-a", item_count: 0 } as never);
    });

    it("with params only: fetches list, skips detail", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("with fgSlug only: fetches detail, skips list", async () => {
        const { result } = renderHook(() => useRecipe(undefined, "fg-a"), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(listMock).not.toHaveBeenCalled();
    });

    it("regression: manual refetch() with only params set never calls detail queryFn", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        vi.clearAllMocks();
        await result.current.refetch();
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("exposes a dedicated detail hook for frontend-dev-flow READ split", async () => {
        const { result } = renderHook(() => useRecipeDetail("fg-a"), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.data?.fg_slug).toBe("fg-a");
        expect(detailMock).toHaveBeenCalledWith("fg-a");
        expect(listMock).not.toHaveBeenCalled();
    });
});
