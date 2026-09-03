// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { firstReadablePurchaseOrderCategory, poPermission } from "@/features/purchase/po/po-permissions";

/**
 * Real gating tests for the Purchase PO frontend, replacing a prior version
 * of this file that only asserted `Set` membership on permission-key
 * constants — that never rendered a component or route guard, so it would
 * still pass even if every `<Can>`/`has()` check were deleted. Route-guard
 * (`beforeLoad`) coverage for list/create/detail/edit lives in
 * `routes.test.ts`; this file covers the remaining gap: component-level
 * action visibility for poCreate/poOrder, which `po-detail.test.tsx` does
 * not exercise (it only covers receipt/reverse gating).
 */

const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
}));
vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    create: vi.fn(),
    reverse: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, Link: ({ children }: { children: ReactNode }) => <a>{children}</a> };
});
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as PurchaseOrderCreateRoute } from "@/app/(application)/purchase/po/create";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const basePo: ResponsePurchaseOrderDTO = {
    slug: "po-a",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 1,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    payment_status: "UNPAID",
    ordered_by: null,
    ordered_at: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"),
    updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 1,
    ordered_qty: 0,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 0,
    items: [{
        slug: "item-1",
        rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        ordered_qty: 10,
        net_received_qty: 0,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 10,
        manual_qty: 10,
        unit_price: 100,
        line_total: 1000,
        line_total_idr: 1000,
        expected_delivery_date: null,
        estimated_arrival_date: null,
        notes: null,
        override_reason: null,
        allocations: [],
    }],
    receipts: [],
    timeline: [],
};

const orderedPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    status: "ORDERED",
    po_number: "PO-202608-0001",
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-11T00:00:00.000Z"),
};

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

describe("Purchase PO detail — action visibility by permission", () => {
    beforeEach(() => heldPermissions.clear());

    test("a DRAFT PO with no permissions shows no draft-editor or lifecycle actions", () => {
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.queryByText("Edit Draft")).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("the PO category selects the lifecycle permission exhaustively", () => {
        expect(poPermission("FRAGRANCE", "receive")).toBe(PERMISSIONS.purchase.fragranceReceive);
        expect(poPermission("IMPORT", "delete")).toBe(PERMISSIONS.purchase.importDelete);
        expect(poPermission("LOCAL", "order")).toBe(PERMISSIONS.purchase.localOrder);
    });

    test("local write alone shows Edit Draft but not Order", () => {
        heldPermissions.add(PERMISSIONS.purchase.localWrite);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Edit Draft" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("local order alone shows Order but not Edit Draft", () => {
        heldPermissions.add(PERMISSIONS.purchase.localOrder);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(screen.queryByText("Edit Draft")).toBeNull();
    });

    test("another category's lifecycle permissions do not unlock a local PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.importWrite);
        heldPermissions.add(PERMISSIONS.purchase.fragranceOrder);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.queryByText("Edit Draft")).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("local order shows Amend and Cancel Sisa on an ORDERED PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.localOrder);
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Amend" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Cancel Sisa" })).toBeDefined();
    });

    test("without local order, Amend and Cancel Sisa stay hidden on an ORDERED PO", () => {
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Amend" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Cancel Sisa" })).toBeNull();
    });
});

describe("Purchase PO routes — beforeLoad guard", () => {
    test("forecast:rm:read alone never substitutes for a PO category read on the list route", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })) as never,
            ),
        );
    });

    test("the legacy generic create route always redirects to category Draft navigation", () => {
        expectDashboardRedirect(() =>
            PurchaseOrderCreateRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })) as never,
            ),
        );
    });
});

describe("firstReadablePurchaseOrderCategory", () => {
    test("returns null for an unauthenticated store", () => {
        const store = createStore();
        expect(firstReadablePurchaseOrderCategory(store)).toBeNull();
    });

    test("returns null for a user with no PO category read permission", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser());
        expect(firstReadablePurchaseOrderCategory(store)).toBeNull();
    });

    test("prefers FRAGRANCE over IMPORT and LOCAL when the user holds all three", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({
            permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead],
        }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("FRAGRANCE");
    });

    test("falls back to the only category the user holds", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.purchase.localRead] }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("LOCAL");
    });

    test("bypasses to FRAGRANCE for a super-admin (is_system) user", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ is_system: true }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("FRAGRANCE");
    });
});
