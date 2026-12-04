// @vitest-environment jsdom
import type { SearchSchemaInput } from "@tanstack/react-router";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { createStore } from "jotai";
import { createElement } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { Route } from "@/app/(application)/warehouse/$slug/index";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";

// The page component is the subject of the history test; its feature tree is out of scope here.
const captured = vi.hoisted(() => ({
    props: null as null | { opnamePage: number; onOpnamePageChange: (next: number) => void },
}));
vi.mock("@/features/warehouse/components/detail", () => ({
    WarehouseDetail: (props: { opnamePage: number; onOpnamePageChange: (next: number) => void }) => {
        captured.props = props;
        return null;
    },
}));
vi.mock("@/features/warehouse/warehouse.queries", () => ({
    warehouseQueries: {
        detail: (slug: string) => ({ queryKey: ["warehouse", "detail", slug], queryFn: () => Promise.resolve({ slug }) }),
    },
}));

// The route file under test, mounted on a small tree at its own path.
const rootRoute = createRootRoute();
const routeTree = rootRoute.addChildren([
    Route.update({ getParentRoute: () => rootRoute, path: "/warehouse/$slug/" } as never),
]);

const systemUser = (): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
    is_system: true,
} as AuthUser);

function validateSearch(raw: Record<string, unknown>): Record<string, unknown> {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the warehouse detail validateSearch function");
    return validate(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
}

// Props of an earlier test must never reach this test: a callback from another router changes that router only.
beforeEach(() => {
    captured.props = null;
});

async function renderDetailAt(entry: string, expectedOpnamePage: number) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, systemUser());
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [entry] }),
        context: { queryClient, store },
    } as never);
    await router.load();
    captured.props = null;
    render(createElement(QueryClientProvider, { client: queryClient }, createElement(RouterProvider, { router })));
    // Wait for the props of this render: their opnamePage comes from the URL of this router.
    await waitFor(() => expect(captured.props?.opnamePage).toBe(expectedOpnamePage));
    return router;
}

describe("warehouse detail route search (F2, opname_page)", () => {
    test("opname_page defaults to page 1", () => {
        expect(validateSearch({}).opname_page).toBe(1);
    });

    test("opname_page keeps a positive integer from the URL", () => {
        expect(validateSearch({ opname_page: "2" }).opname_page).toBe(2);
        expect(validateSearch({ opname_page: 3 }).opname_page).toBe(3);
    });

    test("opname_page falls back to page 1 for a value that is not a positive integer", () => {
        for (const raw of ["abc", "0", "-1", "2.5", ""]) {
            expect(validateSearch({ opname_page: raw }).opname_page).toBe(1);
        }
    });
});

describe("warehouse detail stock search (#694)", () => {
    // On staging the Stok tab is item stock (`QueryItemStockTabSchema`): sort keys start at `sku` and
    // `take` keeps its cap of 100 until ADR 0026 reaches the item stock lists on staging.
    test("take above the item stock cap falls back to the default 25 and keeps the other valid keys", () => {
        const result = validateSearch({ take: "500", sortBy: "name", include_zero: "true" });
        expect(result.take).toBe(25);
        expect(result.sortBy).toBe("name");
        expect(result.include_zero).toBe(true);
    });

    test("an invalid sortBy falls back to sku and a valid take is kept", () => {
        const result = validateSearch({ sortBy: "nope", take: "50" });
        expect(result.sortBy).toBe("sku");
        expect(result.take).toBe(50);
    });

    test("take 100 stays 100", () => {
        expect(validateSearch({ take: "100" }).take).toBe(100);
    });
});

describe("warehouse detail opname history page (F2, FD04)", () => {
    test("a change of the opname page writes opname_page into the URL and keeps the stock params", async () => {
        const router = await renderDetailAt("/warehouse/wh-a?tab=opname&page=2", 1);

        act(() => captured.props?.onOpnamePageChange(2));

        await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "opname", page: 2, opname_page: 2 }));
    });

    test("history back from the changed opname page returns to the URL without opname_page 2", async () => {
        const router = await renderDetailAt("/warehouse/wh-a?tab=opname&page=2", 1);

        act(() => captured.props?.onOpnamePageChange(2));
        // The callback came from this render, so the local router must hold opname_page 2 now.
        await waitFor(() => expect(router.state.location.search.opname_page).toBe(2));

        act(() => router.history.back());

        await waitFor(() => expect(router.state.location.search.opname_page).not.toBe(2));
        expect(router.state.location.search).toMatchObject({ tab: "opname", page: 2 });
    });
});
