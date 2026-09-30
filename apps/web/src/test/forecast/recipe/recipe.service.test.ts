import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

describe("recipeService", () => {
    it("list() GETs /forecast/recipe with searchParams", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await recipeService.list({ search: "abc", page: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe", { searchParams: { page: 1, search: "abc", sortBy: undefined, sortOrder: undefined, take: undefined } });
    });

    it("detail() GETs /forecast/recipe/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await recipeService.detail("fg-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a");
    });

    it("materials() GETs the typed FG material lookup and parses its options", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [{ slug: "rm-a", name: "RM A", barcode: null }],
            total: 1,
            page: 1,
            take: 50,
            query: { search: "rm" },
        } as never);
        const result = await recipeService.materials({ search: "rm", page: 1, take: 50 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/lookup/materials", {
            searchParams: { page: 1, search: "rm", sortBy: "updated_at", sortOrder: "desc", take: 50 },
        });
        expect(result.items).toEqual([{ slug: "rm-a", name: "RM A", barcode: null }]);
    });

    it("upsert() PUTs /forecast/recipe/:slug with json body", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        const body = { items: [{ rm_slug: "rm-a", quantity: 1 }] };
        await recipeService.upsert("fg-a", body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a", { method: "PUT", json: body });
    });

    it("destroy() DELETEs /forecast/recipe/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await recipeService.destroy("fg-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a", { method: "DELETE" });
    });
});
