// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";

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
// FQ03: mock the feature hook, not the service below it.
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

// A numbered ORDERED PO of November 2026 without receipts: the date and number section is active.
const numberedPo = (overrides: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a", po_number: "PO-202611-0007",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL", source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 3,
    po_date: new Date("2026-11-03T00:00:00.000Z"), expected_delivery_date: null, notes: null,
    total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID",
    ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
    created_by: "a@test.local", updated_by: "a@test.local",
    created_at: new Date("2026-11-03T00:00:00.000Z"), updated_at: new Date("2026-11-03T00:00:00.000Z"),
    item_count: 1, ordered_qty: 0, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    items: [{
        slug: "item-1", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        ordered_qty: 10, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 10, manual_qty: 10,
        unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
    }],
    receipts: [], timeline: [],
    number_change_block: null,
    po_date_rule: { kind: "UP_TO_MONTH", month: 11, year: 2026 },
    retired_po_numbers: [],
    ...overrides,
});

// The PO date field: the wrapper div that holds its label and its error text.
const poDateField = (): HTMLElement => {
    const label = screen.getByText("Tanggal PO", { selector: "label" });
    if (!label.parentElement) throw new Error("PO date field has no wrapper");
    return label.parentElement;
};

// Picks a day in the calendar that the picker shows. The picker opens on the current month (November 2026).
const pickDay = (iso: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Tanggal PO" }));
    const cell = document.querySelector<HTMLButtonElement>(`td[data-day="${iso}"] button`);
    if (!cell) throw new Error(`day ${iso} is not in the calendar`);
    fireEvent.click(cell);
};

// Amend PO number section (BR6–BR14). Clock is pinned to 2026-11-25 (business month November 2026).
describe("AmendDrawer section Tanggal & Nomor PO", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-25T03:00:00Z"));
        amendMock.mockReset();
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    test("puts the section first in the sheet, before Detail perubahan", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        const section = screen.getByText("Tanggal & Nomor PO");
        const details = screen.getByText("Detail perubahan");
        expect(section.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    // AC15, AC16 (BR6): each block shows its own note, hides the date and number controls, and keeps the other sections active.
    test.each([
        ["STATUS", "Tanggal dan nomor PO hanya bisa diubah saat status Ordered."],
        ["HAS_RECEIPT", "Tanggal dan nomor PO tidak bisa diubah: PO sudah punya penerimaan."],
        ["HAS_QC_INCOMING", "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming."],
    ] as const)("blocked %s shows its note, hides the date and number controls, and keeps Catatan perubahan enabled", (block, text) => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ number_change_block: block })} />, { wrapper });

        expect(screen.getByText(text)).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: "Isi nomor manual" })).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan")).toHaveProperty("disabled", false);
    });

    test("previews the automatic number of the new month when the PO date moves to another month (AC14)", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");

        expect(screen.getByText("PO-202610-… (nomor baru otomatis saat disimpan)")).toBeDefined();
    });

    test("keeps the current number when the PO date stays in its month (AC19)", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-11-20");

        expect(within(poDateField()).queryByText(/nomor baru otomatis/)).toBeNull();
        expect(screen.getByText("PO-202611-0007")).toBeDefined();
    });

    test("the manual toggle shows the fixed prefix of the picked month and sends the typed number (AC20)", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("checkbox", { name: "Isi nomor manual" }));
        // The prefix sits in the same control row as the six-digit input.
        expect(screen.getByLabelText("Enam digit nomor PO").parentElement?.textContent).toContain("PO-202610-");
        fireEvent.change(screen.getByLabelText("Enam digit nomor PO"), { target: { value: "000050" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]![1]).toMatchObject({ po_date: "2026-10-31", po_number: "PO-202610-000050" });
    });

    // BR6 (ui.md Manual number input): the input keeps digits only and stops at six characters.
    test("the manual number input keeps six digits, drops non-digits and stops at six characters", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("checkbox", { name: "Isi nomor manual" }));
        const input = screen.getByLabelText("Enam digit nomor PO") as HTMLInputElement;
        expect(input.maxLength).toBe(6);
        fireEvent.change(input, { target: { value: "12a34b5678" } });
        expect(input.value).toBe("123456");
    });

    // AC13 (BR6, ui.md Field error, client): fewer than six digits is a field error, and no request is sent.
    test.each(["", "1", "1234"])("the manual toggle with %j digits shows Isi 6 digit nomor PO on the field and sends nothing", async (digits) => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("checkbox", { name: "Isi nomor manual" }));
        if (digits !== "") fireEvent.change(screen.getByLabelText("Enam digit nomor PO"), { target: { value: digits } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        const field = screen.getByLabelText("Enam digit nomor PO").parentElement;
        expect(await within(field!).findByText("Isi 6 digit nomor PO")).toBeDefined();
        expect(screen.queryByText("Periksa data amend")).toBeNull();
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("a taken manual number shows Nomor PO sudah dipakai on the number field, not a stale notice (AC22)", async () => {
        const message = "Nomor PO sudah dipakai";
        amendMock.mockRejectedValue(new ApiClientError(409, message, { details: [{ path: ["po_number"], message }] }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("checkbox", { name: "Isi nomor manual" }));
        fireEvent.change(screen.getByLabelText("Enam digit nomor PO"), { target: { value: "000005" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        const field = screen.getByLabelText("Enam digit nomor PO").parentElement;
        expect(await within(field!).findByText(message)).toBeDefined();
    });

    // Q3 (live QA): the summary shows the prefix until six digits are typed, not the partial number.
    test("the summary keeps the prefix while the manual number has four digits (Q3)", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("checkbox", { name: "Isi nomor manual" }));
        fireEvent.change(screen.getByLabelText("Enam digit nomor PO"), { target: { value: "1234" } });

        const summary = screen.getByLabelText("Ringkasan amend");
        expect(summary.textContent).toContain("PO-202611-0007 → PO-202610-…");
        expect(summary.textContent).not.toContain("PO-202610-1234");
    });

    test("the summary lists the PO date and the PO number as before and after values", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");

        const summary = screen.getByLabelText("Ringkasan amend");
        expect(within(summary).getByText("Tanggal PO")).toBeDefined();
        expect(summary.textContent).toContain("03 Nov 2026 → 31 Okt 2026");
        expect(within(summary).getByText("Nomor PO")).toBeDefined();
        expect(summary.textContent).toContain("PO-202611-0007 → PO-202610-… (otomatis)");
    });
});
