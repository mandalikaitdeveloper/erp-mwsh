// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { itemStockCardQueries } from "@/features/warehouse/item-stock/card/card.queries";
import { toCardQuery } from "@/features/warehouse/item-stock/card/card-state";
import { outletItemStockQueries } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { toOutletCardQuery, toOutletListQuery } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

import { Route as OutletListRoute } from "@/app/(application)/outlet/item-stock/index";
import { Route as OutletCardRoute } from "@/app/(application)/outlet/item-stock/$itemId";
import { Route as FgCardRoute } from "@/app/(application)/warehouse/item-stock/fg/$itemId/kartu-stok";
import { Route as RmCardRoute } from "@/app/(application)/warehouse/item-stock/rm/$itemId/kartu-stok";

type Store = ReturnType<typeof createStore>;
type LoaderRoute = { options: { loader?: unknown; validateSearch?: unknown; pendingComponent?: unknown; errorComponent?: unknown } };

const ITEM_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";

const user: AuthUser = {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
};

function makeStore(withUser: boolean): Store {
    const store = createStore();
    if (withUser) store.set(currentUserAtom, user);
    return store;
}

function validate(route: LoaderRoute, raw: Record<string, unknown>): unknown {
    const validateSearch = route.options.validateSearch;
    if (typeof validateSearch !== "function") throw new Error("Expected a validateSearch function");
    return validateSearch(raw);
}

// The loader reads only `context`, `params`, and `deps`; the rest of the router context is not built here.
function runLoader(route: LoaderRoute, input: { queryClient: unknown; store: Store; search: unknown; params?: Record<string, string> }) {
    const loader = route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected a loader function");
    // reason: partial router context for a loader test.
    return loader({ context: { queryClient: input.queryClient, store: input.store }, params: input.params ?? {}, deps: { search: input.search } } as never);
}

describe("Outlet item stock list loader", () => {
    it("starts the list query and returns at once", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(OutletListRoute, { search: "alpha" }) as Parameters<typeof toOutletListQuery>[0];

        const outcome = await loaderOutcome(() => runLoader(OutletListRoute, { queryClient, store: makeStore(true), search }));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletItemStockQueries.list("u1", toOutletListQuery(search)).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("starts no query without a user (BR4: the key needs the user id)", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(OutletListRoute, { queryClient, store: makeStore(false), search: validate(OutletListRoute, {}) });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("has no route pendingComponent (D4)", () => {
        expect(OutletListRoute.options.pendingComponent).toBeUndefined();
    });
});

describe("Outlet item stock card loader", () => {
    const search = () => validate(OutletCardRoute, { outlet: "gfg-sby" }) as Parameters<typeof toOutletCardQuery>[0];

    it("starts the card query and returns at once", async () => {
        const queryClient = recordingQueryClient();

        const outcome = await loaderOutcome(() =>
            runLoader(OutletCardRoute, { queryClient, store: makeStore(true), search: search(), params: { itemId: ITEM_ID } }),
        );

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletItemStockQueries.card("u1", ITEM_ID, toOutletCardQuery(search())).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("starts no query without a user", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(OutletCardRoute, { queryClient, store: makeStore(false), search: search(), params: { itemId: ITEM_ID } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("starts no query for a URL without an outlet (BR4)", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(OutletCardRoute, { queryClient, store: makeStore(true), search: validate(OutletCardRoute, {}), params: { itemId: ITEM_ID } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("starts no query for a bad item id (BR4)", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(OutletCardRoute, { queryClient, store: makeStore(true), search: search(), params: { itemId: "bukan-uuid" } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("has no route pendingComponent (D4)", () => {
        expect(OutletCardRoute.options.pendingComponent).toBeUndefined();
    });
});

describe.each([
    { name: "Warehouse FG Kartu Stok loader", route: FgCardRoute, type: "fg" as const },
    { name: "Warehouse RM Kartu Stok loader", route: RmCardRoute, type: "rm" as const },
])("$name", ({ route, type }) => {
    const search = () => validate(route, { location_slug: "gfg-sby" }) as Parameters<typeof toCardQuery>[0];

    it("starts the card query and returns at once", async () => {
        const queryClient = recordingQueryClient();

        const outcome = await loaderOutcome(() => runLoader(route, { queryClient, store: makeStore(true), search: search(), params: { itemId: ITEM_ID } }));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(itemStockCardQueries.card("u1", type, ITEM_ID, toCardQuery(search())).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("starts no query without a user", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(route, { queryClient, store: makeStore(false), search: search(), params: { itemId: ITEM_ID } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("starts no query for a bad item id (BR4)", async () => {
        const queryClient = recordingQueryClient();

        await runLoader(route, { queryClient, store: makeStore(true), search: search(), params: { itemId: "bukan-uuid" } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("has no route pendingComponent (D4)", () => {
        expect(route.options.pendingComponent).toBeUndefined();
    });
});
