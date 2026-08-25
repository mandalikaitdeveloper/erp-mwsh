// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => (
        <a data-to={to}>{children}</a>
    ),
}));

const basePo = {
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    source: "MANUAL" as const,
    status: "ORDERED" as const,
    version: 2,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-11T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"),
    updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 2,
    ordered_qty: 100,
    net_received_qty: 40,
    cancelled_qty: 0,
    open_qty: 60,
    receipts: [],
    timeline: [],
};

const idrPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    total_amount: 1_000,
    total_amount_idr: 1_000,
};

const usdPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    slug: "po-usd",
    po_number: "PO-202608-0002",
    currency: "USD",
    exchange_rate: 16_250,
    exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"),
    total_amount: 1_000,
    total_amount_idr: 16_250_000,
};

describe("PurchaseOrderListTable", () => {
    test("shows the currency symbol column and currency-aware totals", () => {
        render(
            <PurchaseOrderListTable
                rows={[usdPo, idrPo]}
                total={2}
                page={1}
                pageSize={25}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
            />,
        );

        expect(screen.getByText("Currency")).toBeDefined();
        expect(screen.getByText("$")).toBeDefined();
        expect(screen.getByText("Rp")).toBeDefined();
        expect(screen.getByText("$1.000")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
        expect(screen.getByText("Rp1.000")).toBeDefined();
    });
});

describe("PurchaseOrderListCard", () => {
    test("shows the currency symbol badge and currency-aware total", () => {
        render(<PurchaseOrderListCard po={usdPo} />);

        expect(screen.getByText("$")).toBeDefined();
        expect(screen.getByText("$1.000")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
    });
});
