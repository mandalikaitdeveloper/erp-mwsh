// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";

const detailMock = vi.fn();

vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseOrderDetail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/purchase/po/components/form/po-editor", () => ({
    PurchaseOrderEditor: () => <div data-testid="po-editor" />,
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: string; to: string; params?: { slug: string } }) => (
        <a href={to.replace("$slug", params?.slug ?? "$slug")}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
    useParams: () => ({ slug: "po-a" }),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

import { PurchaseOrderEditPage } from "@/features/purchase/po/components/po-edit";

const po = (status: ResponsePurchaseOrderDTO["status"]): ResponsePurchaseOrderDTO => ({
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status,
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
    ordered_qty: 10,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 10,
    items: [],
    receipts: [],
    timeline: [],
});

describe("PurchaseOrderEditPage", () => {
    beforeEach(() => detailMock.mockReset());

    function renderEditPage() {
        const store = createStore();
        store.set(currentUserAtom, {
            id: "u1",
            email: "editor@example.test",
            status: "ACTIVE",
            role: "STAFF",
            permissions: [
                PERMISSIONS.purchase.localRead,
                PERMISSIONS.purchase.localWrite,
                PERMISSIONS.supplier.read,
                PERMISSIONS.warehouse.read,
                PERMISSIONS.inventory.rmRead,
                PERMISSIONS.master.chargeCategoryRead,
            ],
            profile: { first_name: "Editor", last_name: null, photo: null },
        });
        return render(<Provider store={store}><PurchaseOrderEditPage /></Provider>);
    }

    test("shows an ordered PO as read-only with a link to its detail", () => {
        detailMock.mockReturnValue({ data: po("ORDERED"), isLoading: false, isError: false });

        renderEditPage();

        expect(screen.getByText(/hanya draft yang dapat diedit/i)).toBeDefined();
        expect(screen.getByRole("link", { name: /lihat detail po/i }).getAttribute("href")).toBe("/purchase/po/po-a");
        expect(screen.queryByTestId("po-editor")).toBeNull();
        expect(screen.queryByRole("button", { name: /simpan draft/i })).toBeNull();
    });

    test("shows a cancelled PO as read-only and keeps the lifecycle list route", () => {
        detailMock.mockReturnValue({ data: po("CANCELLED"), isLoading: false, isError: false });

        renderEditPage();

        expect(screen.getByText(/hanya draft yang dapat diedit/i)).toBeDefined();
        expect(screen.getByRole("link", { name: /kembali ke daftar/i }).getAttribute("href")).toBe("/purchase/po/local");
        expect(screen.queryByTestId("po-editor")).toBeNull();
    });

    test("Kembali ke Daftar targets the PO's own category open list for a non-draft PO", () => {
        detailMock.mockReturnValue({ data: po("ORDERED"), isLoading: false, isError: false });

        renderEditPage();

        expect(screen.getByRole("link", { name: /kembali ke daftar/i }).getAttribute("href")).toBe("/purchase/po/local");
    });

    test("mounts the editor for a draft PO", () => {
        detailMock.mockReturnValue({ data: po("DRAFT"), isLoading: false, isError: false });

        renderEditPage();

        expect(screen.getByTestId("po-editor")).toBeDefined();
        expect(screen.getByRole("link", { name: /kembali ke daftar/i }).getAttribute("href")).toBe("/purchase/draft/local");
    });
});
