// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRecipeReportRequest } from "@/features/forecast/recipe/use.recipe-report";
describe("recipe report snapshots", () => {
    it("recipe strips pagination and retains effective tab/period/sort and off-page selection", () => {
        const body = buildRecipeReportRequest({ page: 2, take: 25, recipe_state: "with_recipe", search: "rose", start_year: 2026, start_month: 10, horizon: 4, sortOrder: "asc" }, "SELECTED", ["a", "b"]);
        expect(body).toMatchObject({ scope: "SELECTED", selected_ids: ["a", "b"], query: { recipe_state: "with_recipe", start_year: 2026, start_month: 10, horizon: 4, sortOrder: "asc" } });
        expect(body.query).not.toHaveProperty("page");
        expect(buildRecipeReportRequest({}, "ALL", ["a"])).not.toHaveProperty("selected_ids");
    });


});

import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { useRecipeReport } from "@/features/forecast/recipe/use.recipe-report";
import * as recipeService from "@/features/forecast/recipe/recipe.service";
vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn(), printTableReport: vi.fn() }));
afterEach(() => vi.restoreAllMocks());
function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    return <Provider><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
describe("recipe report actions", () => {
    it("recipe retains off-page IDs across paging/sort, exports them, clears all and resets effective filter", async () => {
        const csv = vi.spyOn(recipeService, "exportReportCsv").mockResolvedValue(new Blob(["csv"]));
        const { result, rerender } = renderHook(({ page, search }) => useRecipeReport({ page, take: 25, search }, "with_recipe"), { initialProps: { page: 1, search: "" }, wrapper });
        act(() => result.current.onRowSelectionChange({ a: true }));
        rerender({ page: 2, search: "" });
        act(() => result.current.onRowSelectionChange(previous => ({ ...previous, b: true })));
        expect(result.current.selectedCount).toBe(2);
        await act(async () => { await result.current.exportCsv("SELECTED"); });
        expect(csv.mock.calls[0][0]).toMatchObject({ scope: "SELECTED", selected_ids: ["a", "b"] });
        expect(csv.mock.calls[0][0].query).not.toHaveProperty("page");
        act(() => result.current.clearSelection());
        expect(result.current.selectedCount).toBe(0);
        act(() => result.current.onRowSelectionChange({ a: true }));
        rerender({ page: 2, search: "new" });
        expect(result.current.selectedCount).toBe(0);
    });


});
