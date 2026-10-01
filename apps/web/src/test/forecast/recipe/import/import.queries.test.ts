import { describe, expect, it, vi } from "vitest";
import { QueryClient, skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
vi.mock("@/features/forecast/recipe/import/import.service", () => ({ getPreview: vi.fn(), getStatus: vi.fn() }));
import type { ResponseFGRecipeImportStatusDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { recipeImportQueries } from "@/features/forecast/recipe/import/import.queries";
const statusQuery = (state: "queued" | "active" | "completed" | "failed") => {
    const client = new QueryClient();
    const options = recipeImportQueries.status("id");
    const query = client.getQueryCache().build<ResponseFGRecipeImportStatusDTO, Error, ResponseFGRecipeImportStatusDTO, string[]>(client, { queryKey: options.queryKey, queryFn: options.queryFn });
    query.setData({ import_id: "id", state, progress: 0, attempts_made: 0, failed_reason: null,
        result: { import_id: "id", total_fg: 0, total_rows: 0, created: 0, replaced: 0, appended: 0, skipped_fg: 0, rows_applied: 0, rows_skipped: 0, groups: [], orphan_errors: [] } });
    return { query, interval: options.refetchInterval };
};
describe("recipe import query factory", () => {
    it.each([401, 403, 429])("stops polling after HTTP %s", status => {
        const { query, interval } = statusQuery("active");
        if (typeof interval !== "function") throw new Error("Expected polling callback");
        query.setState({ error: new ApiClientError(status, "Rejected") });
        expect(interval(query)).toBe(false);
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
        for (const state of ["queued", "active", "completed", "failed"] as const) {
            const { query, interval } = statusQuery(state);
            if (typeof interval !== "function") throw new Error("Expected polling callback");
            expect(interval(query)).toBe(state === "queued" || state === "active" ? 1000 : false);
        }
    });
});
