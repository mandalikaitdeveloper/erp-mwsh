// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const amendMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    amendPurchaseOrder: (...args: unknown[]) => amendMock(...args),
    detail: () => Promise.resolve(null),
    getPurchaseSettings: () => Promise.resolve({ po_approval_enabled: true }),
}));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({
    getRates: () => Promise.resolve({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: new Date(), stale: false }),
}));
// FQ03 (CODE fe r2 F4): mock the feature hook, not the service below it.
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { AmendDrawer } from "@/features/purchase/po/components/actions/amend-drawer";
import { WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const basePo: ResponsePurchaseOrderDTO = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a", po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL", source: "MANUAL", status: "PARTIALLY_RECEIVED", currency: "IDR", exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 3,
    po_date: new Date("2026-08-11T00:00:00.000Z"), expected_delivery_date: null, notes: null,
    total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID",
    ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
    created_by: "a@test.local", updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"), updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 1, ordered_qty: 0, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    items: [{
        slug: "item-1", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG", item_kind: "ROLE", fg_role: false },
        ordered_qty: 10, net_received_qty: 5, missing_qty: 0, cancelled_qty: 0, open_qty: 5, manual_qty: 10,
        unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
        qc: { active_incoming_qty: 1, received_qc_qty: 5, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 5, legacy_settled_missing_qty: 0, supplier_open_qty: 5 },
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
    }],
    receipts: [], timeline: [],
};

// Hotfix 2026-11-04: an open PO line can change its ordered quantity in the amend drawer.
describe("AmendDrawer ordered quantity", () => {
    beforeEach(() => amendMock.mockReset());

    test("a quantity change sends ordered_qty and moves the line total", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={{ ...basePo, no_additional_charges: true, vat_exempt: true }} />, { wrapper });
        expect(screen.getByText(/Minimal 6/)).toBeDefined();
        fireEvent.change(screen.getByLabelText("Qty pesan RM-A RM A"), { target: { value: "12" } });
        fireEvent.change(screen.getByLabelText("Alasan Perubahan"), { target: { value: "Supplier tambah" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]![1]).toMatchObject({ items: [{ item_slug: "item-1", ordered_qty: 12 }] });
        expect(amendMock.mock.calls[0]![1].items[0]).not.toHaveProperty("unit_price");
    });

    test("a quantity below the floor shows the error and does not send", async () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={{ ...basePo, no_additional_charges: true, vat_exempt: true }} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Qty pesan RM-A RM A"), { target: { value: "5" } });
        fireEvent.change(screen.getByLabelText("Alasan Perubahan"), { target: { value: "Kurangi" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Qty minimal 6")).toBeDefined();
        expect(await screen.findByText("Periksa qty item")).toBeDefined();
        expect(amendMock).not.toHaveBeenCalled();
    });
});
