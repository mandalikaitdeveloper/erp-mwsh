// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";

let meUser: AuthUser;
vi.mock("@/features/auth/auth.queries", () => ({
    authQueries: { me: (token: string) => ({ queryKey: ["auth", "me", token], queryFn: () => Promise.resolve({ account: meUser }) }) },
}));
vi.mock("@/features/auth/auth.service", () => ({
    refresh: vi.fn(() => Promise.reject(new ApiClientError(401, "No session"))),
    logout: vi.fn(() => Promise.resolve()),
}));
const listMock = vi.fn();
const detailMock = vi.fn();
const shipmentMock = vi.fn();
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    shipments: vi.fn(),
    changes: vi.fn(),
}));

import { routeTree } from "@/routeTree.gen";

const TRACKING_READ = PERMISSIONS.purchase.trackingRead;
const IMPORT_READ = PERMISSIONS.purchase.importRead;
const LOCAL_READ = PERMISSIONS.purchase.localRead;

const URLS = [
    ["the list", "/purchase/tracking"],
    ["the PO detail", "/purchase/tracking/po-a"],
    ["a new shipment", "/purchase/tracking/po-a/shipments/new"],
    ["an existing shipment", "/purchase/tracking/po-a/shipments/ship-a"],
] as const;

const user = (overrides: Partial<AuthUser> = {}): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
});

async function visit(url: string, account: AuthUser | null, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
    const store = createStore();
    if (account !== null) {
        meUser = account;
        store.set(accessTokenAtom, "session-token");
        store.set(currentUserAtom, account);
    }
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient, store },
    });
    await router.load();
    const trackingMatch = router.state.matches.find((match) => match.routeId === "/(application)/purchase/tracking");
    const leaf = router.state.matches.at(-1);
    return { router, trackingMatch, leaf, store, queryClient };
}

beforeEach(() => {
    for (const mock of [listMock, detailMock, shipmentMock]) mock.mockReset();
    listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
    detailMock.mockResolvedValue({ slug: "po-a" });
    shipmentMock.mockResolvedValue({ slug: "ship-a" });
});

describe.each(URLS)("%s", (_name, url) => {
    it("denies a staff member without any tracking grant (AC15, AC16)", async () => {
        const { trackingMatch } = await visit(url, user());
        expect(trackingMatch?.status).toBe("error");
        expect(trackingMatch?.error).toBeInstanceOf(ApiClientError);
        expect(trackingMatch?.error).toMatchObject({ status: 403 });
        expect([listMock, detailMock, shipmentMock].every((mock) => mock.mock.calls.length === 0)).toBe(true);
    });

    it("denies a PO reader alone and a tracking reader alone without loading any data (AC7)", async () => {
        for (const permissions of [[IMPORT_READ, LOCAL_READ], [TRACKING_READ]]) {
            const { trackingMatch } = await visit(url, user({ permissions }));
            expect(trackingMatch?.error).toMatchObject({ status: 403 });
        }
        expect([listMock, detailMock, shipmentMock].every((mock) => mock.mock.calls.length === 0)).toBe(true);
    });

    it("opens for a reader with tracking read and a category read (AC20)", async () => {
        const { trackingMatch, router } = await visit(url, user({ permissions: [TRACKING_READ, IMPORT_READ] }));
        expect(trackingMatch?.status).toBe("success");
        expect(router.state.location.pathname).toBe(url);
    });

    it("opens for the system position without explicit grants", async () => {
        const { trackingMatch } = await visit(url, user({ is_system: true, role: "STAFF", permissions: [] }));
        expect(trackingMatch?.status).toBe("success");
    });
});

describe("loaders run only after the guard passes", () => {
    it("loads the list, the detail and the shipment for an allowed reader", async () => {
        const allowed = user({ permissions: [TRACKING_READ, LOCAL_READ] });
        await visit("/purchase/tracking", allowed);
        await visit("/purchase/tracking/po-a", allowed);
        await visit("/purchase/tracking/po-a/shipments/ship-a", allowed);
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock.mock.calls).toEqual([["po-a", expect.any(Function)], ["po-a", expect.any(Function)]]);
        expect(shipmentMock.mock.calls).toEqual([["po-a", "ship-a", expect.any(Function)]]);
    });
});

describe("route identity and loader behavior", () => {
    const allowed = () => user({ permissions: [TRACKING_READ, LOCAL_READ] });
    const LEAVES = [
        ["/purchase/tracking", "/(application)/purchase/tracking/"],
        ["/purchase/tracking/po-a", "/(application)/purchase/tracking/$poSlug/"],
        ["/purchase/tracking/po-a/shipments/new", "/(application)/purchase/tracking/$poSlug/shipments/new"],
        ["/purchase/tracking/po-a/shipments/ship-a", "/(application)/purchase/tracking/$poSlug/shipments/$shipmentSlug"],
    ] as const;

    it.each(LEAVES)("%s matches the %s route and keeps no copy of API data in loader data", async (url, routeId) => {
        const { leaf } = await visit(url, allowed());
        expect(leaf?.routeId).toBe(routeId);
        expect(leaf?.status).toBe("success");
        expect(leaf?.loaderData).toBeUndefined();
    });

    it("the static new-shipment route loads the PO detail only and never looks up a shipment", async () => {
        const { leaf } = await visit("/purchase/tracking/po-a/shipments/new", allowed());
        expect(leaf?.routeId).toBe("/(application)/purchase/tracking/$poSlug/shipments/new");
        expect(detailMock.mock.calls).toEqual([["po-a", expect.any(Function)]]);
        expect(shipmentMock).not.toHaveBeenCalled();
        expect(listMock).not.toHaveBeenCalled();
    });

    it("re-entering the list and the detail with the same router replaces the cached data with the new response", async () => {
        const { router, store, queryClient } = await visit("/purchase/tracking/po-a", allowed());
        const scope = trackingAuthScopeFromStore(store);
        const detailKey = purchaseTrackingKeys.detail(scope, "po-a");
        expect(queryClient.getQueryData(detailKey)).toEqual({ slug: "po-a" });

        detailMock.mockResolvedValue({ slug: "po-a", revision: 2 });
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: {} });
        await router.navigate({ to: "/purchase/tracking", search: { tab: "active", page: 1, take: 25 } });
        const listKey = queryClient.getQueryCache().findAll({ queryKey: [...purchaseTrackingKeys.all, scope, "list"] })[0]?.queryKey;
        expect(listKey).toBeDefined();
        expect(queryClient.getQueryData(listKey ?? [])).toMatchObject({ total: 1 });

        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        await router.navigate({ to: "/purchase/tracking/$poSlug", params: { poSlug: "po-a" }, search: { tab: "active", page: 1, take: 25 } });
        expect(queryClient.getQueryData(detailKey)).toEqual({ slug: "po-a", revision: 2 });

        await router.navigate({ to: "/purchase/tracking", search: { tab: "active", page: 1, take: 25 } });
        expect(queryClient.getQueryData(listKey ?? [])).toMatchObject({ total: 0 });
    });

    it("revalidates on re-entry with the same query client, so an external change shows at once", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(detailMock).toHaveBeenCalledTimes(2);
    });

    it("keeps the page on a temporary loader failure when the PO is cached", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        detailMock.mockRejectedValueOnce(new ApiClientError(500, "gagal"));
        const { leaf } = await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(leaf?.status).toBe("success");
    });

    it("keeps the list page when a search change fails temporarily, so the in-list error shows and the search text stays (Q6)", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const { router, leaf } = await visit("/purchase/tracking", allowed(), queryClient);
        expect(leaf?.status).toBe("success");
        listMock.mockRejectedValue(new ApiClientError(500, "gagal"));
        await router.navigate({ to: "/purchase/tracking", search: { tab: "active", page: 1, take: 25, search: "abc" } });
        expect(router.state.matches.at(-1)?.status).toBe("success");
        expect(router.state.location.search).toMatchObject({ search: "abc" });
    });

    it("still shows the route error when the first load of the list fails temporarily", async () => {
        listMock.mockRejectedValue(new ApiClientError(500, "gagal"));
        expect((await visit("/purchase/tracking", allowed())).leaf?.status).toBe("error");
    });

    it("a search change that is denied still reaches the route error", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const { router } = await visit("/purchase/tracking", allowed(), queryClient);
        listMock.mockRejectedValue(new ApiClientError(403, "ditolak"));
        await router.navigate({ to: "/purchase/tracking", search: { tab: "active", page: 1, take: 25, search: "abc" } });
        expect(router.state.matches.at(-1)?.status).toBe("error");
    });

    it("after a denial of the PO, a later temporary failure on re-entry does not show the cached PO again", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        expect((await visit("/purchase/tracking/po-a", allowed(), queryClient)).leaf?.status).toBe("error");
        detailMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        expect((await visit("/purchase/tracking/po-a", allowed(), queryClient)).leaf?.status).toBe("error");
        // A fresh authorized read ends it.
        const { leaf } = await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(leaf?.status).toBe("success");
    });

    it("after a PO denial the worklist route does not fall back to its cached pages when the list read fails temporarily", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: {} });
        expect((await visit("/purchase/tracking", allowed(), queryClient)).leaf?.status).toBe("success");
        await visit("/purchase/tracking/po-a", allowed(), queryClient);

        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        expect((await visit("/purchase/tracking/po-a", allowed(), queryClient)).leaf?.status).toBe("error");

        // The page that listed the PO left the cache with the denial, so the loader has nothing to fall back to.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        const { leaf, store } = await visit("/purchase/tracking", allowed(), queryClient);
        expect(leaf?.status).toBe("error");
        const lists = queryClient.getQueryCache().findAll({ queryKey: [...purchaseTrackingKeys.all, trackingAuthScopeFromStore(store), "list"] });
        expect(lists.every((query) => query.state.data === undefined)).toBe(true);
    });

    it("a PO with uncertain access holds the worklist: its route does not fall back to cached pages after a temporary list failure, and a fresh read ends the hold", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: {} });
        await visit("/purchase/tracking", allowed(), queryClient);
        // The exact objects the services throw: the route must report these, not another error of the same status.
        const shipmentMissing = new ApiClientError(404, "Pengiriman tidak ditemukan");
        shipmentMock.mockRejectedValueOnce(shipmentMissing);
        const shipmentVisit = await visit("/purchase/tracking/po-a/shipments/ship-a", allowed(), queryClient);
        expect(shipmentVisit.leaf?.status).toBe("error");
        expect(shipmentVisit.leaf?.error).toBe(shipmentMissing);

        const listKeyOf = (scope: string) => queryClient.getQueryCache().findAll({ queryKey: [...purchaseTrackingKeys.all, scope, "list"] });
        const listUnavailable = new ApiClientError(503, "Daftar tidak tersedia");
        listMock.mockRejectedValueOnce(listUnavailable);
        const held = await visit("/purchase/tracking", allowed(), queryClient);
        expect(held.leaf?.status).toBe("error");
        // The route reports the temporary list failure itself, and the held worklist page is still cached with its row.
        expect(held.leaf?.error).toBe(listUnavailable);
        const pages = listKeyOf(trackingAuthScopeFromStore(held.store));
        expect(pages.length).toBeGreaterThan(0);
        expect(pages.every((page) => (page.state.data as { items: { slug: string }[] } | undefined)?.items.some((row) => row.slug === "po-a"))).toBe(true);

        // A fresh list read succeeds and releases the hold; the next temporary failure may use the cache again.
        expect((await visit("/purchase/tracking", allowed(), queryClient)).leaf?.status).toBe("success");
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        expect((await visit("/purchase/tracking", allowed(), queryClient)).leaf?.status).toBe("success");
    });

    it("a shipment 404 on the shipment route is the route error, and the cached PO stays withheld when the PO read fails temporarily", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        const shipmentMissing = new ApiClientError(404, "Pengiriman tidak ditemukan");
        shipmentMock.mockRejectedValueOnce(shipmentMissing);
        const missing = await visit("/purchase/tracking/po-a/shipments/ship-a", allowed(), queryClient);
        expect(missing.leaf?.status).toBe("error");
        // The route shows the 404 of the shipment itself (this exact error), not an access message for the PO.
        expect(missing.leaf?.error).toBe(shipmentMissing);
        // The next PO entry may not fall back to the PO cached before the ambiguous answer: its temporary failure is the error.
        const poUnavailable = new ApiClientError(503, "PO tidak tersedia");
        detailMock.mockRejectedValueOnce(poUnavailable);
        const next = await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(next.leaf?.status).toBe("error");
        expect(next.leaf?.error).toBe(poUnavailable);
    });

    it("shows the route error on a temporary failure when nothing is cached", async () => {
        detailMock.mockRejectedValueOnce(new ApiClientError(500, "gagal"));
        const { leaf } = await visit("/purchase/tracking/po-a", allowed());
        expect(leaf?.status).toBe("error");
    });

    it.each([401, 403, 404])("shows the route error on a terminal %i even when the PO is cached", async (status) => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        detailMock.mockRejectedValueOnce(new ApiClientError(status, "x"));
        const { leaf } = await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(leaf?.status).toBe("error");
        // The route reports the error the server gave, not another one.
        expect(leaf?.error).toBeInstanceOf(ApiClientError);
        expect(leaf?.error).toMatchObject({ status });
    });
});

describe("shell authentication is not tracking authorization", () => {
    it("sends a visitor without a session to the login page before any tracking guard or loader runs", async () => {
        const { router, trackingMatch } = await visit("/purchase/tracking", null);
        expect(router.state.location.pathname).toBe("/login");
        expect(trackingMatch).toBeUndefined();
        expect(listMock).not.toHaveBeenCalled();
    });
});
