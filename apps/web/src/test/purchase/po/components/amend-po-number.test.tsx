// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { useState } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { PurchaseOrderCommand, PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";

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
import { SHR10_ROLL_LINE_FIELDS, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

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
        slug: "item-1", ...SHR10_ROLL_LINE_FIELDS,
        ordered_qty: 10, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 10, manual_qty: 10,
        unit_price: 100, unit_price_idr: 100, line_total: 1000, line_total_idr: 1000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
    }],
    receipts: [], timeline: [],
    number_change_block: null,
    number_series: { prefix: "POL", format: "GENERAL" },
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
describe("AmendDrawer section Tanggal dan Nomor PO", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-25T03:00:00Z"));
        amendMock.mockReset();
    });

    // po-date-lock BR4 (AC9): a WO PO gets the same helper; no WO month locks the picker.
    test("a WO PO shows the up-to-current-month helper under Tanggal PO", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ source: "FORECAST_WORK_ORDER" })} />, { wrapper });

        expect(poDateField().textContent).toContain("Boleh bulan lalu s.d. November 2026");
    });
    afterEach(() => {
        cleanup();
        onlineManager.setOnline(true);
        vi.useRealTimers();
    });

    test("a pre-send identity change shows a failure without sending an amend", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const store = createStore();
        const user = { id: "a", email: "a@test.local", status: "ACTIVE" as const, role: "STAFF" as const, permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
        store.set(currentUserAtom, user);
        render(<Provider store={store}><QueryClientProvider client={client}><AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} /></QueryClientProvider></Provider>);
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        pickDay("2026-10-31");
        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        act(() => store.set(currentUserAtom, { ...user, id: "b" }));
        onlineManager.setOnline(true);
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.status).toBe("error"));
        expect(within(await screen.findByRole("alert")).getByText("Sesi berubah. Muat ulang halaman.")).toBeDefined();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("a missing number series shows the reload note while other fields stay editable", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ number_series: undefined })} />, { wrapper });
        expect(screen.getByText("Muat ulang halaman untuk mengubah tanggal dan nomor PO.")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan")).toHaveProperty("disabled", false);
    });

    test("a missing fragrance prefix shows its note and leaves the reason editable", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ category: "FRAGRANCE", number_series: null })} />, { wrapper });
        expect(screen.getByText("Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem.")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
        expect(screen.queryByRole("radiogroup", { name: "Penomoran PO" })).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan")).toHaveProperty("disabled", false);
    });

    test("a conforming number does not offer Format baru", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ po_number: "POL20261103007" })} />, { wrapper });
        expect(screen.queryByRole("radio", { name: "Pakai format baru" })).toBeNull();
        expect(screen.getByRole("radio", { name: "Isi urutan manual" })).toBeDefined();
        expect(screen.getByRole("radio", { name: "Pertahankan nomor", checked: true })).toBeDefined();
        expect(screen.queryByRole("textbox", { name: "Urutan PO" })).toBeNull();
    });

    test("the down arrow selects the next numbering mode and reveals its input", async () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo({ po_number: "POL20261103007" })} />, { wrapper });
        const keep = screen.getByRole("radio", { name: "Pertahankan nomor" });
        act(() => keep.focus());
        fireEvent.keyDown(keep, { key: "ArrowDown" });
        const manual = await screen.findByRole("radio", { name: "Isi urutan manual", checked: true });
        fireEvent.keyUp(manual, { key: "ArrowDown" });
        expect(document.activeElement).toBe(manual);
        expect(screen.getByRole("textbox", { name: "Urutan PO" })).toBeDefined();
    });

    test("Format baru resets to Otomatis when the date changes (AC62)", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("radio", { name: "Pakai format baru" }));
        pickDay("2026-10-31");
        expect(screen.getByRole("radio", { name: "Buat nomor otomatis", checked: true })).toBeDefined();
        expect(screen.queryByRole("radio", { name: "Pakai format baru" })).toBeNull();
    });

    test("Format baru sends the automatic choice and an idempotency key", async () => {
        amendMock.mockResolvedValueOnce({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("radio", { name: "Pakai format baru" }));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Format baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]?.[1]).toEqual({ expected_version: 3, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" }, idempotency_key: expect.any(String) });
    });

    test("a confirmed rejection reuses the key when form-only edits leave the request unchanged", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Periksa data", { code: "VALIDATION_ERROR" })).mockResolvedValueOnce({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        pickDay("2026-10-31");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Periksa data")).toBeDefined();
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Urutan PO" }), { target: { value: "123" } });
        fireEvent.click(screen.getByRole("radio", { name: "Buat nomor otomatis" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(2));
        expect(amendMock.mock.calls[0]?.[1]).toEqual(amendMock.mock.calls[1]?.[1]);
    });

    test.each(["PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_ORDER_NUMBER_TAKEN"])("%s without a field shows the server message in the sheet", async (code) => {
        amendMock.mockRejectedValueOnce(new ApiClientError(409, "Nomor tidak tersedia", { code }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        pickDay("2026-10-31");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Nomor tidak tersedia")).toBeDefined();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    });

    test("a taken automatic number with a root path stays visible in the sheet alert", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(409, "Nomor PO sudah dipakai", { code: "PURCHASE_ORDER_NUMBER_TAKEN", details: [{ path: ["po_number_change"], message: "Nomor PO sudah dipakai" }] }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("radio", { name: "Pakai format baru" }));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Format baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Nomor PO sudah dipakai")).toBeDefined();
    });

    test("a number mode validation error describes the radio group error", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["po_number_change"], message: "Pilihan tidak valid" }] }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("radio", { name: "Pakai format baru" }));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Format baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Pilihan tidak valid")).toBeDefined();
        const group = screen.getByRole("radiogroup", { name: "Penomoran PO" });
        expect(group.getAttribute("aria-invalid")).toBe("true");
        expect(document.getElementById(group.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Pilihan tidak valid");
    });

    test("a sequence validation path in automatic mode remains visible in the sheet alert", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["po_number_change", "sequence"], message: "Urutan tidak valid" }] }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("radio", { name: "Pakai format baru" }));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Format baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Urutan tidak valid")).toBeDefined();
    });

    test("a lost answer keeps the sheet read-only and replays the same key and body", async () => {
        amendMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ slug: "po-a" });
        const close = vi.fn();
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            return <AmendDrawer open onOpenChange={close} po={numberedPo({ number_series: { prefix: "POL", format: "GENERAL" } })} slot={slot} />;
        }
        render(<Harness />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(within(screen.getByRole("radiogroup", { name: "Penomoran PO" })).getAllByRole("radio").every((option) => option.hasAttribute("disabled"))).toBe(true);
        expect(screen.getByLabelText("Catatan perubahan").closest("fieldset")?.disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(2));
        expect(amendMock.mock.calls[0]?.[1]).toEqual(amendMock.mock.calls[1]?.[1]);
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    });

    test("a readable rejected resend stays uncertain and displays its message", async () => {
        amendMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "TOO_MANY_REQUESTS" }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Terlalu banyak permintaan")).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });

    test("a document-locked term rejection unlocks an uncertain amend", async () => {
        amendMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockRejectedValueOnce(new ApiClientError(400, "Termin memiliki dokumen", { code: "PAYMENT_TERM_HAS_DOCUMENTS" }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Termin memiliki dokumen")).toBeDefined();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan").closest("fieldset")?.disabled).toBe(false);
        expect(screen.getByRole("button", { name: "Simpan Perubahan" })).toHaveProperty("disabled", false);
    });

    test("a remounted sheet restores the pending form and blocks resend after access is denied", async () => {
        amendMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            const [shown, setShown] = useState(true);
            return <><button type="button" onClick={() => setShown(!shown)}>Toggle test sheet</button>{shown && <AmendDrawer open onOpenChange={setShown} po={numberedPo()} slot={slot} />}</>;
        }
        render(<Harness />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah tanggal" } });
        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByText("Toggle test sheet"));
        fireEvent.click(screen.getByText("Toggle test sheet"));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe("Ubah tanggal");
        expect(screen.getByRole("status", { name: "Nomor setelah disimpan" }).textContent).toContain("POL20261031…");
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
    });

    test("a hidden first-send rejection restores the original reason and its field error", async () => {
        let reject: ((error: Error) => void) | undefined;
        amendMock.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
        const original = numberedPo();
        const changed = { ...original, version: 4 };
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            const [shown, setShown] = useState(true);
            const [detail, setDetail] = useState(original);
            return <><button type="button" onClick={() => { setDetail(changed); setShown(!shown); }}>Toggle test sheet</button>{shown && <AmendDrawer open onOpenChange={setShown} po={detail} slot={slot} />}</>;
        }
        render(<Harness />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Alasan asli" } });
        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        fireEvent.click(screen.getByText("Toggle test sheet"));
        await act(async () => { reject?.(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["reason"], message: "Alasan ditolak" }] })); });
        fireEvent.click(screen.getByText("Toggle test sheet"));
        expect(await screen.findByText("Alasan ditolak")).toBeDefined();
        expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe("Alasan asli");
        expect(screen.getByRole("button", { name: "Tanggal PO" }).textContent).toContain("31 Oktober 2026");
        expect(screen.getByText(/Versi 3/)).toBeDefined();
    });

    test("puts the section first in the sheet, before Detail perubahan", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        const section = screen.getByRole("heading", { name: "Tanggal dan Nomor PO" });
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
        expect(screen.queryByRole("radiogroup", { name: "Penomoran PO" })).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan")).toHaveProperty("disabled", false);
    });

    test("previews the automatic number of the new month when the PO date moves to another month (AC14)", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");

        expect(screen.getByRole("status", { name: "Nomor setelah disimpan" }).textContent).toBe("POL20261031… (nomor baru otomatis saat disimpan)");
    });

    test("a changed day in the same month previews an automatic number", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-11-20");

        expect(within(poDateField()).queryByText(/nomor baru otomatis/)).toBeNull();
        expect(screen.getByRole("status", { name: "Nomor setelah disimpan" }).textContent).toContain("POL20261120…");
    });

    test("manual mode sends the typed sequence with the new date", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        expect(screen.getByRole("textbox", { name: "Urutan PO" }).parentElement?.textContent).toContain("POL20261031");
        const preview = screen.getByRole("status", { name: "Nomor setelah disimpan" });
        expect(preview.textContent).toBe("");
        fireEvent.change(screen.getByRole("textbox", { name: "Urutan PO" }), { target: { value: "050" } });
        expect(preview.textContent).toBe("POL20261031050");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]![1]).toMatchObject({ po_date: "2026-10-31", po_number_change: { mode: "MANUAL", sequence: "050" }, idempotency_key: expect.any(String) });
    });

    // BR6 (ui.md Manual number input): the input keeps digits only and stops at six characters.
    test("the manual number input keeps three digits and drops non-digits", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        const input = screen.getByRole("textbox", { name: "Urutan PO" }) as HTMLInputElement;
        expect(input.maxLength).toBe(3);
        fireEvent.change(input, { target: { value: "12a34b5678" } });
        expect(input.value).toBe("123");
    });

    // BR13: a sequence outside 001–999 is a field error, and no request is sent.
    test.each(["", "1", "000"])("manual sequence %j shows a field error and sends nothing", async (digits) => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        if (digits !== "") fireEvent.change(screen.getByRole("textbox", { name: "Urutan PO" }), { target: { value: digits } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        const input = screen.getByRole("textbox", { name: "Urutan PO" });
        const error = await screen.findByText("Isi 3 digit urutan (001–999)");
        expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(error.id);
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(screen.getByRole("status", { name: "Nomor setelah disimpan" }).textContent).toBe("");
        expect(screen.queryByText("Periksa data amend")).toBeNull();
        expect(amendMock).not.toHaveBeenCalled();

        fireEvent.change(input, { target: { value: "005" } });
        expect(screen.queryByText("Isi 3 digit urutan (001–999)")).toBeNull();
        expect(input.getAttribute("aria-invalid")).toBeNull();
        expect(screen.getByRole("status", { name: "Nomor setelah disimpan" }).textContent).toBe("POL20261031005");
    });

    test("a taken manual number shows Nomor PO sudah dipakai on the number field, not a stale notice (AC66)", async () => {
        const message = "Nomor PO sudah dipakai";
        amendMock.mockRejectedValue(new ApiClientError(409, message, { code: "PURCHASE_ORDER_NUMBER_TAKEN", details: [{ path: ["po_number_change", "sequence"], message }] }));
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Urutan PO" }), { target: { value: "005" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "PO Open Oktober" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        const error = await screen.findByText(message);
        expect(screen.getByRole("textbox", { name: "Urutan PO" }).getAttribute("aria-describedby")?.split(" ")).toContain(error.id);
    });

    // The summary previews the prefix and the digits typed so far.
    test("the summary previews the typed partial sequence", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");
        fireEvent.click(screen.getByRole("radio", { name: "Isi urutan manual" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Urutan PO" }), { target: { value: "12" } });

        const summary = screen.getByLabelText("Ringkasan amend");
        expect(summary.textContent).toContain("PO-202611-0007 → POL2026103112");
    });

    test("the summary lists the PO date and the PO number as before and after values", () => {
        render(<AmendDrawer open onOpenChange={vi.fn()} po={numberedPo()} />, { wrapper });

        pickDay("2026-10-31");

        const summary = screen.getByLabelText("Ringkasan amend");
        expect(within(summary).getByText("Tanggal PO")).toBeDefined();
        expect(summary.textContent).toContain("03 Nov 2026 → 31 Okt 2026");
        expect(within(summary).getByText("Nomor PO")).toBeDefined();
        expect(summary.textContent).toContain("PO-202611-0007 → POL20261031… (nomor baru otomatis saat disimpan)");
    });
});
