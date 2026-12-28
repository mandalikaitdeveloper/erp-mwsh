// @vitest-environment jsdom
import type { AnyRoute } from "@tanstack/react-router";
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as LocalOpenRoute } from "@/app/(application)/purchase/po/local/index";
import { Route as LocalDraftRoute } from "@/app/(application)/purchase/draft/local/index";
import { purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";

// The router writes defaults into the URL but never removes a key that `validateSearch` drops,
// so the list route strips `page` and `take` with a search middleware (infinite list, FD04).
function makeRouter(entry: string) {
    const root = createRootRoute();
    // The real search options of the route, mounted on a small tree; route typing is not under test.
    const route = (options: object) => createRoute({ getParentRoute: () => root, ...options } as never) as unknown as AnyRoute;
    const legacy = (path: string, beforeLoad: unknown) => route({ path, beforeLoad, validateSearch: (search: Record<string, unknown>) => search });
    const tree = root.addChildren([
        route({ path: "/purchase/po", validateSearch: PurchaseOrderListRoute.options.validateSearch, search: PurchaseOrderListRoute.options.search }),
        legacy("/purchase/po/local", LocalOpenRoute.options.beforeLoad),
        legacy("/purchase/draft/local", LocalDraftRoute.options.beforeLoad),
    ]);
    return createRouter({ routeTree: tree, history: createMemoryHistory({ initialEntries: [entry] }) });
}

/** What the router `Transitioner` writes to the address bar after a load. */
function canonicalSearch(router: ReturnType<typeof makeRouter>): Record<string, unknown> {
    router.updateLatestLocation();
    return router.buildLocation({
        to: router.latestLocation.pathname, search: true, params: true, hash: true, state: true, _includeValidateSearch: true,
    } as never).search as Record<string, unknown>;
}

describe("PO list URL carries no page or take", () => {
    it("a direct load with stale page and take opens the list without them", async () => {
        const router = makeRouter("/purchase/po?page=2&take=500&scope=all");
        await router.load();
        const search = canonicalSearch(router);
        expect(search).toMatchObject({ scope: "all" });
        expect(search).not.toHaveProperty("page");
        expect(search).not.toHaveProperty("take");
    });

    it("a plain load keeps the sort defaults and adds no page or take", async () => {
        const router = makeRouter("/purchase/po?scope=all&category=LOCAL");
        await router.load();
        const search = canonicalSearch(router);
        expect(search).toMatchObject({ scope: "all", category: "LOCAL", sort_by: "created_at", sort_order: "desc" });
        expect(search).not.toHaveProperty("page");
        expect(search).not.toHaveProperty("take");
    });

    // AC21: an old link `scope=all` opens the tab "Ordered"; the URL needs no rewrite for the tab to follow it.
    it.each([
        ["/purchase/po?scope=all", "ordered"],
        ["/purchase/po?scope=open", "ordered"],
        ["/purchase/po?scope=lifecycle", "ordered"],
        ["/purchase/po?status=RECEIVED", "ordered"],
        ["/purchase/po?status=DRAFT", "draft"],
        ["/purchase/po?scope=draft", "draft"],
        ["/purchase/po?tab=revision", "revision"],
        ["/purchase/po?wo_month=1&wo_year=2027", "draft"],
    ])("the old link %s opens the tab %s", async (entry, tab) => {
        const router = makeRouter(entry);
        await router.load();
        const search = canonicalSearch(router);
        expect(purchaseOrderListTab(search)).toBe(tab);
        expect(search).not.toHaveProperty("wo_month");
        expect(search).not.toHaveProperty("wo_year");
    });

    it.each(["/purchase/po/local", "/purchase/draft/local"])("the old route %s redirects to the list without page or take", async (path) => {
        const router = makeRouter(`${path}?page=1&take=100&sort_by=created_at&sort_order=desc`);
        await router.load();
        expect(router.state.location.pathname).toBe("/purchase/po");
        expect(router.state.location.search).toMatchObject({ category: "LOCAL", sort_by: "created_at" });
        expect(router.state.location.search).not.toHaveProperty("page");
        expect(router.state.location.search).not.toHaveProperty("take");
        expect(router.state.location.href).not.toMatch(/[?&](page|take)=/);
    });
});
