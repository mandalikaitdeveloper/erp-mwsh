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
// The route starts the first page of its tab (L502: it never awaits it): `listMock` is the production feed, `openMock` the
// open tab (the default tab, PU4 AC30).
const listMock = vi.fn();
const openMock = vi.fn();
const detailMock = vi.fn();
const shipmentMock = vi.fn();
const deliveriesMock = vi.fn();
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    productionItems: (...args: unknown[]) => listMock(...args),
    deliveries: (...args: unknown[]) => deliveriesMock(...args),
    list: (...args: unknown[]) => openMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    shipments: vi.fn(),
    changes: vi.fn(),
}));

import { routeTree } from "@/routeTree.gen";

const SUMMARY = { po_count: 0, item_count: 0, supplier_count: 0, outstanding_by_unit: [] };
const EMPTY_FEED_PAGE = { items: [], total: 0, page: 1, take: 50, summary: SUMMARY };
const feedPageOf = (slug: string) => ({ items: [{ po_item_slug: slug }], total: 1, page: 1, take: 50, summary: SUMMARY });

const TRACKING_READ = PERMISSIONS.purchase.trackingRead;
const IMPORT_READ = PERMISSIONS.purchase.importRead;
const LOCAL_READ = PERMISSIONS.purchase.localRead;

const URLS = [
    ["the list", "/purchase/tracking"],
    ["the PO detail", "/purchase/tracking/po-a"],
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
    for (const mock of [listMock, openMock, detailMock, shipmentMock, deliveriesMock]) mock.mockReset();
    deliveriesMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
    listMock.mockResolvedValue(EMPTY_FEED_PAGE);
    openMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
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
    it("loads only the list and detail routes for an allowed reader", async () => {
        const allowed = user({ permissions: [TRACKING_READ, LOCAL_READ] });
        await visit("/purchase/tracking", allowed);
        await visit("/purchase/tracking/po-a", allowed);
        await vi.waitFor(() => expect(openMock).toHaveBeenCalledTimes(1));
        expect(openMock.mock.calls[0]?.[0]).toEqual({ tab: "active", category: "LOCAL", page: 1, take: 50 });
        expect(listMock).not.toHaveBeenCalled();
        expect(detailMock.mock.calls).toEqual([["po-a", expect.any(Function)]]);
        expect(shipmentMock).not.toHaveBeenCalled();
    });
});

describe("route identity and loader behavior", () => {
    const allowed = () => user({ permissions: [TRACKING_READ, LOCAL_READ] });
    const LEAVES = [
        ["/purchase/tracking", "/(application)/purchase/tracking/"],
        ["/purchase/tracking/po-a", "/(application)/purchase/tracking/$poSlug/"],
    ] as const;

    it.each(LEAVES)("%s matches the %s route and keeps no copy of API data in loader data", async (url, routeId) => {
        const { leaf } = await visit(url, allowed());
        expect(leaf?.routeId).toBe(routeId);
        expect(leaf?.status).toBe("success");
        expect(leaf?.loaderData).toBeUndefined();
    });

    it("does not define shipment form routes", async () => {
        const { leaf } = await visit("/purchase/tracking/po-a/shipments/ship-a", allowed());
        expect(leaf?.routeId).not.toContain("shipments");
        expect(shipmentMock).not.toHaveBeenCalled();
    });

    it("re-entering the list and the detail with the same router replaces the cached data with the new response", async () => {
        const { router, store, queryClient } = await visit("/purchase/tracking/po-a", allowed());
        const scope = trackingAuthScopeFromStore(store);
        const detailKey = purchaseTrackingKeys.detail(scope, "po-a");
        expect(queryClient.getQueryData(detailKey)).toEqual({ slug: "po-a" });

        detailMock.mockResolvedValue({ slug: "po-a", revision: 2 });
        listMock.mockResolvedValue(feedPageOf("item-1"));
        await router.navigate({ to: "/purchase/tracking", search: { tab: "production" } });
        const listKey = purchaseTrackingKeys.productionFeed(scope, { category: "LOCAL" });
        await vi.waitFor(() => expect(queryClient.getQueryData(listKey)).toMatchObject({ pages: [{ total: 1 }] }));

        listMock.mockResolvedValue(EMPTY_FEED_PAGE);
        await router.navigate({ to: "/purchase/tracking/$poSlug", params: { poSlug: "po-a" }, search: { tab: "production" } });
        expect(queryClient.getQueryData(detailKey)).toEqual({ slug: "po-a", revision: 2 });
    });

    it("revalidates on re-entry with the same query client, so an external change shows at once", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(detailMock).toHaveBeenCalledTimes(2);
    });

    it("PO Tracking list: a URL without a readable category gets the first readable one, and keeps a readable one", async () => {
        const redirected = await visit("/purchase/tracking?tab=history", allowed());
        expect(redirected.router.state.location.search).toEqual({ tab: "history", category: "LOCAL" });
        const kept = await visit("/purchase/tracking?category=LOCAL", allowed());
        // The URL stays as written; the route's validated search carries the default tab.
        expect(kept.router.state.location.search).toEqual({ category: "LOCAL" });
        expect(kept.router.state.matches.at(-1)?.search).toMatchObject({ tab: "open", category: "LOCAL" });
    });

    it("keeps the page on a temporary loader failure when the PO is cached", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await visit("/purchase/tracking/po-a", allowed(), queryClient);
        detailMock.mockRejectedValueOnce(new ApiClientError(500, "gagal"));
        const { leaf } = await visit("/purchase/tracking/po-a", allowed(), queryClient);
        expect(leaf?.status).toBe("success");
    });

    it.each([500, 403])("never fails the list route on a list error (%i): the table shows its own state, the search text stays (L502)", async (status) => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        listMock.mockRejectedValue(new ApiClientError(status, "gagal"));
        const { router, leaf } = await visit("/purchase/tracking?tab=production", allowed(), queryClient);
        expect(leaf?.status).toBe("success");
        await router.navigate({ to: "/purchase/tracking", search: { tab: "production", search: "abc" } });
        expect(router.state.matches.at(-1)?.status).toBe("success");
        expect(router.state.location.search).toMatchObject({ search: "abc" });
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

    it("a PO denial resets the cached production feed, so its rows are gone before the next read", async () => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        listMock.mockResolvedValue(feedPageOf("item-1"));
        const { store } = await visit("/purchase/tracking?tab=production", allowed(), queryClient);
        const scope = trackingAuthScopeFromStore(store);
        // The user reads Lokal only: the list URL gets that category, so the feed key carries it.
        const feedKey = purchaseTrackingKeys.productionFeed(scope, { category: "LOCAL" });
        await vi.waitFor(() => expect(queryClient.getQueryData(feedKey)).toBeDefined());
        await visit("/purchase/tracking/po-a", allowed(), queryClient);

        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        expect((await visit("/purchase/tracking/po-a", allowed(), queryClient)).leaf?.status).toBe("error");

        await vi.waitFor(() => expect(queryClient.getQueryData(feedKey)).toBeUndefined());
    });

    it("a shipment path does not invoke a shipment loader", async () => {
        const { leaf } = await visit("/purchase/tracking/po-a/shipments/ship-a", allowed());
        expect(leaf?.routeId).not.toContain("shipments");
        expect(shipmentMock).not.toHaveBeenCalled();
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

describe("PO Delivery route (BR28)", () => {
    const allowed = () => user({ permissions: [TRACKING_READ, LOCAL_READ] });

    it("denies a staff member without any grant, a PO reader alone, and a tracking reader alone, and loads nothing", async () => {
        for (const permissions of [[], [IMPORT_READ, LOCAL_READ], [TRACKING_READ]]) {
            const { leaf } = await visit("/purchase/delivery", user({ permissions }));
            expect(leaf?.status).toBe("error");
            expect(leaf?.error).toMatchObject({ status: 403 });
        }
        expect(deliveriesMock).not.toHaveBeenCalled();
    });

    it("opens for tracking read plus a category read, and for the system position", async () => {
        for (const account of [allowed(), user({ is_system: true, permissions: [] })]) {
            const { leaf } = await visit("/purchase/delivery", account);
            expect(leaf?.routeId).toBe("/(application)/purchase/delivery/");
            expect(leaf?.status).toBe("success");
            expect(leaf?.loaderData).toBeUndefined();
        }
    });

    it("starts the first page of the tab Dalam Perjalanan with take 50 and never waits for it (L502)", async () => {
        deliveriesMock.mockImplementation(() => new Promise(() => {}));
        const { leaf } = await visit("/purchase/delivery", allowed());
        expect(leaf?.status).toBe("success");
        await vi.waitFor(() => expect(deliveriesMock.mock.calls).toEqual([[{ tab: "in_transit", category: "LOCAL", page: 1, take: 50 }, expect.any(Function)]]));
    });

    it("sends a URL without a readable category to the first readable one, so the loader and the list read one feed", async () => {
        const { router } = await visit("/purchase/delivery?tab=all", allowed());
        expect(router.state.location.search).toEqual({ tab: "all", category: "LOCAL" });
        const other = await visit("/purchase/delivery?category=IMPORT", allowed());
        expect(other.router.state.location.search).toEqual({ tab: "in_transit", category: "LOCAL" });
    });

    it("keeps a readable category in the URL: no redirect", async () => {
        const { router } = await visit("/purchase/delivery?tab=all&category=LOCAL", allowed());
        expect(router.state.location.search).toEqual({ tab: "all", category: "LOCAL" });
    });

    it("reads the tab and the filters of the URL, and the loader ignores a page", async () => {
        await visit("/purchase/delivery?tab=all&category=LOCAL&search=BL&page=4", allowed());
        await vi.waitFor(() => expect(deliveriesMock.mock.calls[0]?.[0]).toEqual({ tab: "all", category: "LOCAL", search: "BL", page: 1, take: 50 }));
    });

    it("keeps the route when the list read fails, so the table shows its own error", async () => {
        deliveriesMock.mockRejectedValue(new ApiClientError(500, "gagal"));
        expect((await visit("/purchase/delivery", allowed())).leaf?.status).toBe("success");
    });
});
