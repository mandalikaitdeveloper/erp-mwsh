// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const amendMock = vi.fn();
const itemOptionsMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    amendPurchaseOrder: (...args: unknown[]) => amendMock(...args),
    itemOptions: (...args: unknown[]) => itemOptionsMock(...args),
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
    return { ...actual, useSetAtom: () => notifyMock };
});

import { AmendDrawer } from "@/features/purchase/po/components/actions/amend-drawer";
import { buildPurchaseOrder } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const PENDING = {
    slug: "rev-9", type: "AMEND" as const, reason: "Harga turun", requested_by: "staff@test.local", requested_by_name: "Staff A",
    requested_at: new Date("2027-01-12T00:00:00.000Z"), viewer_can_decide: false, viewer_can_withdraw: true,
};
// Line qty 1.000 at 10.000, a FIXED charge of 500.000: payable 10.500.000 equals the one term.
function amendPo(over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO {
    const po = buildPurchaseOrder({
        status: "ORDERED", itemLines: [{ slug: "poi-1", qty: 1000, price: 10_000 }],
        charges: [{ label: "Ongkos kirim", charge_type: "FIXED", percent_value: null, amount: 500_000 }],
        payment_terms: [{ percent_of_total: 100, due_date: "2027-02-01" }],
    });
    return {
        ...po, slug: "po-a", po_number: "POL20270110001", version: 3, revision_no: 2, no_additional_charges: false, vat_exempt: true,
        items: po.items?.map((item) => ({ ...item, splittable_qty: "800" })),
        payment_terms: po.payment_terms?.map((term) => ({ ...term, amount: 10_500_000, amount_idr: 10_500_000 })),
        ...over,
    };
}

async function selectAmendDate(label: string, date: string) {
    fireEvent.click(screen.getByRole("button", { name: label }));
    for (let month = 0; month < 12; month += 1) {
        const day = document.querySelector<HTMLButtonElement>(`button[data-day="${date}"]`);
        if (day && !day.disabled) {
            fireEvent.click(day);
            await waitFor(() => expect(document.querySelector("button[data-day]")).toBeNull());
            return;
        }
        const navigation = document.querySelector<HTMLButtonElement>(".rdp-button_next");
        if (!navigation) break;
        fireEvent.click(navigation);
    }
    throw new Error(`Tanggal ${date} tidak ditemukan pada kalender ${label}`);
}

const open = (po: ResponsePurchaseOrderDTO) => render(<AmendDrawer open onOpenChange={vi.fn()} po={po} />, { wrapper });
const price = () => screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement;
const APPLIED_HINT = "Perubahan ini langsung berlaku sebagai Rev 3";
const PENDING_HINT = "Perubahan ini menunggu persetujuan Approver PO";
// The date and the numbering controls show only with a number series (the detail sends it for a numbered PO).
const NUMBERED: Partial<ResponsePurchaseOrderDTO> = { number_series: { prefix: "POL", format: "GENERAL" }, number_change_block: null };
const WAITING_HINT = "Revisi lain masih menunggu persetujuan. Hanya ETA, catatan, dan termin tanpa perubahan nilai yang dapat diubah";

describe("AmendDrawer outcome hint (U9, BR20)", () => {
    beforeEach(() => {
        amendMock.mockReset();
        itemOptionsMock.mockReset();
        notifyMock.mockReset();
    });

    test("no hint before a change", () => {
        open(amendPo());
        expect(screen.queryByText(APPLIED_HINT)).toBeNull();
        expect(screen.queryByText(PENDING_HINT)).toBeNull();
    });

    test("AC27: an ETA change shows that it applies at once as the next revision", async () => {
        open(amendPo());
        await selectAmendDate("Perkiraan Pengiriman", "2027-02-10");
        expect(screen.getByText(APPLIED_HINT)).toBeDefined();
        expect(screen.queryByText(PENDING_HINT)).toBeNull();
    });

    test("AC28: a price change shows that it waits for the Approver PO", () => {
        open(amendPo());
        fireEvent.change(price(), { target: { value: "9500" } });
        expect(screen.getByText(PENDING_HINT)).toBeDefined();
        expect(screen.queryByText(APPLIED_HINT)).toBeNull();
    });

    test("an ETA change and a price change together wait for the Approver PO", async () => {
        open(amendPo());
        await selectAmendDate("Perkiraan Pengiriman", "2027-02-10");
        fireEvent.change(price(), { target: { value: "9500" } });
        expect(screen.getByText(PENDING_HINT)).toBeDefined();
    });

    test("AC27: the applied revision toasts its number", async () => {
        amendMock.mockResolvedValue({ ...amendPo(), revision_no: 3, revision_outcome: { revision_slug: "rev-3", type: "AMEND", status: "APPLIED", revision_no: 3 } });
        open(amendPo());
        await selectAmendDate("Perkiraan Pengiriman", "2027-02-10");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Supplier mundur" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]![1]).toMatchObject({ expected_delivery_date: "2027-02-10", reason: "Supplier mundur" });
        expect(amendMock.mock.calls[0]![1]).not.toHaveProperty("items");
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith({ title: "Purchase Order", message: "Rev 3 berlaku" }));
    });

    test("AC28: the pending revision toasts that it waits for the approval", async () => {
        amendMock.mockResolvedValue({ ...amendPo(), revision_outcome: { revision_slug: "rev-9", type: "AMEND", status: "PENDING", revision_no: null } });
        open(amendPo());
        fireEvent.change(price(), { target: { value: "9500" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Harga turun" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith({ title: "Purchase Order", message: "Revisi diajukan untuk persetujuan" }));
    });

    test("a 409 PO_REVISION_PENDING shows the sheet Alert", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(409, "Revisi menunggu", { code: "PO_REVISION_PENDING" }));
        open(amendPo());
        fireEvent.change(price(), { target: { value: "9500" } });
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Harga turun" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        const alert = await screen.findByText("Revisi lain masih menunggu persetujuan");
        expect(alert.closest("[role=alert]")).not.toBeNull();
    });
});

describe("AmendDrawer waiting-revision mode (AC29, AC40)", () => {
    beforeEach(() => {
        amendMock.mockReset();
        itemOptionsMock.mockReset();
        notifyMock.mockReset();
    });

    test("shows its hint, hides Qty ke PO B, and leaves only ETA, notes, and terms editable", () => {
        open(amendPo({ pending_revision: PENDING }));
        expect(screen.getByText(WAITING_HINT)).toBeDefined();
        expect(screen.queryByLabelText("Qty ke PO B SHR-10 Sachet Shrink 10")).toBeNull();
        expect(price().readOnly).toBe(true);
        expect((screen.getByLabelText("Qty pesan SHR-10 Sachet Shrink 10") as HTMLInputElement).readOnly).toBe(true);
        expect((screen.getByRole("combobox", { name: /Mata uang/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).disabled).toBe(false);
        expect((screen.getByRole("button", { name: "Perkiraan Pengiriman" }) as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByLabelText("Jatuh tempo termin 1") as HTMLButtonElement).disabled).toBe(false);
    });

    // BB35 (ui.md:245): while a revision waits, every field except ETA, notes, and terms is read-only. The server refuses the rest (409 PO_REVISION_PENDING).
    test("BB35: the PO date, the numbering radios, the charge flags, and every charge control are disabled", () => {
        open(amendPo({ pending_revision: PENDING, ...NUMBERED }));
        expect((screen.getByRole("button", { name: /Tanggal PO/ }) as HTMLButtonElement).disabled).toBe(true);
        const radios = screen.getAllByRole("radio") as HTMLButtonElement[];
        expect(radios.length).toBeGreaterThan(0);
        for (const radio of radios) expect(radio.disabled).toBe(true);
        expect((screen.getByRole("switch", { name: "Non-PPN" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("switch", { name: "Tanpa biaya tambahan" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Tambah biaya" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Hapus biaya 1" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByLabelText("Label biaya 1") as HTMLInputElement).readOnly).toBe(true);
        expect((screen.getByLabelText("Nilai biaya 1") as HTMLInputElement).readOnly).toBe(true);
        expect((screen.getByRole("combobox", { name: /Tipe biaya 1/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("combobox", { name: /Jenis biaya 1/ }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("BB35: without a waiting revision the same controls stay enabled", () => {
        open(amendPo(NUMBERED));
        expect((screen.getByRole("button", { name: /Tanggal PO/ }) as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByRole("button", { name: "Tambah biaya" }) as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByRole("button", { name: "Hapus biaya 1" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("without a waiting revision the hint is absent", () => {
        open(amendPo());
        expect(screen.queryByText(WAITING_HINT)).toBeNull();
    });

    test("AC40: an ETA change applies at once while a price revision waits", async () => {
        amendMock.mockResolvedValue({ ...amendPo({ pending_revision: PENDING }), revision_no: 3, revision_outcome: { revision_slug: "rev-3", type: "AMEND", status: "APPLIED", revision_no: 3 } });
        open(amendPo({ pending_revision: PENDING }));
        await selectAmendDate("Perkiraan Pengiriman", "2027-02-10");
        expect(screen.getByText(APPLIED_HINT)).toBeDefined();
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Supplier mundur" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        const body = amendMock.mock.calls[0]![1] as Record<string, unknown>;
        expect(Object.keys(body).filter((key) => key !== "idempotency_key").sort()).toEqual(["expected_delivery_date", "expected_version", "reason"]);
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith({ title: "Purchase Order", message: "Rev 3 berlaku" }));
    });
});
