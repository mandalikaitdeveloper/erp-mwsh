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
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import { Route as PurchaseOrderApprovalsRoute } from "@/app/(application)/purchase/po/approvals/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";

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

    it("index route opens Semua kategori without a redirect when the URL has no category", () => {
        expect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })),
                search: {},
            } as never),
        ).not.toThrow();
    });

    it("index route validates the WO period keys, keeps legacy filters, and drops the removed WO Siap Dibeli keys", () => {
        const validate = PurchaseOrderListRoute.options.validateSearch as (search: unknown) => Record<string, unknown>;
        const parsed = validate({ category: "LOCAL", status: "ORDERED", wo_search: "kertas", wo_page: 2, wo_month: 11, wo_year: 2026 });
        expect(parsed).toMatchObject({ category: "LOCAL", status: "ORDERED", wo_month: 11, wo_year: 2026 });
        expect(parsed).not.toHaveProperty("wo_search");
        expect(parsed).not.toHaveProperty("wo_page");
        expect(() => validate({ wo_month: 0 })).toThrow();
    });

    it("index route rejects unreadable category with 403 (AC1, AB1)", () => {
        // User has only LOCAL read permission
        expectPermissionDenied(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })),
                search: { category: "FRAGRANCE" },
            } as never),
        );
    });

    it("index route allows accessible category (AC1)", () => {
        expect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })),
                search: { category: "LOCAL", status: "DRAFT" },
            } as never),
        ).not.toThrow();
    });

    it("index route rejects user with no PO read permission with 403", () => {
        expectPermissionDenied(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(makeUser({ permissions: [PERMISSIONS.supplier.read] })),
                search: {},
            } as never),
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

    it("preserves an approver-only inbox without granting the generic PO list", () => {
        const user = makeUser({ permissions: [PERMISSIONS.purchase.localApprove] });
        expect(() => PurchaseOrderApprovalsRoute.options.beforeLoad?.(routeContext(user) as never)).not.toThrow();
        expectPermissionDenied(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(user),
                search: {},
            } as never),
        );
    });

    it.each([
        [FragranceDraftRoute, "FRAGRANCE"],
        [ImportDraftRoute, "IMPORT"],
        [LocalDraftRoute, "LOCAL"],
    ] as const)("old draft route %s redirects to /purchase/po with category %s and status DRAFT (AC2)", (route, category) => {
        try {
            route.options.beforeLoad?.({ search: { search: "test-query" } } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({
                options: {
                    to: "/purchase/po",
                    search: { search: "test-query", category, status: "DRAFT" },
                },
            });
        }
    });

    it.each([
        [FragranceOpenRoute, "FRAGRANCE"],
        [ImportOpenRoute, "IMPORT"],
        [LocalOpenRoute, "LOCAL"],
    ] as const)("old po route %s redirects to /purchase/po with category %s (AC2)", (route, category) => {
        try {
            route.options.beforeLoad?.({ search: { search: "order-query", status: "ORDERED" } } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({
                options: {
                    to: "/purchase/po",
                    search: { search: "order-query", category, status: "ORDERED" },
                },
            });
        }
    });

    it.each([
        [FragranceOpenRoute, "FRAGRANCE"],
        [ImportOpenRoute, "IMPORT"],
        [LocalOpenRoute, "LOCAL"],
    ] as const)("old po route %s opens the Dipesan tab when the link has no status (sidebar link)", (route, category) => {
        try {
            route.options.beforeLoad?.({ search: {} } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({
                options: {
                    to: "/purchase/po",
                    search: { category, status: "ORDERED" },
                },
            });
        }
    });

    it.each([
        [FragranceOpenRoute, "FRAGRANCE"],
        [ImportOpenRoute, "IMPORT"],
        [LocalOpenRoute, "LOCAL"],
        [FragranceDraftRoute, "FRAGRANCE"],
        [ImportDraftRoute, "IMPORT"],
        [LocalDraftRoute, "LOCAL"],
        [PurchaseOrderDraftRoute, undefined],
    ] as const)("old route %s drops page and take from the redirect (infinite list, FD04)", (route, category) => {
        try {
            route.options.beforeLoad?.({ search: { page: 1, take: 100, search: "kertas" } } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            const search = (error as { options: { search: Record<string, unknown> } }).options.search;
            expect(search).toMatchObject({ search: "kertas", ...(category && { category }) });
            expect(search).not.toHaveProperty("page");
            expect(search).not.toHaveProperty("take");
        }
    });

    it("keeps the legacy draft index route redirecting to /purchase/po with status DRAFT (AC2)", () => {
        try {
            PurchaseOrderDraftRoute.options.beforeLoad?.({ search: { supplier_slug: "sup-1" } } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({
                options: {
                    to: "/purchase/po",
                    search: { supplier_slug: "sup-1", status: "DRAFT" },
                },
            });
        }
    });
});
