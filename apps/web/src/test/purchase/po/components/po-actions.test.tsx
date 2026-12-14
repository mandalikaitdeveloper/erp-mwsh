// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
// cmdk scrolls its active option; jsdom does not implement element scrolling.
HTMLElement.prototype.scrollIntoView = vi.fn();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const orderMock = vi.fn();
const amendMock = vi.fn();
const cancelMock = vi.fn();
const detailMock = vi.fn();
const getRatesMock = vi.fn();

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((resolvePromise) => {
        resolve = resolvePromise;
    });
    return { promise, resolve };
}

vi.mock("@/features/purchase/po/po.service", () => ({
    submitPurchaseOrder: (...args: unknown[]) => orderMock(...args),
    amendPurchaseOrder: (...args: unknown[]) => amendMock(...args),
    cancelPurchaseOrder: (...args: unknown[]) => cancelMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    getPurchaseSettings: () => Promise.resolve({ po_approval_enabled: true }),
    getApprovalPolicy: () => Promise.resolve({ po_approval_enabled: true, revision: "persisted:3" }),
}));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({
    getRates: (...args: unknown[]) => getRatesMock(...args),
}));
// FQ03 (CODE fe r2 F4): mock the feature hook, not the service below it.
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([
        { slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
    ]) };
});
const setAtomMock = vi.fn();
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});

import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { AmendDrawer } from "@/features/purchase/po/components/actions/amend-drawer";
import { CancelDialog } from "@/features/purchase/po/components/actions/cancel-dialog";
import { ITEM_KA06, SHR10_ROLL_LINE_FIELDS, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

async function selectAmendDate(label: string, date: string) {
    fireEvent.click(screen.getByRole("button", { name: label }));
    for (let month = 0; month < 12; month += 1) {
        const day = document.querySelector<HTMLButtonElement>(`button[data-day="${date}"]`);
        if (day && !day.disabled) {
            fireEvent.click(day);
            await waitFor(() => expect(screen.getByRole("button", { name: label }).textContent).not.toContain("Pilih tanggal"));
            await waitFor(() => expect(document.querySelector("button[data-day]")).toBeNull());
            return;
        }
        const navigation = document.querySelector<HTMLButtonElement>(".rdp-button_previous");
        if (!navigation) break;
        fireEvent.click(navigation);
    }
    throw new Error(`Tanggal ${date} tidak ditemukan pada kalender ${label}`);
}

const po: ResponsePurchaseOrderDTO = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL" as const,
    status: "PARTIALLY_RECEIVED" as const,
    currency: "IDR" as const,
    exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 3,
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
        ...SHR10_ROLL_LINE_FIELDS,
        // The cancel dialog still reads `rm` until plan T21 moves it to the item fields.
        rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
        ordered_qty: 10,
        net_received_qty: 5,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 5,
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

type AmendPurchaseOrderPayload = RequestPurchaseOrderAmendDTO;

// A complete DRAFT at version 3 with a destination warehouse, as the submit dialog receives it from the detail.
const submittable: ResponsePurchaseOrderDTO = {
    ...po,
    status: "DRAFT",
    version: 3,
    destination_warehouse: { slug: "wh-rm", name: "Gudang RM" },
    completeness_missing: [],
};

describe("PO lifecycle dialogs", () => {
    const open = true;
    const setOpen = vi.fn();

    beforeEach(() => {
        orderMock.mockReset();
        amendMock.mockReset();
        cancelMock.mockReset();
        detailMock.mockReset();
        getRatesMock.mockReset();
        getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: new Date("2026-11-25T00:00:00Z"), stale: false });
        setOpen.mockReset();
        setAtomMock.mockReset();
    });

    test("order dialog submits expected_version", async () => {
        orderMock.mockResolvedValue({ slug: "po-a" });
        render(<SubmitDialog open={open} onOpenChange={setOpen} po={submittable} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(orderMock).toHaveBeenCalledWith(
            "po-a",
            { expected_version: 3, idempotency_key: expect.stringMatching(UUID_PATTERN), expected_policy_revision: "persisted:3" },
            expect.any(Function),
        ));
        expect(setOpen).toHaveBeenCalledWith(false);
    });

    test("order conflict keeps the dialog open and reload uses the refreshed version", async () => {
        const conflict = new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        orderMock.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ slug: "po-a" });
        detailMock.mockResolvedValue({ ...po, version: 4 });
        render(<SubmitDialog open={open} onOpenChange={setOpen} po={submittable} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByRole("alert")).toBeDefined();
        expect(screen.getByRole("button", { name: "Muat Ulang Data" })).toBeDefined();
        expect(setOpen).not.toHaveBeenCalledWith(false);

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
        await waitFor(() => expect(detailMock).toHaveBeenCalled());
        fireEvent.click(screen.getByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(orderMock).toHaveBeenLastCalledWith("po-a", { expected_version: 4, idempotency_key: expect.stringMatching(UUID_PATTERN), expected_policy_revision: "persisted:3" }, expect.any(Function)));
    });

    test("order reload disables both actions while latest data is loading", async () => {
        const conflict = new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        const latest = deferred<ResponsePurchaseOrderDTO>();
        orderMock.mockRejectedValueOnce(conflict);
        detailMock.mockReturnValue(latest.promise);
        render(<SubmitDialog open={open} onOpenChange={setOpen} po={submittable} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByRole("alert")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));

        expect(screen.getByRole("button", { name: "Muat Ulang Data" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Ajukan approval" }).hasAttribute("disabled")).toBe(true);
        latest.resolve({ ...po, version: 4 });
        await waitFor(() => expect(screen.getByRole("button", { name: "Ajukan approval" }).hasAttribute("disabled")).toBe(false));
    });

    test("order ignores a reload completion after unmount", async () => {
        const conflict = new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        const latest = deferred<ResponsePurchaseOrderDTO>();
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        orderMock.mockRejectedValueOnce(conflict);
        detailMock.mockReturnValue(latest.promise);
        const { unmount } = render(<SubmitDialog open={open} onOpenChange={setOpen} po={submittable} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        unmount();
        latest.resolve({ ...po, version: 4 });
        await latest.promise;

        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });

    test("order 422 shows buyer feedback without stale recovery UI", async () => {
        orderMock.mockRejectedValueOnce(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: [] } }));
        render(<SubmitDialog open={open} onOpenChange={setOpen} po={submittable} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect((await screen.findByRole("alert")).textContent).toMatch(/po belum lengkap/i);
        expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
    });

    test("amend drawer requires a trimmed reason", async () => {
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText(/catatan amend wajib diisi/i)).toBeDefined();
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("amend drawer has reason and delivery date, no notes, and sends only the changed ETA", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        expect(screen.getByLabelText("Catatan perubahan")).toBeDefined();
        expect(screen.getByLabelText("Perkiraan Pengiriman")).toBeDefined();
        expect(screen.queryByLabelText(/^Catatan$/i)).toBeNull();
        expect(screen.getByText(/gunakan batalkan sisa untuk pengurangan/i)).toBeDefined();
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tambah lead time" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-20");
        expect(screen.getByRole("button", { name: "Perkiraan Pengiriman" }).textContent).toContain("20 September 2026");
        expect(document.querySelector('input[type="date"]')).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalled());

        const [, body] = amendMock.mock.calls[0] as [string, AmendPurchaseOrderPayload];
        expect(body).toEqual({ expected_version: 3, reason: "Tambah lead time", expected_delivery_date: "2026-09-20", idempotency_key: expect.any(String) });
        expect("notes" in body).toBe(false);
    });

    test("amend drawer blocks a no-op before calling the API", async () => {
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tanpa perubahan" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Tidak ada perubahan pada PO")).toBeDefined();
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("shared currency control resets price fields and preserves the amend reason", async () => {
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ganti mata uang" } });
        fireEvent.change(screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10"), { target: { value: "125" } });

        fireEvent.click(screen.getByRole("combobox", { name: "Mata uang" }));
        fireEvent.click(await screen.findByRole("option", { name: "USD" }));
        await waitFor(() => expect((screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement).value).toBe(""));
        expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe("Ganti mata uang");

        fireEvent.click(screen.getByRole("combobox", { name: "Mata uang" }));
        fireEvent.click(await screen.findByRole("option", { name: "IDR" }));
        await waitFor(() => expect((screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement).value).toBe("100"));
    });

    test("a rejected currency amend keeps untouched term shares while prices change", async () => {
        getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16000 }, fetched_at: new Date("2026-11-25T00:00:00Z"), stale: false });
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Periksa perubahan", { code: "VALIDATION_ERROR" }));
        const withTerms = { ...po, payment_terms: [1, 2].map((index) => ({ slug: `term-${index}`, percent_of_total: 50, due_date: new Date("2026-12-01"), amount: 500, amount_idr: 500, status: "UNPAID" as const, paid_at: null })) };
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={withTerms} />, { wrapper });
        fireEvent.click(screen.getByRole("combobox", { name: "Mata uang" }));
        fireEvent.click(await screen.findByRole("option", { name: "USD" }));
        fireEvent.change(screen.getByLabelText("Kurs kesepakatan"), { target: { value: "16000" } });
        fireEvent.change(screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10"), { target: { value: "0.5" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ganti mata uang" } });
        await waitFor(() => expect((screen.getByLabelText("Nominal termin 1") as HTMLInputElement).value).toBe("2.5"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Periksa perubahan")).toBeDefined();
        fireEvent.change(screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10"), { target: { value: "0.6" } });
        await waitFor(() => expect((screen.getByLabelText("Nominal termin 1") as HTMLInputElement).value).toBe("3"));
        expect((screen.getByLabelText("Nominal termin 2") as HTMLInputElement).value).toBe("$3,00");
    });

    test("a USD PO amends only its negotiated rate and resends terms rebalanced in IDR", async () => {
        getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16245, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false });
        amendMock.mockResolvedValue({ slug: "po-a" });
        const usdPo: ResponsePurchaseOrderDTO = { ...po, currency: "USD", exchange_rate: 15800, payment_terms: [
            { slug: "term-1", percent_of_total: 100, due_date: new Date("2026-09-15"), amount: 1000, amount_idr: 15_800_000, status: "UNPAID", paid_at: null },
        ] };
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={usdPo} />, { wrapper });
        const rate = screen.getByLabelText("Kurs kesepakatan") as HTMLInputElement;
        expect(rate.value).toBe("15800");
        expect(await screen.findByText("Kurs master: 1 USD = Rp16.245")).toBeDefined();
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Kurs kesepakatan baru" } });
        fireEvent.change(rate, { target: { value: "16000" } });
        expect(screen.getByText(/nominal IDR baris, biaya, dan termin ikut dihitung ulang/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalled());
        const [, body] = amendMock.mock.calls[0] as [string, AmendPurchaseOrderPayload];
        expect(body).toMatchObject({ exchange_rate: 16000, payment_terms: [{ slug: "term-1", amount: 1000 }] });
        expect(body).not.toHaveProperty("currency");
        expect(body).not.toHaveProperty("items");
    });

    test("a server error on exchange_rate shows on the rate field (Codex r1 B-F7)", async () => {
        getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16245, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false });
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["exchange_rate"], message: "Kurs PO IDR selalu 1" }] }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={{ ...po, currency: "USD", exchange_rate: 15800, payment_terms: [] }} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Kurs" } });
        fireEvent.change(screen.getByLabelText("Kurs kesepakatan"), { target: { value: "16000" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Kurs PO IDR selalu 1")).toBeDefined();
        expect(screen.getByLabelText("Kurs kesepakatan").getAttribute("aria-invalid")).toBe("true");
    });

    test("a PAID term locks the negotiated rate", async () => {
        getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16245, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false });
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={{ ...po, currency: "USD", exchange_rate: 15800, payment_status: "PARTIALLY_PAID", payment_terms: [
            { slug: "term-paid", percent_of_total: 100, due_date: new Date("2026-09-15"), amount: 1000, amount_idr: 15_800_000, status: "PAID", paid_at: new Date("2026-09-01") },
        ] }} />, { wrapper });
        expect((screen.getByLabelText("Kurs kesepakatan") as HTMLInputElement).disabled).toBe(true);
        expect(screen.getByText("Ada termin lunas — kurs tidak dapat diganti.")).toBeDefined();
    });

    test("shared charge fields clear switched values and submit the updated charge with balanced terms", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tambah biaya" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah biaya" }));
        // The picker trigger stays disabled until the category list has loaded.
        await waitFor(() => expect(screen.getByRole("combobox", { name: "Jenis biaya 1" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("combobox", { name: "Jenis biaya 1" }));
        fireEvent.click(await screen.findByRole("option", { name: /Biaya lain \(legacy\)/ }));
        fireEvent.change(screen.getByLabelText("Label biaya 1"), { target: { value: "Ongkir" } });
        fireEvent.change(screen.getByLabelText("Nilai biaya 1"), { target: { value: "50" } });
        fireEvent.click(screen.getByRole("combobox", { name: "Tipe biaya 1" }));
        fireEvent.click(await screen.findByRole("option", { name: "Nominal" }));
        expect((screen.getByLabelText("Nilai biaya 1") as HTMLInputElement).value).toBe("50");
        fireEvent.click(screen.getByRole("combobox", { name: "Tipe biaya 1" }));
        fireEvent.click(await screen.findByRole("option", { name: "Persentase" }));
        await waitFor(() => expect((screen.getByLabelText("Nilai biaya 1") as HTMLInputElement).value).toBe(""));
        fireEvent.change(screen.getByLabelText("Nilai biaya 1"), { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah termin" }));
        expect((screen.getByLabelText("Nominal termin 1") as HTMLInputElement).readOnly).toBe(true);
        expect((screen.getByLabelText("Nominal termin 1") as HTMLInputElement).value).toBe("Rp1.100");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalled());
        const [, body] = amendMock.mock.calls[0] as [string, AmendPurchaseOrderPayload];
        expect(body.charges).toEqual([{ label: "Ongkir", charge_type: "PERCENT", percent_value: 10, category_slug: "legacy-other" }]);
        expect(body.payment_terms?.[0]?.amount).toBe(1100);
        expect(body.reason).toBe("Tambah biaya");
    });

    test("amend drawer preserves every payment term slug and sends nominal amounts", async () => {
        amendMock.mockResolvedValue({ slug: "po-a" });
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={{ ...po, payment_status: "PARTIALLY_PAID", payment_terms: [
            { slug: "term-unpaid", percent_of_total: 60, due_date: new Date("2026-09-15"), amount: 600, amount_idr: 600, status: "UNPAID", paid_at: null },
            { slug: "term-paid", percent_of_total: 40, due_date: new Date("2026-10-15"), amount: 400, amount_idr: 400, status: "PAID", paid_at: new Date("2026-09-01") },
        ] }} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Perbarui termin" } });
        await selectAmendDate("Jatuh tempo termin 1", "2026-09-20");
        expect((screen.getByLabelText("Jatuh tempo termin 2") as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(amendMock).toHaveBeenCalled());
        const [, body] = amendMock.mock.calls[0] as [string, AmendPurchaseOrderPayload];
        expect(body.payment_terms).toEqual([
            { slug: "term-unpaid", amount: 600, due_date: "2026-09-20" },
            { slug: "term-paid", amount: 400, due_date: "2026-10-15" },
        ]);
    });

    test("amend conflict keeps the drawer open and reload resets the form with the refreshed version", async () => {
        const conflict = new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        amendMock.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ slug: "po-a" });
        detailMock.mockResolvedValue({ ...po, version: 4 });
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Lama" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-20");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByRole("alert")).toBeDefined();
        expect(setOpen).not.toHaveBeenCalledWith(false);

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
        await waitFor(() => expect(detailMock).toHaveBeenCalled());
        await waitFor(() => expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe(""));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Baru" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-21");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenLastCalledWith("po-a", expect.objectContaining({ expected_version: 4, reason: "Baru", expected_delivery_date: "2026-09-21", idempotency_key: expect.any(String) }), expect.any(Function)));
    });

    test("a stale amend cannot be sent again before the conflict is reloaded", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Revisi" } });
        fireEvent.change(screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10"), { target: { value: "110" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Versi PO ini sudah berubah oleh pengguna lain.")).toBeDefined();
        expect(screen.getByRole("button", { name: "Simpan Perubahan" })).toHaveProperty("disabled", true);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(amendMock).toHaveBeenCalledTimes(1);
    });

    test("amend ignores a reload completion after unmount", async () => {
        const conflict = new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        const latest = deferred<ResponsePurchaseOrderDTO>();
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        amendMock.mockRejectedValueOnce(conflict);
        detailMock.mockReturnValue(latest.promise);
        const { unmount } = render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Perbarui" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-20");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        unmount();
        latest.resolve({ ...po, version: 4 });
        await latest.promise;

        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });

    test("amend 422 shows the expected delivery date error at its field", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            details: [{ path: ["expected_delivery_date"], message: "Tanggal tidak valid" }],
        }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Revisi" } });
        fireEvent.change(screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10"), { target: { value: "110" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        const field = screen.getByText("Perkiraan Pengiriman", { selector: "label" }).parentElement;
        expect(field).not.toBeNull();
        expect(await within(field!).findByText("Tanggal tidak valid")).toBeDefined();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("amend 422 with a mixed mappable/unmappable issue surfaces both the field error and the global message", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            details: [
                { path: ["reason"], message: "Catatan tidak valid" },
                { path: [], message: "PO tidak dapat diamend saat ini" },
            ],
        }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tambah lead time" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-20");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        expect(await screen.findByText("Catatan tidak valid")).toBeDefined();
        expect(await screen.findByText("PO tidak dapat diamend saat ini")).toBeDefined();
    });

    test("amend 422 on a charge category shows the message under that charge", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Jenis biaya tidak valid", {
            details: [{ path: ["charges", 0, "category_slug"], message: "Jenis biaya sudah nonaktif" }],
        }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Tambah biaya" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah biaya" }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: "Jenis biaya 1" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("combobox", { name: "Jenis biaya 1" }));
        fireEvent.click(await screen.findByRole("option", { name: /Biaya lain \(legacy\)/ }));
        fireEvent.change(screen.getByLabelText("Nilai biaya 1"), { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah termin" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        expect(await screen.findByText("Jenis biaya sudah nonaktif")).toBeDefined();
    });

    test("amend 400 on a field the drawer does not render surfaces as a global message", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", {
            details: [{ path: ["payment_terms", 1, "slug"], message: "Identitas termin pembayaran tidak boleh duplikat" }],
        }));
        render(<AmendDrawer open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah ETA" } });
        await selectAmendDate("Perkiraan Pengiriman", "2026-09-20");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        expect(await screen.findByText("Identitas termin pembayaran tidak boleh duplikat")).toBeDefined();
    });

    test("cancel dialog requires a reason", async () => {
        render(<CancelDialog open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        expect(screen.getByLabelText("Catatan pembatalan")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        expect(await screen.findByText("Catatan pembatalan wajib diisi")).toBeDefined();
        expect(cancelMock).not.toHaveBeenCalled();
    });

    test("cancel dialog submits cancellations", async () => {
        cancelMock.mockResolvedValue({ slug: "po-a" });
        render(<CancelDialog open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Kurangi" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(5\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(
            "po-a",
            {
                expected_version: 3,
                reason: "Kurangi",
                cancellations: [{
                    item_slug: "item-1",
                    cancel_qty: 5,
                    allocation_cancellations: [],
                    manual_cancel_qty: 5,
                }],
            },
        ));
    });

    test("cancel conflict stays open and reload regenerates defaults from the refreshed PO", async () => {
        const conflict = Object.assign(new Error("Versi PO sudah berubah"), { status: 409 });
        cancelMock.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ slug: "po-a" });
        detailMock.mockResolvedValue({
            ...po,
            version: 4,
            items: [{ ...(po.items ?? [])[0]!, open_qty: 2 }],
        });
        render(<CancelDialog open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Kurangi" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(5\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        expect(await screen.findByRole("alert")).toBeDefined();
        expect(setOpen).not.toHaveBeenCalledWith(false);

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
        await waitFor(() => expect(screen.getByRole("checkbox", { name: /batalkan sisa \(2\)/i })).toBeDefined());
        expect((screen.getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("");
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Data baru" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(2\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        await waitFor(() => expect(cancelMock).toHaveBeenLastCalledWith("po-a", expect.objectContaining({
            expected_version: 4,
            reason: "Data baru",
            cancellations: [expect.objectContaining({ cancel_qty: 2, manual_cancel_qty: 2 })],
        })));
    });

    test("cancel ignores an old reload after the dialog reopens with a newer PO", async () => {
        const conflict = Object.assign(new Error("Versi PO sudah berubah"), { status: 409 });
        const latest = deferred<ResponsePurchaseOrderDTO>();
        cancelMock.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ slug: "po-a" });
        detailMock.mockReturnValue(latest.promise);
        const { rerender } = render(<CancelDialog open={true} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Lama" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(5\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        expect(await screen.findByRole("alert")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));

        const reopenedPo: ResponsePurchaseOrderDTO = { ...po, version: 7, items: [{ ...(po.items ?? [])[0]!, open_qty: 6 }] };
        rerender(<CancelDialog open={false} onOpenChange={setOpen} po={po} />);
        rerender(<CancelDialog open={true} onOpenChange={setOpen} po={reopenedPo} />);
        await waitFor(() => expect(screen.getByRole("checkbox", { name: /batalkan sisa \(6\)/i })).toBeDefined());
        latest.resolve({ ...po, version: 4, items: [{ ...(po.items ?? [])[0]!, open_qty: 2 }] });

        expect((screen.getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("");
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Baru" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(6\)/i }));
        await waitFor(() => expect(screen.getByRole("checkbox", { name: /batalkan sisa \(6\)/i }).getAttribute("aria-checked")).toBe("true"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        await waitFor(() => expect(cancelMock).toHaveBeenLastCalledWith("po-a", expect.objectContaining({
            expected_version: 7,
            reason: "Baru",
            cancellations: [expect.objectContaining({ cancel_qty: 6, manual_cancel_qty: 6 })],
        })));
    });

    test("cancel ignores a reload completion after unmount", async () => {
        const conflict = Object.assign(new Error("Versi PO sudah berubah"), { status: 409 });
        const latest = deferred<ResponsePurchaseOrderDTO>();
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        cancelMock.mockRejectedValueOnce(conflict);
        detailMock.mockReturnValue(latest.promise);
        const { unmount } = render(<CancelDialog open={open} onOpenChange={setOpen} po={po} />, { wrapper });

        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Kurangi" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(5\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        unmount();
        latest.resolve({ ...po, version: 4 });
        await latest.promise;

        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });

    test("cancel dialog submits only selected lines", async () => {
        cancelMock.mockResolvedValue({ slug: "po-a" });
        const poWithTwoLines: ResponsePurchaseOrderDTO = {
            ...po,
            items: [
                ...(po.items ?? []),
                {
                    ...(po.items ?? [])[0]!,
                    slug: "item-2",
                    item: { id: ITEM_KA06, sku: "KA-0.6MM", name: "Kawat 0.6", type: "RM" as const },
                    rm: { slug: "rm-b", code: "RM-B", name: "RM B", uom: "KG" },
                },
            ],
        };
        render(<CancelDialog open={open} onOpenChange={setOpen} po={poWithTwoLines} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Kurangi satu" } });
        fireEvent.click(screen.getAllByRole("checkbox", { name: /batalkan sisa \(5\)/i })[0]!);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(
            "po-a",
            {
                expected_version: 3,
                reason: "Kurangi satu",
                cancellations: [{
                    item_slug: "item-1",
                    cancel_qty: 5,
                    allocation_cancellations: [],
                    manual_cancel_qty: 5,
                }],
            },
        ));
    });

    test("cancel dialog renders an accessible error when no line is selected", async () => {
        render(<CancelDialog open={open} onOpenChange={setOpen} po={po} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Tidak jadi" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        expect((await screen.findByRole("alert")).textContent).toMatch(/pilih minimal satu baris/i);
        expect(cancelMock).not.toHaveBeenCalled();
    });

    test("cancel-all distributes allocation-first before spilling into manual", async () => {
        cancelMock.mockResolvedValue({ slug: "po-a" });
        const poWithAllocation: ResponsePurchaseOrderDTO = {
            ...po,
            items: [{
                ...(po.items ?? [])[0]!,
                open_qty: 7,
                allocations: [{
                    work_order_id: 501,
                    month: 8,
                    year: 2026,
                    approved_qty: 5,
                    allocated_qty: 5,
                    cancelled_qty: 0,
                    active_qty: 5,
                }],
            }],
        };
        render(<CancelDialog open={open} onOpenChange={setOpen} po={poWithAllocation} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: "Kurangi WO" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /batalkan sisa \(7\)/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Pembatalan" }));
        await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(
            "po-a",
            {
                expected_version: 3,
                reason: "Kurangi WO",
                cancellations: [{
                    item_slug: "item-1",
                    cancel_qty: 7,
                    allocation_cancellations: [{ work_order_id: 501, cancel_qty: 5 }],
                    manual_cancel_qty: 2,
                }],
            },
        ));
    });
});
