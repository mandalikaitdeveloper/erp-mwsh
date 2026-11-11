/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryFGDTO } from "@erp/shared/inventory/fg/fg.schema";

const router = vi.hoisted(() => ({ search: {} as QueryFGDTO }));
vi.mock("@tanstack/react-router", () => ({
    useSearch: () => router.search,
    useNavigate: () => navigate,
}));
const navigate = vi.fn(({ search }: { search: (prev: QueryFGDTO) => QueryFGDTO }) => {
    router.search = search(router.search);
});
import { useInventoryFGTableState } from "@/features/inventory/fg/use.fg";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";

beforeEach(() => {
    router.search = { category_slug: "parfum", size: 50, gender: "MEN", status: "ACTIVE", search: "rose", take: 25, page: 3 };
    navigate.mockClear();
});
afterEach(cleanup);

describe("FG URL filter state", () => {
    it("includes category slug and actual size in the query and cache identity", () => {
        const { result } = renderHook(useInventoryFGTableState);
        expect(result.current.queryParams).toMatchObject({ category_slug: "parfum", size: 50 });
        expect(inventoryFgQueries.list(result.current.queryParams).queryKey).toEqual(["inventory.fg", result.current.queryParams]);
        expect(inventoryFgQueries.list({ ...result.current.queryParams, size: 100 }).queryKey).not.toEqual(inventoryFgQueries.list(result.current.queryParams).queryKey);
    });
    it("preserves both filters after pagination, sorting, search, and reload", () => {
        const first = renderHook(useInventoryFGTableState);
        act(() => first.result.current.setPage(4));
        act(() => first.result.current.onSort("name"));
        act(() => first.result.current.patch({ search: "jasmine", page: 1 }));
        first.rerender();
        expect(first.result.current.queryParams).toMatchObject({ category_slug: "parfum", size: 50, search: "jasmine", page: 1 });
        first.unmount();
        const reloaded = renderHook(useInventoryFGTableState);
        expect(reloaded.result.current.queryParams).toMatchObject({ category_slug: "parfum", size: 50, search: "jasmine" });
    });
    it("switches views through the existing URL filters and returns to page one", () => {
        const { result, rerender } = renderHook(useInventoryFGTableState);
        act(() => result.current.setView("discontinued"));
        rerender();
        expect(result.current.view).toBe("discontinued");
        expect(result.current.queryParams).toMatchObject({ status: "DISCONTINUE", trash: undefined, page: 1 });

        act(() => result.current.setView("trash"));
        rerender();
        expect(result.current.view).toBe("trash");
        expect(result.current.queryParams).toMatchObject({ status: undefined, trash: true, category_slug: "parfum" });

        act(() => result.current.setView("products"));
        rerender();
        expect(result.current.view).toBe("products");
        expect(result.current.queryParams).toMatchObject({ status: undefined, trash: undefined, exclude_status: "DISCONTINUE" });
    });
    it("resets filters within the discontinued view", () => {
        router.search.status = "DISCONTINUE";
        const { result, rerender } = renderHook(useInventoryFGTableState);
        act(() => result.current.resetFilters());
        rerender();
        expect(result.current.view).toBe("discontinued");
        expect(result.current.queryParams).toMatchObject({ status: "DISCONTINUE", gender: undefined, search: undefined, page: 1 });
    });
    it("resets all four filters and returns to page one", () => {
        const { result, rerender } = renderHook(useInventoryFGTableState);
        act(() => result.current.resetFilters());
        rerender();
        expect(result.current.queryParams).toMatchObject({ category_slug: undefined, size: undefined, gender: undefined, status: undefined, page: 1 });
        expect(router.search.category_slug).toBeUndefined();
        expect(router.search.size).toBeUndefined();
    });
});
