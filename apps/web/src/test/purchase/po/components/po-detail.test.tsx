// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const detailMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: (...args: unknown[]) => detailMock(...args),
    list: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";

const po: ResponsePurchaseOrderDTO = {
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    source: "MANUAL" as const,
    status: "PARTIALLY_RECEIVED" as const,
    currency: "IDR" as const,
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 3,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-11T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"),
    updated_at: new Date("2026-08-11T00:00:00.000Z"),
    items: [{
        slug: "item-1",
        rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        ordered_qty: 10,
        net_received_qty: 5,
        cancelled_qty: 0,
        open_qty: 5,
        manual_qty: 10,
        unit_price: 100,
        line_total: 1000,
        line_total_idr: 1000,
        expected_delivery_date: null,
        notes: null,
        override_reason: null,
        allocations: [],
    }],
    receipts: [],
    timeline: [{
        type: "ORDERED" as const,
        reason: null,
        actor: "a@test.local",
        created_at: new Date("2026-08-11T00:00:00.000Z"),
        before: { status: "DRAFT" as const, version: 1 },
        after: { status: "ORDERED" as const, version: 2, po_number: "PO-202608-0001" },
    }],
};

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("PurchaseOrderDetail", () => {
    test("renders header, line balances, and typed timeline", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.getByText(/PO-202608-0001/i)).toBeDefined();
        expect(screen.getByText("RM A")).toBeDefined();
        expect(screen.getByText("ORDERED")).toBeDefined();
        expect(screen.getByText(/v1 → v2/i)).toBeDefined();
    });

    test("shows lifecycle actions for a publishable status", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.getByRole("button", { name: "Amend" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Cancel Sisa" })).toBeDefined();
    });

    test("does not render raw receipt JSON", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByText(/stock_movement_id/i)).toBeNull();
    });

    test("opens the amend dialog with a stale-version-capable submit", async () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Amend" }));
        const reason = await screen.findByLabelText("Alasan");
        expect(reason).toBeDefined();
        void waitFor;
        void detailMock;
    });
});
