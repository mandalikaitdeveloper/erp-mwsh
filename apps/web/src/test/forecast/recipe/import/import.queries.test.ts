import { describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
vi.mock("@/features/forecast/recipe/import/import.service", () => ({ getPreview: vi.fn(), getStatus: vi.fn() }));
import { recipeImportQueries } from "@/features/forecast/recipe/import/import.queries";
describe("recipe import query factory", () => {
    it.each([401, 403, 429])("stops polling after HTTP %s", status => {
        const interval = recipeImportQueries.status("id").refetchInterval;
        if (typeof interval !== "function") throw new Error("Expected polling callback");
        expect(interval({ state: { data: { state: "active" }, error: new ApiClientError(status, "Rejected") } } as never)).toBe(false);
    });
    it("gates empty IDs with skipToken", () => {
        expect(recipeImportQueries.preview("").queryFn).toBe(skipToken);
        expect(recipeImportQueries.status("").queryFn).toBe(skipToken);
    });
    it("keeps lifecycle keys separate", () => {
        expect(recipeImportQueries.preview("id").queryKey).toEqual(["forecast.recipe.import", "preview", "id"]);
        expect(recipeImportQueries.status("id").queryKey).toEqual(["forecast.recipe.import", "status", "id"]);
    });
    it("polls queued and active jobs and stops at terminal states", () => {
        const interval = recipeImportQueries.status("id").refetchInterval;
        if (typeof interval !== "function") throw new Error("Expected polling callback");
        for (const state of ["queued", "active", "completed", "failed"]) {
            expect(interval({ state: { data: { state } } } as never)).toBe(state === "queued" || state === "active" ? 1000 : false);
        }
    });
});
