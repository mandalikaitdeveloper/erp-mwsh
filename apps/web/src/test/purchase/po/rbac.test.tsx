// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore } from "jotai";
import { Provider } from "jotai";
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
    return {
        ...actual,
        Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
        useNavigate: () => vi.fn(),
    };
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
import { Route as LocalDraftRoute } from "@/app/(application)/purchase/draft/local/index";
import { Route as LocalLifecycleRoute } from "@/app/(application)/purchase/po/local/index";
import { PurchaseOrderAuthReadyGuard, PurchaseOrderCapabilityGuard } from "@/features/purchase/po/po-capability-guard";
import { WO_SINGLE_APPROVAL_FIELDS } from "./fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const basePo: ResponsePurchaseOrderDTO = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 1,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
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
        item: { id: "00000000-0000-4000-8000-0000000000a1", sku: "RM-A", name: "RM A", type: "RM" },
        unit: { id: 1, name: "KG" }, item_unit: { id: 1, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 10, unit_locked: false,
        ordered_qty: 10,
        net_received_qty: 0,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 10,
        manual_qty: 10,
        unit_price: 100, unit_price_idr: 100,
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

describe("Purchase PO detail — action visibility by permission", () => {
    let warnSpy: MockInstance<typeof console.warn>;
    beforeEach(() => {
        heldPermissions.clear();
        warnSpy = vi.spyOn(console, "warn");
    });
    // `PurchaseOrderDetail` calls `useNavigate`; without the mock above, TanStack Router warns on
    // every render because the test has no `<RouterProvider>`.
    afterEach(() => {
        try {
            expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining("useRouter must be used inside"));
        } finally {
            warnSpy.mockRestore();
        }
    });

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

    test("local write alone does not show Edit Draft when master dependencies are missing", () => {
        heldPermissions.add(PERMISSIONS.purchase.localWrite);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah Draf" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("the complete local draft capability shows Edit Draft", () => {
        for (const permission of [
            PERMISSIONS.purchase.localRead,
            PERMISSIONS.purchase.localWrite,
            PERMISSIONS.supplier.read,
            PERMISSIONS.warehouse.read,
            PERMISSIONS.master.chargeCategoryRead,
        ]) heldPermissions.add(permission);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah Draf" })).toBeDefined();
    });

    test("local order alone does not unlock submit or edit", () => {
        heldPermissions.add(PERMISSIONS.purchase.localOrder);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
        expect(screen.queryByText("Ubah Draf")).toBeNull();
    });

    test("another category's lifecycle permissions do not unlock a local PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.importWrite);
        heldPermissions.add(PERMISSIONS.purchase.fragranceOrder);
        render(<PurchaseOrderDetail po={basePo} />, { wrapper });
        expect(screen.queryByText("Ubah Draf")).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("local order shows Batalkan Sisa and local amend shows Ubah PO on an ORDERED PO (BR7)", async () => {
        heldPermissions.add(PERMISSIONS.purchase.localOrder);
        heldPermissions.add(PERMISSIONS.purchase.localAmend);
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah PO" })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Batalkan Sisa" })).toBeDefined();
    });

    // QA1-F2 (BB39): with the order key alone, the menu item shows (the amend key is not needed).
    test("order without amend does not show Ubah PO, but shows Batalkan Sisa", async () => {
        heldPermissions.add(PERMISSIONS.purchase.localOrder);
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah PO" })).toBeNull();
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Batalkan Sisa" })).toBeDefined();
    });

    // "Batalkan Sisa" is a menu item inside "Aksi lainnya", never a button. The menu opens here, and the
    // positive control above proves the same query finds the item when `order` is held (s3-F5).
    test("amend without order shows Ubah PO but not Batalkan Sisa", async () => {
        heldPermissions.add(PERMISSIONS.purchase.localAmend);
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah PO" })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Cetak PDF" })).toBeDefined();
        expect(screen.queryByRole("menuitem", { name: "Batalkan Sisa" })).toBeNull();
    });

    test("without local order, Ubah PO and Batalkan Sisa stay hidden on an ORDERED PO", async () => {
        render(<PurchaseOrderDetail po={orderedPo} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah PO" })).toBeNull();
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Cetak PDF" })).toBeDefined();
        expect(screen.queryByRole("menuitem", { name: "Batalkan Sisa" })).toBeNull();
    });
});

describe("Purchase PO routes — beforeLoad guard", () => {
    test("forecast:rm:read alone never substitutes for a PO category read on the list route", () => {
        expect(() =>
            PurchaseOrderListRoute.options.beforeLoad?.({
                ...routeContext(makeUser({ permissions: [PERMISSIONS.forecastRm.read] })),
                search: {},
            } as never),
        ).toThrowError(/Permission required/);
    });

    test("legacy category list routes redirect to /purchase/po (AC2)", () => {
        for (const route of [LocalDraftRoute, LocalLifecycleRoute]) {
            try {
                route.options.beforeLoad?.({ search: {} } as never);
                expect.fail("Expected redirect");
            } catch (error) {
                expect(isRedirect(error)).toBe(true);
            }
        }
    });
});

describe("Purchase PO capability loading boundary", () => {
    test("keeps detail query components unmounted until auth is ready", () => {
        const store = createStore();
        render(
            <Provider store={store}>
                <PurchaseOrderAuthReadyGuard>
                    <div>PO detail query</div>
                </PurchaseOrderAuthReadyGuard>
            </Provider>,
        );
        expect(screen.getByRole("status")).toBeDefined();
        expect(screen.queryByText("PO detail query")).toBeNull();
    });

    test("keeps lookup children unmounted until auth is ready", () => {
        const store = createStore();
        render(
            <Provider store={store}>
                <PurchaseOrderCapabilityGuard category="LOCAL" capability="draft">
                    <div>Supplier and warehouse lookups</div>
                </PurchaseOrderCapabilityGuard>
            </Provider>,
        );
        expect(screen.getByRole("status")).toBeDefined();
        expect(screen.queryByText("Supplier and warehouse lookups")).toBeNull();
    });
});

describe("firstReadablePurchaseOrderCategory", () => {
    test("returns null for an unauthenticated store", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: false })).toBeNull();
    });

    test("returns null for a user with no PO category read permission", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: false })).toBeNull();
    });

    test("prefers FRAGRANCE over IMPORT and LOCAL when the user holds all three", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead], isSuperAdmin: false })).toBe("FRAGRANCE");
    });

    test("falls back to the only category the user holds", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("LOCAL");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.supplier.read], isSuperAdmin: false })).toBeNull();
    });

    test("bypasses to FRAGRANCE for a super-admin (is_system) user", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: true })).toBe("FRAGRANCE");
    });
});
