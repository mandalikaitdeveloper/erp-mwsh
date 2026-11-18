// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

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

async function visit(url: string, account: AuthUser | null) {
    const store = createStore();
    if (account !== null) {
        meUser = account;
        store.set(accessTokenAtom, "session-token");
        store.set(currentUserAtom, account);
    }
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }), store },
    });
    await router.load();
    const trackingMatch = router.state.matches.find((match) => match.routeId === "/(application)/purchase/tracking");
    return { router, trackingMatch };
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
        expect(detailMock.mock.calls).toEqual([["po-a"], ["po-a"]]);
        expect(shipmentMock.mock.calls).toEqual([["po-a", "ship-a"]]);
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
