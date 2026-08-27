// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as PurchaseOrderDraftRoute } from "@/app/(application)/purchase/draft/index";
import { Route as PurchaseOrderCreateRoute } from "@/app/(application)/purchase/po/create";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import { Route as PurchaseOrderEditRoute } from "@/app/(application)/purchase/po/$slug/edit";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const listQueryMock = vi.fn();
const detailQueryMock = vi.fn();

vi.mock("@/features/purchase/po/po.queries", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/po.queries")>();
    return {
        ...actual,
        poQueries: {
            ...actual.poQueries,
            list: (query: unknown) => {
                listQueryMock(query);
                return { queryKey: ["purchase-po", "list", query], queryFn: vi.fn() };
            },
            detail: (slug: string) => {
                detailQueryMock(slug);
                return { queryKey: ["purchase-po", "detail", slug], queryFn: vi.fn() };
            },
        },
    };
});

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions: [],
        profile: { first_name: "Mika", last_name: null, photo: null },
        ...overrides,
    };
}

function routeContext(user: AuthUser) {
    const store = createStore();
    store.set(currentUserAtom, user);
    return { context: { store } };
}

function expectDashboardRedirect(invokeBeforeLoad: () => unknown): void {
    try {
        invokeBeforeLoad();
        expect.fail("Expected route guard to throw a redirect");
    } catch (error) {
        expect(isRedirect(error)).toBe(true);
    }
}

describe("purchase PO route guards", () => {
    beforeEach(() => {
        listQueryMock.mockReset();
        detailQueryMock.mockReset();
    });

    it("list route requires purchase:po:read", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser()) as never,
            ),
        );
        expectDashboardRedirect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })) as never,
            ),
        );
        expect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("create route requires purchase:po:create", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderCreateRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poRead] })) as never,
            ),
        );
        expect(() =>
            PurchaseOrderCreateRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poCreate] })) as never,
            ),
        ).not.toThrow();
    });

    it("detail route requires purchase:po:read (forecast-read alone does not substitute)", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })) as never,
            ),
        );
        expect(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("edit route requires purchase:po:create (poRead alone does not substitute)", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser()) as never,
            ),
        );
        expect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poCreate] })) as never,
            ),
        ).not.toThrow();
        expectDashboardRedirect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.poRead] })) as never,
            ),
        );
    });

    it("detail loader prefetches the exported poQueries.detail option", async () => {
        const loader = PurchaseOrderDetailRoute.options.loader;
        if (typeof loader !== "function") return;
        await loader({
            context: { queryClient: { ensureQueryData: (option: unknown) => option } },
            params: { slug: "po-a" },
        } as never);
        expect(detailQueryMock).toHaveBeenCalledWith("po-a");
    });

    it("list loader prefetches the exported poQueries.list option", async () => {
        const loader = PurchaseOrderListRoute.options.loader;
        if (typeof loader !== "function") return;
        await loader({
            context: { queryClient: { ensureQueryData: (option: unknown) => option } },
            deps: { search: { page: 1, take: 25 } },
        } as never);
        expect(listQueryMock).toHaveBeenCalledWith({ page: 1, take: 25 });
    });

    it("uses exact status searches for open POs and forces DRAFT for draft POs", () => {
        const validateOpenSearch = PurchaseOrderListRoute.options.validateSearch;
        const validateDraftSearch = PurchaseOrderDraftRoute.options.validateSearch;
        if (typeof validateOpenSearch !== "function" || typeof validateDraftSearch !== "function") {
            throw new Error("Purchase PO routes must validate search parameters with functions");
        }
        const openSearch = validateOpenSearch({ status: "RECEIVED" });
        const draftSearch = validateDraftSearch({ status: "RECEIVED" });

        expect(openSearch).toMatchObject({ status: "RECEIVED", page: 1 });
        expect(openSearch).not.toHaveProperty("open_only");
        expect(draftSearch).toMatchObject({ status: "DRAFT", page: 1 });
    });
});
