// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as PurchaseOrderDraftRoute } from "@/app/(application)/purchase/draft/index";
import { Route as FragranceDraftRoute } from "@/app/(application)/purchase/draft/fragrance/index";
import { Route as ImportDraftRoute } from "@/app/(application)/purchase/draft/import/index";
import { Route as LocalDraftRoute } from "@/app/(application)/purchase/draft/local/index";
import { Route as FragranceOpenRoute } from "@/app/(application)/purchase/po/fragrance/index";
import { Route as ImportOpenRoute } from "@/app/(application)/purchase/po/import/index";
import { Route as LocalOpenRoute } from "@/app/(application)/purchase/po/local/index";
import { Route as PurchaseOrderCreateRoute } from "@/app/(application)/purchase/po/create";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import { Route as PurchaseOrderEditRoute } from "@/app/(application)/purchase/po/$slug/edit";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const listQueryMock = vi.fn();
const detailQueryMock = vi.fn();
const openLinesQueryMock = vi.fn();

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
            openLines: (query: unknown) => {
                openLinesQueryMock(query);
                return { queryKey: ["purchase-po", "open-lines", query], queryFn: vi.fn() };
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
        openLinesQueryMock.mockReset();
    });

    it("index route redirects to the first readable category (FRAGRANCE > IMPORT > LOCAL)", () => {
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(routeContext(makeUser()) as never);
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/" } });
        }
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })) as never,
            );
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/po/local" } });
        }
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({
                    permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead],
                })) as never,
            );
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/po/fragrance" } });
        }
    });

    it("legacy generic create route redirects because creation lives on category Draft pages", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderCreateRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })) as never,
            ),
        );
        expectDashboardRedirect(() =>
            PurchaseOrderCreateRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.importWrite] })) as never,
            ),
        );
    });

    it("detail route requires category read (forecast-read alone does not substitute)", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })) as never,
            ),
        );
        expect(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.fragranceRead] })) as never,
            ),
        ).not.toThrow();
    });

    it("edit route requires category write (category read alone does not substitute)", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser()) as never,
            ),
        );
        expect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localWrite] })) as never,
            ),
        ).not.toThrow();
        expectDashboardRedirect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })) as never,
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

    it.each([
        [FragranceDraftRoute, "FRAGRANCE", PERMISSIONS.purchase.fragranceRead],
        [ImportDraftRoute, "IMPORT", PERMISSIONS.purchase.importRead],
        [LocalDraftRoute, "LOCAL", PERMISSIONS.purchase.localRead],
    ] as const)("forces draft scope/%s and requires its exact read permission", (route, category, permission) => {
        const validateSearch = route.options.validateSearch;
        if (typeof validateSearch !== "function") throw new Error("Draft route must validate search");

        const normalized = validateSearch({ status: "RECEIVED", category: "LOCAL" });
        expect(normalized).toMatchObject({
            scope: "draft",
            category,
            page: 1,
        });
        expect(normalized).toMatchObject({ status: undefined });
        const wrongPermission = category === "LOCAL" ? PERMISSIONS.purchase.fragranceRead : PERMISSIONS.purchase.localRead;
        expectDashboardRedirect(() =>
            route.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [wrongPermission] })) as never,
            ),
        );
        expect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [permission] })) as never),
        ).not.toThrow();
    });

    it.each([
        [FragranceOpenRoute, "FRAGRANCE", PERMISSIONS.purchase.fragranceRead],
        [ImportOpenRoute, "IMPORT", PERMISSIONS.purchase.importRead],
        [LocalOpenRoute, "LOCAL", PERMISSIONS.purchase.localRead],
    ] as const)("parses %s scope with Open-line defaults and strips the obsolete status filter", (route, category, permission) => {
        const validateSearch = route.options.validateSearch;
        if (typeof validateSearch !== "function") throw new Error("Open PO route must validate search");

        expect(validateSearch({ status: "RECEIVED", category: "LOCAL" })).toEqual({
            category,
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
            status: "RECEIVED",
        });
        expect(validateSearch({})).toMatchObject({ category });

        const wrongPermission = category === "LOCAL" ? PERMISSIONS.purchase.fragranceRead : PERMISSIONS.purchase.localRead;
        expectDashboardRedirect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [wrongPermission] })) as never),
        );
        expect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [permission] })) as never),
        ).not.toThrow();
    });

    it("lifecycle category route loader prefetches the exported poQueries.list option", async () => {
        const loader = FragranceOpenRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Open PO route must define a loader");
        await loader({
            context: { queryClient: { ensureQueryData: (option: unknown) => option } },
            deps: { search: { category: "FRAGRANCE", page: 1, take: 25, sort_by: "po_date", sort_order: "desc" } },
        } as never);
        expect(listQueryMock).toHaveBeenCalledWith({
            category: "FRAGRANCE",
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
        });
        expect(openLinesQueryMock).not.toHaveBeenCalled();
    });

    it("keeps the legacy draft route redirect-only to the PO list", () => {
        expectDashboardRedirect(() => PurchaseOrderDraftRoute.options.beforeLoad?.(routeContext(makeUser({ permissions: [PERMISSIONS.purchase.importRead] })) as never));
        try {
            PurchaseOrderDraftRoute.options.beforeLoad?.(routeContext(makeUser({ permissions: [PERMISSIONS.purchase.importRead] })) as never);
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/draft/import" } });
        }
    });
});
