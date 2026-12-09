// @vitest-environment jsdom
import { createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { viewQueries } from "@/features/outlet/view/view.queries";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

const outletServiceMock = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/outlet/outlet.service", () => outletServiceMock);

import { Route as OutletListRoute } from "@/app/(application)/outlet/index";
import { Route as OutletDetailRoute } from "@/app/(application)/outlet/$slug/index";
import { Route as BardatRoute } from "@/app/(application)/outlet/bardat/index";
import { Route as SalesRoute } from "@/app/(application)/outlet/sales/index";
import { Route as OutletStockRoute } from "@/app/(application)/outlet/stock/index";

type Store = ReturnType<typeof createStore>;
type LoaderRoute = { options: { loader?: unknown; validateSearch?: unknown; pendingComponent?: unknown; errorComponent?: unknown } };

const makeUser = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

function makeStore(user: AuthUser | null): Store {
    const store = createStore();
    if (user) store.set(currentUserAtom, user);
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

afterEach(() => {
    vi.resetAllMocks();
});

describe("Outlet list loader (route 22)", () => {
    it("starts the list query and returns at once", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(OutletListRoute, { search: "alpha" }) as Parameters<typeof outletQueries.list>[0];

        const outcome = await loaderOutcome(() => runLoader(OutletListRoute, { queryClient, store: makeStore(null), search }));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletQueries.list(search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });
});

describe("Outlet stock list loader (route 24)", () => {
    it("starts the stock list query for the user and returns at once", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(OutletStockRoute, { search: "alpha" }) as Parameters<typeof outletStockQueries.list>[1];

        const outcome = await loaderOutcome(() => runLoader(OutletStockRoute, { queryClient, store: makeStore(makeUser([])), search }));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletStockQueries.list("u1", search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("starts no query without a user (BR4: the key needs the user id)", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(OutletStockRoute, {});

        await runLoader(OutletStockRoute, { queryClient, store: makeStore(null), search });

        expect(queryClient.queries).toHaveLength(0);
    });
});

describe.each([
    { name: "Outlet BARDAT grid loader (route 21)", route: BardatRoute, kind: "BARDAT" as const },
    { name: "Outlet SALES grid loader (route 23)", route: SalesRoute, kind: "SALES" as const },
])("$name", ({ route, kind }) => {
    it("starts the grid query and returns at once; the factory staleTime 0 re-reads in the background", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(route, { month: "3", year: "2026" }) as Parameters<typeof viewQueries.grid>[2];

        const outcome = await loaderOutcome(() => runLoader(route, { queryClient, store: makeStore(makeUser([])), search }));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(viewQueries.grid("u1", kind, search).queryKey);
        expect(queryClient.queries[0]?.staleTime).toBe(0);
    });

    it("starts no query without a user (BR4)", async () => {
        const queryClient = recordingQueryClient();
        const search = validate(route, { month: "3", year: "2026" });

        await runLoader(route, { queryClient, store: makeStore(null), search });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("has no route pendingComponent and keeps its errorComponent (D4)", () => {
        expect(route.options.pendingComponent).toBeUndefined();
        expect(route.options.errorComponent).toBeDefined();
    });
});

// The loader reads the outlet info through `queryClient.query` (FD05) and awaits it. This client runs the info query function,
// so the mocked service controls the answer, and keeps the info read out of `queries`. Any other query is recorded and never resolves.
function detailQueryClient(slug = "gfg-sby") {
    const client = recordingQueryClient();
    const recordOther = client.query.bind(client);
    const infoKey = JSON.stringify(outletQueries.detail(slug).queryKey);
    const infoReads: Array<{ queryKey: unknown; staleTime: unknown }> = [];
    // reason: a test double that overrides the generic `query` with a narrower signature.
    client.query = ((options: { queryKey: unknown; staleTime?: unknown; queryFn?: unknown }) => {
        if (JSON.stringify(options.queryKey) !== infoKey) return recordOther(options as never);
        infoReads.push({ queryKey: options.queryKey, staleTime: options.staleTime });
        const queryFn = options.queryFn;
        if (typeof queryFn !== "function") throw new Error("Expected a queryFn");
        return Promise.resolve(queryFn());
    }) as typeof client.query;
    return Object.assign(client, { infoReads });
}

describe("Outlet detail loader (route 20)", () => {
    const search = () => validate(OutletDetailRoute, {}) as Parameters<typeof outletStockQueries.detail>[2];
    const both = [PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead];

    it("waits for the outlet info, then starts the stock query without waiting for it", async () => {
        outletServiceMock.detail.mockResolvedValue({ slug: "gfg-sby", deleted_at: null });
        const queryClient = detailQueryClient();

        const outcome = await loaderOutcome(() =>
            runLoader(OutletDetailRoute, { queryClient, store: makeStore(makeUser(both)), search: search(), params: { slug: "gfg-sby" } }),
        );

        expect(outcome).toBe("resolved");
        expect(outletServiceMock.detail).toHaveBeenCalledWith("gfg-sby");
        expect(queryClient.infoReads).toEqual([{ queryKey: outletQueries.detail("gfg-sby").queryKey, staleTime: "static" }]);
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletStockQueries.detail("u1", "gfg-sby", search()).queryKey);
    });

    it("keeps the info read awaited: it holds the loader until the info answers", async () => {
        outletServiceMock.detail.mockReturnValue(new Promise(() => {}));
        const queryClient = detailQueryClient();

        const outcome = await loaderOutcome(() =>
            runLoader(OutletDetailRoute, { queryClient, store: makeStore(makeUser(both)), search: search(), params: { slug: "gfg-sby" } }),
        );

        expect(outcome).toBe("blocked");
        expect(queryClient.queries).toHaveLength(0);
    });

    it("AC5: a missing outlet still rejects the loader with the 404, so the route shows its 404 page", async () => {
        outletServiceMock.detail.mockRejectedValue(new ApiClientError(404, "not found"));
        const queryClient = detailQueryClient("tidak-ada");

        await expect(
            runLoader(OutletDetailRoute, { queryClient, store: makeStore(makeUser(both)), search: search(), params: { slug: "tidak-ada" } }),
        ).rejects.toMatchObject({ status: 404 });
        expect(queryClient.queries).toHaveLength(0);
    });

    it("skips the stock query for a trashed outlet", async () => {
        outletServiceMock.detail.mockResolvedValue({ slug: "gfg-sby", deleted_at: new Date("2026-10-01T00:00:00.000Z") });
        const queryClient = detailQueryClient();

        await runLoader(OutletDetailRoute, { queryClient, store: makeStore(makeUser(both)), search: search(), params: { slug: "gfg-sby" } });

        expect(queryClient.queries).toHaveLength(0);
    });

    it("a stock-only user starts the stock query and reads no info", async () => {
        const queryClient = detailQueryClient();

        const outcome = await loaderOutcome(() =>
            runLoader(OutletDetailRoute, {
                queryClient,
                store: makeStore(makeUser([PERMISSIONS.outlet.stockRead])),
                search: search(),
                params: { slug: "gfg-sby" },
            }),
        );

        expect(outcome).toBe("resolved");
        expect(outletServiceMock.detail).not.toHaveBeenCalled();
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(outletStockQueries.detail("u1", "gfg-sby", search()).queryKey);
    });

    it("starts no query without a user", async () => {
        const queryClient = detailQueryClient();

        await runLoader(OutletDetailRoute, { queryClient, store: makeStore(null), search: search(), params: { slug: "gfg-sby" } });

        expect(queryClient.queries).toHaveLength(0);
        expect(outletServiceMock.detail).not.toHaveBeenCalled();
    });
});
