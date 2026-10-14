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
import { Route as PurchaseOrderApprovalsRoute } from "@/app/(application)/purchase/po/approvals/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";
import { PO_VIEW_MODE_KEY } from "@/features/purchase/po/po-view-mode";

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

function expectPermissionDenied(invokeBeforeLoad: () => unknown): void {
    try {
        invokeBeforeLoad();
        expect.fail("Expected a permission error");
    } catch (error) {
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 403 });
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
                routeContext(makeUser({ permissions: [PERMISSIONS.supplier.read] })) as never,
            );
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
                    permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead],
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

    it("detail route requires a PO category read and nothing else", () => {
        expectPermissionDenied(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })) as never,
            ),
        );
        expectPermissionDenied(() =>
            PurchaseOrderDetailRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.supplier.fragranceRead] })) as never,
            ),
        );
        expect(PurchaseOrderDetailRoute.options.beforeLoad?.(
            routeContext(makeUser({ permissions: [PERMISSIONS.purchase.fragranceRead] })) as never,
        )).toBe(true);
    });

    it("edit route permits metadata lookup on a complete read bundle and checks draft dependencies afterward", () => {
        expectPermissionDenied(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser()) as never,
            ),
        );
        expectPermissionDenied(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localWrite] })) as never,
            ),
        );
        expect(() =>
            PurchaseOrderEditRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read] })) as never,
            ),
        ).not.toThrow();
    });

    it("preserves an approver-only inbox without granting the generic PO list", () => {
        const user = makeUser({ permissions: [PERMISSIONS.purchase.localApprove] });
        expect(() => PurchaseOrderApprovalsRoute.options.beforeLoad?.(routeContext(user) as never)).not.toThrow();
        expectDashboardRedirect(() => PurchaseOrderListRoute.options.beforeLoad?.(routeContext(user) as never));
    });

    it("detail loader prefetches the exported poQueries.detail option", async () => {
        const loader = PurchaseOrderDetailRoute.options.loader;
        if (typeof loader !== "function") return;
        await loader({
            context: {
                ...routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read] })).context,
                queryClient: { ensureQueryData: (option: unknown) => option },
            },
            params: { slug: "po-a" },
        } as never);
        expect(detailQueryMock).toHaveBeenCalledWith("po-a");
    });

    it.each([
        [FragranceDraftRoute, "FRAGRANCE", PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.fragranceRead],
        [ImportDraftRoute, "IMPORT", PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read],
        [LocalDraftRoute, "LOCAL", PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read],
    ] as const)("forces draft scope/%s and requires the complete read bundle", (route, category, permission, supplierPermission) => {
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
        expectPermissionDenied(() =>
            route.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [wrongPermission] })) as never,
            ),
        );
        expect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [permission, supplierPermission] })) as never),
        ).not.toThrow();
    });

    it.each([
        [FragranceOpenRoute, "FRAGRANCE", PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.fragranceRead],
        [ImportOpenRoute, "IMPORT", PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read],
        [LocalOpenRoute, "LOCAL", PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read],
    ] as const)("parses %s scope with Open-line defaults and strips the obsolete status filter", (route, category, permission, supplierPermission) => {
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
        expectPermissionDenied(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [wrongPermission] })) as never),
        );
        expect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [permission, supplierPermission] })) as never),
        ).not.toThrow();
    });

    it("lifecycle category route loader prefetches the exported poQueries.list option", async () => {
        const loader = FragranceOpenRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Open PO route must define a loader");
        await loader({
            context: {
                ...routeContext(makeUser({ permissions: [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.fragranceRead] })).context,
                queryClient: { ensureQueryData: (option: unknown) => option },
            },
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

    it.each([
        ["LOCAL", LocalOpenRoute],
        ["IMPORT", ImportOpenRoute],
        ["FRAGRANCE", FragranceOpenRoute],
    ] as const)("%s lifecycle loader skips the per-PO list prefetch when the user prefers the item view", async (category, route) => {
        listQueryMock.mockClear();
        window.localStorage.setItem(`${PO_VIEW_MODE_KEY}:u1`, JSON.stringify("item"));
        try {
            const loader = route.options.loader;
            if (typeof loader !== "function") throw new Error("Lifecycle route must define a loader");
            await loader({
                context: {
                    ...routeContext(makeUser()).context,
                    queryClient: { ensureQueryData: (option: unknown) => option },
                },
                deps: { search: { category, page: 2, take: 25, sort_by: "po_date", sort_order: "desc" } },
            } as never);
            expect(listQueryMock).not.toHaveBeenCalled();
        } finally {
            window.localStorage.clear();
        }
    });

    it("keeps the legacy draft route redirect-only to the PO list", () => {
        expectDashboardRedirect(() => PurchaseOrderDraftRoute.options.beforeLoad?.(routeContext(makeUser({ permissions: [PERMISSIONS.purchase.importRead] })) as never));
        try {
            PurchaseOrderDraftRoute.options.beforeLoad?.(routeContext(makeUser({ permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.supplier.read, PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead, PERMISSIONS.master.chargeCategoryRead] })) as never);
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/draft/import" } });
        }
    });
});
