// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
import { detail } from "@/features/purchase/po/po.service";
import { WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ detail: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => (
        <a data-to={to}>{children}</a>
    ),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

const basePo = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL" as const,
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
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 60,
    receipts: [],
    timeline: [],
};

const idrPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    total_amount: 1_000,
    total_amount_idr: 1_000, supplier_payable_amount: 1_000, supplier_payable_amount_idr: 1_000,
    subtotal_amount: 1_000,
    subtotal_amount_idr: 1_000,
    payment_status: "UNPAID",
};

const usdPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    slug: "po-usd",
    po_number: "PO-202608-0002",
    currency: "USD",
    exchange_rate: 16_250,
    exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"), exchange_rate_history_id: null, rate_locked: false,
    total_amount: 1_000,
    total_amount_idr: 16_250_000, supplier_payable_amount: 1_000, supplier_payable_amount_idr: 16_250_000,
    subtotal_amount: 1_000,
    subtotal_amount_idr: 16_250_000,
    payment_status: "UNPAID",
};

describe("PurchaseOrderListTable", () => {
    test("keeps the endpoint order for PO numbers", () => {
        const numbers = ["FOM03122026-027", "POI20261203001", "POL20261203001", "POL20261204001"];
        const rows = numbers.map((po_number, index) => ({ ...idrPo, slug: `po-${index}`, po_number }));
        const { container } = render(<PurchaseOrderListTable rows={rows} total={4} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        const shown = [...container.querySelectorAll("tbody tr")].map((row) => numbers.find((number) => row.textContent?.includes(number)));
        expect(shown).toEqual(numbers);
    });
    test("keeps a nonalphabetical endpoint order without client sorting", () => {
        const numbers = ["POL20261204001", "FOM03122026-027", "POL20261203001", "POI20261203001"];
        const rows = numbers.map((po_number, index) => ({ ...idrPo, slug: `po-${index}`, po_number }));
        const { container } = render(<PurchaseOrderListTable rows={rows} total={4} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        const shown = [...container.querySelectorAll("tbody tr")].map((row) => numbers.find((number) => row.textContent?.includes(number)));
        expect(shown).toEqual(numbers);
    });
    test("loads the selected PO items only when its item dialog is opened", async () => {
        vi.mocked(detail).mockResolvedValue({
            ...idrPo,
            items: ["RM A", "RM B"].map((name, index) => ({
                slug: `item-${index}`, item: { id: `00000000-0000-4000-8000-00000000000${index}`, sku: `RM-${index}`, name, type: "RM" }, unit: { id: 11, name: "Pcs" },
                item_unit: { id: 11, name: "Pcs" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 50, unit_locked: false,
                ordered_qty: 50, net_received_qty: 20, missing_qty: 0, cancelled_qty: 0, open_qty: 30,
                manual_qty: 50, unit_price: 10, unit_price_idr: 10, line_total: 500, line_total_idr: 500,
                expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
            })),
        });
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={queryClient}>
                <PurchaseOrderListTable rows={[idrPo]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />
            </QueryClientProvider>,
        );
        expect(detail).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Lihat 2 item PO PO-202608-0001" }));
        await waitFor(() => expect(screen.getByText("RM A")).toBeDefined());
        expect(screen.getByText("RM B")).toBeDefined();
        expect(detail).toHaveBeenCalledWith("po-a");
        expect(screen.getByRole("columnheader", { name: "Open" })).toBeDefined();
        queryClient.clear();
    });

    test("numeric columns align right and the PO number is the bold first data column (DS-G02, DS-G03)", () => {
        const { container } = render(
            <PurchaseOrderListTable rows={[idrPo]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />,
        );
        const cells = [...container.querySelectorAll("tbody tr:first-child td")];
        const first = cells.find((cell) => cell.textContent?.includes("PO-202608-0001"));
        // The identifier is the first data column: only a row-selection cell may come before it.
        expect(cells.slice(0, cells.indexOf(first!)).every((cell) => (cell.textContent ?? "").trim() === "")).toBe(true);
        const numeric = ["100", "40", "60"].map((value) => screen.getAllByText(value).find((node) => node.closest("td")));
        for (const node of numeric) expect(node?.className).toMatch(/text-right/);
        const total = screen.getByText("Rp1.000");
        expect(total.closest("div")?.className).toMatch(/text-right/);
        expect(total.className).toContain("tabular-nums");
    });

    test("shows currency-aware totals", () => {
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

        expect(screen.getByText("$1.000,00")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
        expect(screen.getByText("Rp1.000")).toBeDefined();
    });

    test("marks a draft that still has open approval corrections", () => {
        render(
            <PurchaseOrderListTable
                rows={[{ ...idrPo, status: "DRAFT", correction_requested: true }]}
                total={1}
                page={1}
                pageSize={25}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
            />,
        );

        expect(screen.getByLabelText("PO perlu koreksi")).toBeDefined();
    });
});

describe("PurchaseOrderListCard", () => {
    test("shows the currency symbol badge and currency-aware total", () => {
        render(<PurchaseOrderListCard po={usdPo} />);

        expect(screen.getByText("$")).toBeDefined();
        expect(screen.getByText("$1.000,00")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
    });

    test("QA Q4 (BR14): on the tab Terbuka the card shows Estimasi Selesai as dd/MM/yyyy, or LT belum diisi", () => {
        const view = render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: new Date("2027-03-31T00:00:00.000Z") }} showEstimate />);
        expect(screen.getByText("Estimasi Selesai").parentElement?.textContent).toContain("31/03/2027");
        view.unmount();
        render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: null }} showEstimate />);
        expect(screen.getByText("Estimasi Selesai").parentElement?.textContent).toContain("LT belum diisi");
    });

    test("the other tabs show no Estimasi Selesai on the card", () => {
        render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: new Date("2027-03-31T00:00:00.000Z") }} />);
        expect(screen.queryByText("Estimasi Selesai")).toBeNull();
    });

    test("marks a draft that still has an open approval correction", () => {
        render(<PurchaseOrderListCard po={{ ...idrPo, status: "DRAFT", correction_requested: true }} />);

        expect(screen.getByLabelText("PO perlu koreksi")).toBeDefined();
    });
});
