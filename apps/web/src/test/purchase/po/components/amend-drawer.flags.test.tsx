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
        slug: "item-1", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        ordered_qty: 10, net_received_qty: 5, missing_qty: 0, cancelled_qty: 0, open_qty: 5, manual_qty: 10,
        unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
    }],
    receipts: [], timeline: [],
};

const switchOf = (name: string) => screen.getByRole("switch", { name });

describe("AmendDrawer charge flags (AC45 UI)", () => {
    beforeEach(() => amendMock.mockReset());

    test("adding a charge turns 'Tanpa biaya tambahan' off", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={{ ...basePo, no_additional_charges: true, vat_exempt: false }} />, { wrapper });
        expect(switchOf("Tanpa biaya tambahan").getAttribute("aria-checked")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(switchOf("Tanpa biaya tambahan").getAttribute("aria-checked")).toBe("false");
    });

    test("a flag-only change enables save and sends only the changed flag", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={{ ...basePo, no_additional_charges: false, vat_exempt: false }} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Supplier non-PKP" } });
        fireEvent.click(switchOf("Non-PPN"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        const [, body] = amendMock.mock.calls[0] as [string, Record<string, unknown>];
        expect(body).toEqual({ expected_version: 3, reason: "Supplier non-PKP", vat_exempt: true, idempotency_key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/) });
        expect(body).not.toHaveProperty("no_additional_charges");
    });

    test("an unchanged switch state is a no-op and is not sent", async () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={{ ...basePo, no_additional_charges: false, vat_exempt: true }} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tanpa perubahan" } });
        fireEvent.click(switchOf("Non-PPN"));
        fireEvent.click(switchOf("Non-PPN"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Tidak ada perubahan pada PO")).toBeDefined();
        expect(amendMock).not.toHaveBeenCalled();
    });
});
