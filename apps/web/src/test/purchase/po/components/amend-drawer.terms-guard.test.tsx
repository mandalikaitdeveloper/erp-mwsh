// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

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
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { AmendDrawer } from "@/features/purchase/po/components/actions/amend-drawer";
import { SHR10_ROLL_LINE_FIELDS, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const LOW_PAYABLE = "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar.";
const LAST_TERM = "Termin terakhir yang belum dibayar harus lebih dari 0.";

/** One line of 10 x 100 = 1.000, received 5 (floor 6). Term 1 holds `paid`; term 2 holds the rest. */
const poWithPaidTerm = (paid: number): ResponsePurchaseOrderDTO => ResponsePurchaseOrderSchema.parse({
    ...WO_SINGLE_APPROVAL_FIELDS, no_additional_charges: true, vat_exempt: true,
    slug: "po-a", po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL", source: "MANUAL", status: "PARTIALLY_RECEIVED", currency: "IDR", exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 3,
    po_date: "2026-08-11T00:00:00.000Z", expected_delivery_date: null, notes: null,
    total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "PARTIALLY_PAID",
    ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
    created_by: "a@test.local", updated_by: "a@test.local",
    created_at: "2026-08-11T00:00:00.000Z", updated_at: "2026-08-11T00:00:00.000Z",
    item_count: 1, ordered_qty: 0, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    items: [{
        slug: "item-1", ...SHR10_ROLL_LINE_FIELDS,
        ordered_qty: 10, net_received_qty: 5, missing_qty: 0, cancelled_qty: 0, open_qty: 5, manual_qty: 10,
        unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
        qc: { active_incoming_qty: 1, received_qc_qty: 5, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 5, legacy_settled_missing_qty: 0, supplier_open_qty: 5 },
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
    }],
    receipts: [], timeline: [],
    payment_terms: [
        { slug: "pot-1", percent_of_total: (paid / 1000) * 100, due_date: "2026-09-01T00:00:00.000Z", amount: paid, amount_idr: paid, status: "PAID", paid_at: null, planned_amount: paid, planned_amount_idr: paid, paid_amount: paid, paid_amount_idr: paid },
        { slug: "pot-2", percent_of_total: ((1000 - paid) / 1000) * 100, due_date: "2026-10-01T00:00:00.000Z", amount: 1000 - paid, amount_idr: 1000 - paid, status: "UNPAID", paid_at: null, planned_amount: 1000 - paid, planned_amount_idr: 1000 - paid, paid_amount: 0, paid_amount_idr: 0 },
    ],
});

const lowerQuantity = () => {
    fireEvent.change(screen.getByLabelText("Qty pesan SHR-10 Sachet Shrink 10"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Kurangi" } });
};

// QA P1, A13, AC15b: the drawer refuses a save while the term that absorbs the change is 0 or below.
describe("AmendDrawer payment terms guard", () => {
    beforeEach(() => amendMock.mockReset());

    test("a payable below the paid total shows the message under Termin Pembayaran and sends nothing", async () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(800)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).toContain(LOW_PAYABLE);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("a zero last unpaid term shows its own message and sends nothing", async () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(600)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).toContain(LAST_TERM);
        expect(section.textContent).not.toContain(LOW_PAYABLE);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("an earlier unpaid term set to 0 shows the term message and sends nothing", () => {
        const base = poWithPaidTerm(0);
        const unpaid = base.payment_terms![1]!;
        const order = ResponsePurchaseOrderSchema.parse({
            ...base,
            payment_terms: [
                { ...unpaid, slug: "pot-1", amount: 500, amount_idr: 500, planned_amount: 500, planned_amount_idr: 500 },
                { ...unpaid, slug: "pot-2", amount: 500, amount_idr: 500, planned_amount: 500, planned_amount_idr: 500 },
            ],
        });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={order} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Nominal termin 1"), { target: { value: "0" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah termin" } });
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).toContain("Nominal termin yang belum dibayar harus lebih dari 0.");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("a payable above the paid total shows no message", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(400)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).not.toContain(LOW_PAYABLE);
        expect(section.textContent).not.toContain(LAST_TERM);
    });

    // Live QA rerun P1: the absorbing term never shows a negative number as a valid value.
    test("a payable below the paid total shows no negative amount or percent for the absorbing term", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(800)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).not.toMatch(/-\d/);
        expect((screen.getByLabelText("Nominal termin 2") as HTMLInputElement).value).toBe("-");
    });

    // Live QA rerun 2 P1: while the payable message shows, no term shows a number percent (no value above 100).
    test("a payable below the paid total shows a dash instead of every term percent", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(800)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).toContain(LOW_PAYABLE);
        expect(section.textContent).not.toMatch(/\d%/);
        expect(section.textContent).toContain("- dari tagihan supplier");
    });

    test("a valid payable keeps the percent of every term", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(400)} />, { wrapper });
        lowerQuantity();
        const section = screen.getByRole("region", { name: "Termin pembayaran" });
        expect(section.textContent).toContain("66,67% dari tagihan supplier");
    });

    // Live QA rerun P2: an invalid save attempt must not leave a stale message once the value is valid again.
    test("invalid, then valid: the message clears and one save sends the valid payload", async () => {
        amendMock.mockResolvedValue({ sent: true });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={poWithPaidTerm(800)} />, { wrapper });
        lowerQuantity();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        // The live message and the save-attempt message are two alerts.
        await waitFor(() => expect(screen.getAllByText(LOW_PAYABLE).length).toBeGreaterThan(0));
        expect(amendMock).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText("Qty pesan SHR-10 Sachet Shrink 10"), { target: { value: "9" } });
        expect(document.body.textContent).not.toContain(LOW_PAYABLE);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(document.body.textContent).not.toContain(LOW_PAYABLE);
    });
});
