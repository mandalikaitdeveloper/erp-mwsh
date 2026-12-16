/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { routeTree } from "@/routeTree.gen";

// AC13 (BR10): the outlet item stock screens live under /outlet/stock/*; /outlet/item-stock is gone and has no redirect.
function routePaths(): string[] {
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: ["/"] }),
        context: { queryClient: new QueryClient(), store: createStore() },
    });
    return Object.keys(router.routesByPath);
}

describe("outlet stock routes after the move (AC13, BR10)", () => {
    it.each([
        "/outlet/stock",
        "/outlet/stock/$itemId",
        "/outlet/stock/condition/$slug",
        "/outlet/stock/transfer/new",
        "/outlet/stock/transfer/$slug",
        "/outlet/stock/transfer/$slug/edit",
        "/outlet/stock/sales-import/new",
        "/outlet/stock/sales-import/$slug",
    ])("has the route %s", (path) => {
        expect(routePaths()).toContain(path);
    });

    it("has no route under /outlet/item-stock and no redirect for it", () => {
        expect(routePaths().filter((path) => path.startsWith("/outlet/item-stock"))).toEqual([]);
    });
});
