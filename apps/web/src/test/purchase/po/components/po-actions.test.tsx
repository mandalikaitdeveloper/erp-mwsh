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

// The menu items navigate: the file has no router, so a stand-in `useNavigate` records the target.
const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useNavigate: () => navigateMock,
}));

import { PurchaseOrderDetailActions } from "@/features/purchase/po/components/po-detail-actions";
import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { AmendDrawer } from "@/features/purchase/po/components/actions/amend-drawer";
import { SHR10_ROLL_LINE_FIELDS, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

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
        expect(await screen.findByText("Versi PO ini sudah berubah.")).toBeDefined();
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

});

// PU2 T17 (draft-flexibility ui.md → PO detail): the menu "Lainnya" of a draft lists the three action pages.
describe("PurchaseOrderDetailActions menu Lainnya (PU2)", () => {
    const draftPo = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({ ...po, status: "DRAFT", po_number: null, priority_summary: "NON_PRIORITY", ...over });
    const renderActions = (target: ResponsePurchaseOrderDTO, canEdit = true) => render(
        <PurchaseOrderDetailActions
            po={target} canEdit={canEdit} canDelete canOrder={false} canPublish={false} approvalEnabled settingsReady settingsError={false}
            onRetrySettings={vi.fn()} canAmend={false} canApprove={false} showApprovalControls={false} onPrint={vi.fn()} onOpenEditor={vi.fn()}
            onOrder={vi.fn()} onApprove={vi.fn()} onRequestCorrection={vi.fn()} onAmend={vi.fn()} onCancel={vi.fn()} onDeleted={vi.fn()}
        />,
        { wrapper },
    );
    const openMenu = async () => {
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        await screen.findAllByRole("menuitem");
    };
    const itemNames = () => screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
    // Selecting an item sends one navigate call; the call is the whole target.
    const targetOf = (name: string) => {
        navigateMock.mockClear();
        fireEvent.click(screen.getByRole("menuitem", { name }));
        expect(navigateMock).toHaveBeenCalledTimes(1);
        return navigateMock.mock.calls[0]![0] as unknown;
    };

    test("a DRAFT lists Ganti Supplier, Gabung Draft, Pisah Draft, and Hapus Draf last", async () => {
        renderActions(draftPo());
        await openMenu();
        const names = itemNames();
        expect(names).toEqual(expect.arrayContaining(["Ganti Supplier", "Gabung Draft", "Pisah Draft"]));
        expect(names.at(-1)).toBe("Hapus Draf");
        expect(names.indexOf("Ganti Supplier")).toBeLessThan(names.indexOf("Gabung Draft"));
        expect(names.indexOf("Gabung Draft")).toBeLessThan(names.indexOf("Pisah Draft"));
    });

    test("the items go to the three pages (AC10 main draft first, AC16)", async () => {
        renderActions(draftPo({ slug: "dpo-7" }));
        await openMenu();
        expect(targetOf("Ganti Supplier")).toEqual({ to: "/purchase/po/$slug/supplier", params: { slug: "dpo-7" } });
        await openMenu();
        expect(targetOf("Gabung Draft")).toEqual({ to: "/purchase/po/merge", search: { drafts: "dpo-7" } });
        await openMenu();
        expect(targetOf("Pisah Draft")).toEqual({ to: "/purchase/po/$slug/split", params: { slug: "dpo-7" }, search: { kind: "lines" } });
    });

    test("AC21: Pisah Priority shows only on a MIXED draft", async () => {
        const { unmount } = renderActions(draftPo());
        await openMenu();
        expect(screen.queryByRole("menuitem", { name: "Pisah Priority" })).toBeNull();
        unmount();
        renderActions(draftPo({ slug: "dpo-8", priority_summary: "MIXED" }));
        await openMenu();
        expect(targetOf("Pisah Priority")).toEqual({ to: "/purchase/po/$slug/split", params: { slug: "dpo-8" }, search: { kind: "priority" } });
    });

    test("Pisah Draft hides on a draft with 0 lines", async () => {
        renderActions(draftPo({ items: [], item_count: 0 }));
        await openMenu();
        expect(screen.queryByRole("menuitem", { name: "Pisah Draft" })).toBeNull();
        expect(screen.getByRole("menuitem", { name: "Gabung Draft" })).toBeDefined();
    });

    test("AC8: on PENDING_APPROVAL Ganti Supplier is disabled with its reason, and the other actions are absent", async () => {
        renderActions(draftPo({ status: "PENDING_APPROVAL" }));
        await openMenu();
        const item = screen.getByRole("menuitem", { name: /Ganti Supplier/ });
        expect(item.getAttribute("aria-disabled")).toBe("true");
        navigateMock.mockClear();
        fireEvent.click(item);
        expect(navigateMock).not.toHaveBeenCalled();
        expect(screen.getByText("PO sedang dalam proses Approval")).toBeDefined();
        expect(screen.queryByRole("menuitem", { name: "Gabung Draft" })).toBeNull();
        expect(screen.queryByRole("menuitem", { name: "Pisah Draft" })).toBeNull();
    });

    test("without the write key the PU2 items are absent", async () => {
        renderActions(draftPo(), false);
        await openMenu();
        for (const name of ["Ganti Supplier", "Gabung Draft", "Pisah Draft", "Pisah Priority"]) expect(screen.queryByRole("menuitem", { name })).toBeNull();
    });

    test("a PO that is not a DRAFT has none of the items", async () => {
        renderActions({ ...po });
        await openMenu();
        for (const name of ["Ganti Supplier", "Gabung Draft", "Pisah Draft", "Pisah Priority"]) expect(screen.queryByRole("menuitem", { name })).toBeNull();
    });

    test("AC21: a DRAFT whose only applicable items are the draft actions still shows the menu with them", async () => {
        render(
            <PurchaseOrderDetailActions
                po={draftPo({ priority_summary: "MIXED" })} canEdit canDelete={false} canOrder={false} canPublish={false} approvalEnabled settingsReady settingsError={false}
                onRetrySettings={vi.fn()} canAmend={false} canApprove={false} showApprovalControls={false} onPrint={vi.fn()} onOpenEditor={vi.fn()}
                onOrder={vi.fn()} onApprove={vi.fn()} onRequestCorrection={vi.fn()} onAmend={vi.fn()} onCancel={vi.fn()} onDeleted={vi.fn()}
            />,
            { wrapper },
        );
        await openMenu();
        expect(itemNames()).toEqual(expect.arrayContaining(["Gabung Draft", "Pisah Draft", "Pisah Priority"]));
        expect(screen.queryByRole("menuitem", { name: "Hapus Draf" })).toBeNull();
    });
});

// PU3 T50 (transaction-control ui.md → PO detail, BR21, AC29): a waiting revision keeps "Ubah PO" and blocks a second cancel.
describe("PurchaseOrderDetailActions with a waiting revision (PU3)", () => {
    const pendingRevision: NonNullable<ResponsePurchaseOrderDTO["pending_revision"]> = {
        slug: "rev-1", type: "AMEND", reason: "Salah input harga", requested_by: "a@test.local", requested_by_name: "Budi",
        requested_at: new Date("2026-12-30T02:10:00.000Z"), viewer_can_decide: false, viewer_can_withdraw: false,
    };
    const ordered = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({ ...po, status: "ORDERED", ...over });
    const onAmend = vi.fn();
    const onCancel = vi.fn();
    const renderActions = (target: ResponsePurchaseOrderDTO) => render(
        <PurchaseOrderDetailActions
            po={target} canEdit={false} canDelete={false} canOrder canPublish={false} approvalEnabled settingsReady settingsError={false}
            onRetrySettings={vi.fn()} canAmend canApprove={false} showApprovalControls={false} onPrint={vi.fn()} onOpenEditor={vi.fn()}
            onOrder={vi.fn()} onApprove={vi.fn()} onRequestCorrection={vi.fn()} onAmend={onAmend} onCancel={onCancel} onDeleted={vi.fn()}
        />,
        { wrapper },
    );
    const openMenu = async () => {
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        await screen.findAllByRole("menuitem");
    };

    test.each(["ORDERED", "PARTIALLY_RECEIVED"] as const)("AC29: on a %s PO with a waiting revision, Ubah PO stays enabled and opens the sheet", (status) => {
        onAmend.mockClear();
        renderActions(ordered({ status, pending_revision: pendingRevision }));
        const button = screen.getByRole("button", { name: "Ubah PO" });
        expect(button.hasAttribute("disabled")).toBe(false);
        fireEvent.click(button);
        expect(onAmend).toHaveBeenCalledTimes(1);
    });

    test("BR21: Batalkan Sisa is disabled with 'Revisi lain masih menunggu persetujuan' and does not open the dialog", async () => {
        onCancel.mockClear();
        renderActions(ordered({ pending_revision: pendingRevision }));
        await openMenu();
        const item = screen.getByRole("menuitem", { name: /Batalkan Sisa/ });
        expect(item.getAttribute("aria-disabled")).toBe("true");
        expect(within(item).getByText("Revisi lain masih menunggu persetujuan")).toBeDefined();
        fireEvent.click(item);
        expect(onCancel).not.toHaveBeenCalled();
    });

    test.each([{ pending_revision: null }, {}])("without a waiting revision (%j) Batalkan Sisa is enabled and opens the dialog", async (patch) => {
        onCancel.mockClear();
        renderActions(ordered(patch));
        await openMenu();
        const item = screen.getByRole("menuitem", { name: "Batalkan Sisa" });
        expect(item.getAttribute("aria-disabled")).toBeNull();
        expect(screen.queryByText("Revisi lain masih menunggu persetujuan")).toBeNull();
        fireEvent.click(item);
        expect(onCancel).toHaveBeenCalledTimes(1);
    });
});

// PU3 T76 (transaction-control ui.md → PO detail): the header decision actions and the WO return item.
describe("PurchaseOrderDetailActions revision decision and WO return (PU3 T76)", () => {
    const pending = (over: Partial<NonNullable<ResponsePurchaseOrderDTO["pending_revision"]>> = {}): NonNullable<ResponsePurchaseOrderDTO["pending_revision"]> => ({
        slug: "rev-1", type: "AMEND", reason: "Salah input harga", requested_by: "a@test.local", requested_by_name: "Budi",
        requested_at: new Date("2026-12-30T02:10:00.000Z"), viewer_can_decide: true, viewer_can_withdraw: false, ...over,
    });
    const withAllocation = {
        "item-1": { source_units: [{ label: "RM Lokal Jan 2027", allocations: [{ work_order_id: 11, allocated_qty: "10" }] }] },
    } as unknown as ResponsePurchaseOrderDTO["recommendation_lines"];
    const onApproveRevision = vi.fn();
    const onReturnRevision = vi.fn();
    const onReturnWorkOrders = vi.fn();
    const renderActions = (target: ResponsePurchaseOrderDTO, extra: { canReturnWorkOrders?: boolean; canDelete?: boolean } = {}) => render(
        <PurchaseOrderDetailActions
            po={target} canEdit canDelete={extra.canDelete ?? true} canOrder={false} canPublish={false} approvalEnabled settingsReady settingsError={false}
            onRetrySettings={vi.fn()} canAmend={false} canApprove={false} showApprovalControls={false} onPrint={vi.fn()} onOpenEditor={vi.fn()}
            onOrder={vi.fn()} onApprove={vi.fn()} onRequestCorrection={vi.fn()} onAmend={vi.fn()} onCancel={vi.fn()} onDeleted={vi.fn()}
            onApproveRevision={onApproveRevision} onReturnRevision={onReturnRevision}
            canReturnWorkOrders={extra.canReturnWorkOrders ?? true} onReturnWorkOrders={onReturnWorkOrders}
        />,
        { wrapper },
    );
    const openMenu = async () => {
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        await screen.findAllByRole("menuitem");
    };
    beforeEach(() => { onApproveRevision.mockClear(); onReturnRevision.mockClear(); onReturnWorkOrders.mockClear(); });

    test("BR21, AC28: Setujui Revisi and Kembalikan Revisi show with viewer_can_decide and call their handlers", () => {
        renderActions({ ...po, status: "ORDERED", pending_revision: pending() });
        fireEvent.click(screen.getByRole("button", { name: "Setujui Revisi" }));
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan Revisi" }));
        expect(onApproveRevision).toHaveBeenCalledTimes(1);
        expect(onReturnRevision).toHaveBeenCalledTimes(1);
    });

    test.each([
        ["viewer_can_decide false", { pending_revision: pending({ viewer_can_decide: false }) }],
        ["no waiting revision", { pending_revision: null }],
        ["pending_revision absent", {}],
    ])("AB1: both revision actions are hidden with %s", (_name, patch) => {
        renderActions({ ...po, status: "ORDERED", ...patch });
        expect(screen.queryByRole("button", { name: "Setujui Revisi" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan Revisi" })).toBeNull();
    });

    test("AB1: both revision actions are hidden under act-as", async () => {
        const { createStore, Provider } = await import("jotai");
        const { actAsTokenAtom } = await import("@/features/auth/auth.store");
        const store = createStore();
        store.set(actAsTokenAtom, "act-as-token");
        render(
            <Provider store={store}>
                <PurchaseOrderDetailActions
                    po={{ ...po, status: "ORDERED", pending_revision: pending() }} canEdit canDelete canOrder={false} canPublish={false} approvalEnabled settingsReady settingsError={false}
                    onRetrySettings={vi.fn()} canAmend={false} canApprove={false} showApprovalControls={false} onPrint={vi.fn()} onOpenEditor={vi.fn()}
                    onOrder={vi.fn()} onApprove={vi.fn()} onRequestCorrection={vi.fn()} onAmend={vi.fn()} onCancel={vi.fn()} onDeleted={vi.fn()}
                    onApproveRevision={onApproveRevision} onReturnRevision={onReturnRevision}
                />
            </Provider>,
            { wrapper },
        );
        expect(screen.queryByRole("button", { name: "Setujui Revisi" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan Revisi" })).toBeNull();
    });

    test("AC13: a DRAFT with a Recommendation allocation lists Kembalikan WO ke PPIC above Hapus Draf and opens the dialog", async () => {
        renderActions({ ...po, status: "DRAFT", po_number: null, recommendation_lines: withAllocation });
        await openMenu();
        const names = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
        expect(names.indexOf("Kembalikan WO ke PPIC")).toBeGreaterThanOrEqual(0);
        expect(names.indexOf("Kembalikan WO ke PPIC")).toBeLessThan(names.indexOf("Hapus Draf"));
        expect(names.at(-1)).toBe("Hapus Draf");
        fireEvent.click(screen.getByRole("menuitem", { name: "Kembalikan WO ke PPIC" }));
        expect(onReturnWorkOrders).toHaveBeenCalledTimes(1);
    });

    test.each([
        ["a draft without a Recommendation allocation", { status: "DRAFT" as const, recommendation_lines: undefined }, true],
        ["a draft whose lines hold no allocation", { status: "DRAFT" as const, recommendation_lines: { "item-1": { source_units: [{ label: "U", allocations: [] }] } } as unknown as ResponsePurchaseOrderDTO["recommendation_lines"] }, true],
        ["a PO that is not a draft", { status: "ORDERED" as const, recommendation_lines: withAllocation }, true],
        ["an account without the write key (BR9 fail-closed)", { status: "DRAFT" as const, recommendation_lines: withAllocation }, false],
    ])("hidden for %s", async (_name, patch, canReturn) => {
        renderActions({ ...po, po_number: null, ...patch }, { canReturnWorkOrders: canReturn });
        await openMenu();
        expect(screen.queryByRole("menuitem", { name: "Kembalikan WO ke PPIC" })).toBeNull();
    });
});
