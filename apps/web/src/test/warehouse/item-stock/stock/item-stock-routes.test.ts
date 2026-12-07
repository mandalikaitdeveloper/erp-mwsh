/** @vitest-environment jsdom */
import type { SearchSchemaInput } from "@tanstack/react-router";
import { createMemoryHistory, createRouter, isRedirect } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as FgRoute } from "@/app/(application)/warehouse/item-stock/fg/index";
import { Route as RmRoute } from "@/app/(application)/warehouse/item-stock/rm/index";
import { Route as FgCardRoute } from "@/app/(application)/warehouse/item-stock/fg/$itemId/kartu-stok";
import { Route as RmCardRoute } from "@/app/(application)/warehouse/item-stock/rm/$itemId/kartu-stok";
import * as cardService from "@/features/warehouse/item-stock/card/card.service";
import { itemStockCardQueries } from "@/features/warehouse/item-stock/card/card.queries";
import type { ResponseItemStockCardDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

// The Kartu Stok loader reads through the card service. The real query factory and the real route run on top of it.
vi.mock("@/features/warehouse/item-stock/card/card.service", () => ({ card: vi.fn() }));

// The router tests load the real route tree. The shell guard gets its user from the store, so /me is mocked.
let meUser: AuthUser;
vi.mock("@/features/auth/auth.queries", () => ({
    authQueries: { me: (token: string) => ({ queryKey: ["auth", "me", token], queryFn: () => Promise.resolve({ account: meUser }) }) },
}));
vi.mock("@/features/auth/auth.service", () => ({
    refresh: vi.fn(() => Promise.reject(new ApiClientError(401, "No session"))),
    logout: vi.fn(() => Promise.resolve()),
}));

import { routeTree } from "@/routeTree.gen";

type ItemStockRoute = typeof FgRoute | typeof RmRoute | typeof FgCardRoute | typeof RmCardRoute;

const ROUTES: ReadonlyArray<readonly [string, ItemStockRoute, PermissionKey, PermissionKey]> = [
    ["FG", FgRoute, PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockRmRead],
    ["RM", RmRoute, PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockFgRead],
];

function userWith(permissions: PermissionKey[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

beforeEach(() => {
    meUser = userWith([]);
});

/** The validateSearch of a route with a raw URL search. The router passes numbers as parsed JSON. */
function validateSearchOf(route: ItemStockRoute, raw: Record<string, unknown>): Record<string, unknown> {
    const validate = route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the item stock validateSearch function");
    return validate(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
}

describe.each(ROUTES)("%s item stock route validateSearch (FD04)", (_label, route) => {
    it("keeps every valid key of the URL", () => {
        const search = validateSearchOf(route, {
            search: "GOR",
            period_month: "2026-11",
            period_month_to: "2026-12",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            tab: "ringkasan",
            page: 2,
            take: 50,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(search).toMatchObject({
            search: "GOR",
            period_month: "2026-11",
            period_month_to: "2026-12",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            tab: "ringkasan",
            page: 2,
            take: 50,
            sortBy: "total_qty",
            sortOrder: "desc",
        });
    });

    it("falls back to the default of each invalid key and keeps its valid siblings", () => {
        const search = validateSearchOf(route, {
            search: "GOR",
            period_month: "2026-13",
            tab: "arsip",
            page: "abc",
            take: 501,
            stock_condition: "XYZ",
        });

        expect(search).toMatchObject({ search: "GOR", tab: "daftar", page: 1, take: 25 });
        expect(search.period_month).toBeUndefined();
        expect(search.stock_condition).toBeUndefined();
    });

    it("reads a number-like search text as text, so ?search=30 gives \"30\"", () => {
        expect(validateSearchOf(route, { search: 30 })).toMatchObject({ search: "30" });
    });

    it("reads a digit-only location slug as text", () => {
        expect(validateSearchOf(route, { location_slug: 123 })).toMatchObject({ location_slug: "123" });
    });

    it("drops a Ringkasan end month before the start month and keeps the start month", () => {
        const search = validateSearchOf(route, { tab: "ringkasan", period_month: "2026-11", period_month_to: "2026-10" });

        expect(search).toMatchObject({ period_month: "2026-11" });
        expect(search.period_month_to).toBeUndefined();
    });

    it("drops a Ringkasan range of 13 months and keeps the start month", () => {
        const search = validateSearchOf(route, { tab: "ringkasan", period_month: "2026-01", period_month_to: "2027-01" });

        expect(search).toMatchObject({ period_month: "2026-01" });
        expect(search.period_month_to).toBeUndefined();
    });

    it("keeps a Ringkasan range of exactly 12 months", () => {
        expect(validateSearchOf(route, { period_month: "2026-01", period_month_to: "2026-12" })).toMatchObject({ period_month_to: "2026-12" });
    });

    it("drops a huge Ringkasan range, so no column count grows past the maximum", () => {
        const search = validateSearchOf(route, { tab: "ringkasan", period_month: "2026-01", period_month_to: "9999-12" });

        expect(search.period_month_to).toBeUndefined();
    });

    it("drops a key that the route does not know", () => {
        const search = validateSearchOf(route, { foo: "bar", search: "GOR" });

        expect(search).not.toHaveProperty("foo");
        expect(search).toMatchObject({ search: "GOR" });
    });
});

// Returns the redirect options when the guard redirects, or `null` when it passes.
function redirectOf(run: () => void): { to?: string; search?: unknown; replace?: boolean } | null {
    try {
        run();
    } catch (error) {
        if (isRedirect(error)) return error.options;
        throw error;
    }
    return null;
}

/** Calls the guard of a route as the router does. The guard reads only the store from the context. */
function runBeforeLoad(route: ItemStockRoute, store: ReturnType<typeof createStore>): void {
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Expected the item stock beforeLoad function");
    // reason: the router passes a full context; the guard reads only the store, so the other fields are left out.
    beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}

describe.each(ROUTES)("%s item stock route guard (FQ04)", (_label, route, ownKey, otherKey) => {
    it("does not throw while no user is loaded, so the bootstrap race does not redirect", () => {
        expect(() => runBeforeLoad(route, createStore())).not.toThrow();
    });

    it("redirects a user without any item stock read key", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([]));
        expect(redirectOf(() => runBeforeLoad(route, store))).toMatchObject({ to: "/" });
    });

    it("redirects a user who holds only the read key of the other type", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([otherKey]));
        expect(redirectOf(() => runBeforeLoad(route, store))).toMatchObject({ to: "/" });
    });

    it("passes a user with the read key of this type", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([ownKey]));
        expect(() => runBeforeLoad(route, store)).not.toThrow();
    });
});

/** Loads the real route tree at the URL. The signed-in user holds both item stock read keys. */
async function loadItemStockAt(url: string) {
    const account = userWith([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockRmRead]);
    meUser = account;
    const store = createStore();
    store.set(accessTokenAtom, "session-token");
    store.set(currentUserAtom, account);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient, store },
    });
    await router.load();
    return router.state.matches.at(-1);
}

describe("item stock route search through the router (FD04)", () => {
    it("reads a number-like search as text and keeps the valid keys of the URL", async () => {
        const leaf = await loadItemStockAt("/warehouse/item-stock/fg?search=30&period_month=2026-11&page=abc");

        expect(leaf?.routeId).toBe("/(application)/warehouse/item-stock/fg/");
        expect(leaf?.search).toMatchObject({ search: "30", period_month: "2026-11", page: 1 });
    });

    it("does not let an invalid raw value of a known key reach the search through the parent route", async () => {
        const leaf = await loadItemStockAt("/warehouse/item-stock/rm?period_month=2026-13&stock_condition=XYZ&tab=arsip");

        expect(leaf?.routeId).toBe("/(application)/warehouse/item-stock/rm/");
        expect(leaf?.search).toMatchObject({ tab: "daftar" });
        expect((leaf?.search as Record<string, unknown>).period_month).toBeUndefined();
        expect((leaf?.search as Record<string, unknown>).stock_condition).toBeUndefined();
    });
});

// ─── Kartu Stok routes (T15) ──────────────────────────────────────────────────────────────────────────────────────

const CARD_ITEM_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";

const CARD_ROUTES: ReadonlyArray<readonly [string, ItemStockRoute, PermissionKey, PermissionKey]> = [
    ["FG", FgCardRoute, PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockRmRead],
    ["RM", RmCardRoute, PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockFgRead],
];

describe.each(CARD_ROUTES)("%s Kartu Stok route validateSearch (FD04)", (_label, route) => {
    it("keeps every valid key of the URL", () => {
        const search = validateSearchOf(route, {
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            period_month: "2026-11",
            period_month_to: "2026-12",
            page: 2,
            take: 50,
        });

        expect(search).toMatchObject({
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            period_month: "2026-11",
            period_month_to: "2026-12",
            page: 2,
            take: 50,
        });
    });

    it("gives an empty URL the condition GOOD, page 1, and 25 rows, with no Warehouse and no month (BR16, BR17)", () => {
        const search = validateSearchOf(route, {});

        expect(search).toMatchObject({ stock_condition: "GOOD", page: 1, take: 25 });
        expect(search.location_slug).toBeUndefined();
        expect(search.period_month).toBeUndefined();
        expect(search.period_month_to).toBeUndefined();
    });

    it("falls back to the default of each invalid key and keeps its valid siblings", () => {
        const search = validateSearchOf(route, { location_slug: "gfg-sby", stock_condition: "XYZ", page: "abc", take: 501, period_month: "2026-13" });

        expect(search).toMatchObject({ location_slug: "gfg-sby", stock_condition: "GOOD", page: 1, take: 25 });
        expect(search.period_month).toBeUndefined();
    });

    it("reads a digit-only Warehouse slug as text", () => {
        expect(validateSearchOf(route, { location_slug: 123 })).toMatchObject({ location_slug: "123" });
    });

    it("drops an end month of a range over 12 months and keeps the start month (AC21)", () => {
        const search = validateSearchOf(route, { period_month: "2026-01", period_month_to: "2027-01" });

        expect(search).toMatchObject({ period_month: "2026-01" });
        expect(search.period_month_to).toBeUndefined();
    });

    it("keeps a range of exactly 12 months", () => {
        expect(validateSearchOf(route, { period_month: "2026-01", period_month_to: "2026-12" })).toMatchObject({ period_month_to: "2026-12" });
    });

    it("drops a key that the route does not know, such as the Daftar keys", () => {
        const search = validateSearchOf(route, { foo: "bar", tab: "ringkasan", search: "GOR", stock_condition: "GOOD" });

        expect(search).not.toHaveProperty("foo");
        expect(search.tab).toBeUndefined();
        expect(search.search).toBeUndefined();
        expect(search).toMatchObject({ stock_condition: "GOOD" });
    });
});

describe.each(CARD_ROUTES)("%s Kartu Stok route guard (BR18, FQ04)", (_label, route, ownKey, otherKey) => {
    it("does not throw while no user is loaded, so the bootstrap race does not redirect", () => {
        expect(() => runBeforeLoad(route, createStore())).not.toThrow();
    });

    it("redirects a user without any item stock read key", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([]));
        expect(redirectOf(() => runBeforeLoad(route, store))).toMatchObject({ to: "/" });
    });

    it("redirects a user who holds only the read key of the other type", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([otherKey]));
        expect(redirectOf(() => runBeforeLoad(route, store))).toMatchObject({ to: "/" });
    });

    it("redirects a Warehouse staff user who holds only the Warehouse stock key", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([PERMISSIONS.warehouse.stockRead]));
        expect(redirectOf(() => runBeforeLoad(route, store))).toMatchObject({ to: "/" });
    });

    it("passes a user with the read key of this type, with no Warehouse key", () => {
        const store = createStore();
        store.set(currentUserAtom, userWith([ownKey]));
        expect(() => runBeforeLoad(route, store)).not.toThrow();
    });
});

function cardAnswerOf(): ResponseItemStockCardDTO {
    return {
        item: { id: CARD_ITEM_ID, sku: "GOR-30", name: "GORGEOUS 30ML" },
        locations: [{ slug: "gfg-sby", name: "Gudang Surabaya" }],
        location: { slug: "gfg-sby", name: "Gudang Surabaya" },
        stock_condition: "GOOD",
        period_month: "2026-11",
        period_month_to: "2026-12",
        summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 },
        items: [],
        total: 0,
        page: 1,
        take: 25,
    };
}

/** Loads the real route tree at the URL and returns the router, the leaf match, and the query client. */
async function loadCardAt(url: string) {
    const account = userWith([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockRmRead]);
    meUser = account;
    const store = createStore();
    store.set(accessTokenAtom, "session-token");
    store.set(currentUserAtom, account);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient, store },
    });
    await router.load();
    return { router, leaf: router.state.matches.at(-1), queryClient };
}

describe("Kartu Stok route through the router (FD04, FR01)", () => {
    const FG_URL = `/warehouse/item-stock/fg/${CARD_ITEM_ID}/kartu-stok?location_slug=gfg-sby&period_month=2026-11&period_month_to=2026-12`;
    const FG_QUERY = { location_slug: "gfg-sby", stock_condition: "GOOD", period_month: "2026-11", period_month_to: "2026-12", page: 1, take: 25 } as const;

    beforeEach(() => {
        vi.mocked(cardService.card).mockReset();
        vi.mocked(cardService.card).mockResolvedValue(cardAnswerOf());
    });

    it("matches the FG route with the item id as a param and the validated search", async () => {
        const { leaf } = await loadCardAt(FG_URL);

        expect(leaf?.routeId).toBe("/(application)/warehouse/item-stock/fg/$itemId/kartu-stok");
        expect(leaf?.params).toEqual({ itemId: CARD_ITEM_ID });
        expect(leaf?.search).toMatchObject({ location_slug: "gfg-sby", period_month: "2026-11", period_month_to: "2026-12", stock_condition: "GOOD", page: 1 });
    });

    it("matches the RM route for an RM item", async () => {
        const { leaf } = await loadCardAt(`/warehouse/item-stock/rm/${CARD_ITEM_ID}/kartu-stok`);

        expect(leaf?.routeId).toBe("/(application)/warehouse/item-stock/rm/$itemId/kartu-stok");
    });

    // The loader starts the card without a wait, so the cache fills after the route loaded.
    it("starts the Kartu Stok of the URL in the loader, with both months, through the query factory", async () => {
        const { queryClient } = await loadCardAt(FG_URL);

        await vi.waitFor(() => expect(queryClient.getQueryData(itemStockCardQueries.card("u1", "fg", CARD_ITEM_ID, FG_QUERY).queryKey)).toEqual(cardAnswerOf()));
        expect(vi.mocked(cardService.card).mock.calls).toEqual([["fg", CARD_ITEM_ID, FG_QUERY]]);
    });

    it("starts the RM type for the RM route", async () => {
        await loadCardAt(`/warehouse/item-stock/rm/${CARD_ITEM_ID}/kartu-stok?location_slug=grm-prd&period_month=2026-11&period_month_to=2026-11`);

        await vi.waitFor(() => expect(vi.mocked(cardService.card).mock.calls.map((call) => call[0])).toEqual(["rm"]));
    });

    it("does not fail the route when the prefetch fails, so the page can show the 404 states", async () => {
        vi.mocked(cardService.card).mockRejectedValue(new ApiClientError(404, "Gudang tidak ditemukan", { success: false, code: "STOCK_LOCATION_NOT_FOUND" }));

        const { leaf } = await loadCardAt(FG_URL);

        expect(leaf?.routeId).toBe("/(application)/warehouse/item-stock/fg/$itemId/kartu-stok");
        expect(leaf?.status).toBe("success");
    });

    it("skips the prefetch while no user is loaded", async () => {
        const loader = FgCardRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the Kartu Stok loader function");
        // reason: the router passes a full loader context; the loader reads only these fields.
        await loader({ context: { store: createStore(), queryClient: new QueryClient() }, deps: { search: validateSearchOf(FgCardRoute, {}) }, params: { itemId: CARD_ITEM_ID } } as never);

        expect(cardService.card).not.toHaveBeenCalled();
    });

    it("builds the typed link of a Kartu Stok from the item id and the Warehouse", async () => {
        const { router } = await loadCardAt(FG_URL);

        const location = router.buildLocation({
            to: "/warehouse/item-stock/fg/$itemId/kartu-stok",
            params: { itemId: "a/b" },
            search: { location_slug: "gfg-cbb" },
        });

        expect(location.href).toBe("/warehouse/item-stock/fg/a%2Fb/kartu-stok?location_slug=gfg-cbb");
    });
});
