import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);
afterEach(() => { apiFetchMock.mockReset(); apiFetchBlobMock.mockReset(); });

describe("recipeService", () => {
    it("list() GETs /forecast/recipe with searchParams", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await recipeService.list({ search: "abc", page: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe", { searchParams: { page: 1, recipe_state: undefined, search: "abc", sortBy: undefined, sortOrder: undefined, take: undefined } });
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
            searchParams: { page: 1, recipe_state: "all", search: "rm", sortBy: "updated_at", sortOrder: "desc", take: 50 },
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

    it("exports a scoped CSV without pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["csv"]));
        const query = { recipe_state: "with_recipe" as const, search: "fg", sortBy: "fg_code" as const, sortOrder: "asc" as const };
        await recipeService.exportCsv(query);
        expect(apiFetchBlobMock).toHaveBeenCalledWith("/forecast/recipe/export/csv", {
            searchParams: query,
            headers: { Accept: "text/csv" },
        });
    });

    it("parses the print report using the shared report schema", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            fg_code: "FG-A", fg_name: "FG A", fg_unit: null, description: null,
            rm_barcode: "0001", rm_name: "RM A", rm_unit: "kg", quantity: 1, use_size_calc: false,
        }] as never);
        const rows = await recipeService.exportRows({ recipe_state: "with_recipe", sortBy: "updated_at", sortOrder: "desc" });
        expect(rows[0]?.rm_barcode).toBe("0001");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/export/print", {
            searchParams: { recipe_state: "with_recipe", search: undefined, sortBy: "updated_at", sortOrder: "desc" },
        });
    });
});
