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

// AC33, AC38, AC39: line qty 10.000 at 1.000 (goods 10.000.000), 5.000 movable, a FIXED charge of 500.000 and a percent charge.
const FIXED = { label: "Ongkos kirim", charge_type: "FIXED" as const, percent_value: null, amount: 500_000 };
const PERCENT = { label: "Biaya admin", charge_type: "PERCENT" as const, percent_value: 2, amount: 200_000 };
function splitPo(charges: Array<typeof FIXED | typeof PERCENT> = [FIXED]): ResponsePurchaseOrderDTO {
    const po = buildPurchaseOrder({ status: "ORDERED", itemLines: [{ slug: "poi-1", qty: 10_000, price: 1000 }], charges, payment_terms: [{ percent_of_total: 100, due_date: "2027-02-01" }] });
    return {
        ...po, slug: "po-a", po_number: "POL20270110001", version: 3, revision_no: 0, no_additional_charges: false, vat_exempt: true,
        items: po.items?.map((item) => ({ ...item, splittable_qty: "5000" })),
        payment_terms: po.payment_terms?.map((term) => ({ ...term, amount: 10_500_000, amount_idr: 10_500_000 })),
    };
}

const qtyInput = () => screen.getByLabelText("Qty ke PO B SHR-10 Sachet Shrink 10") as HTMLInputElement;
const open = (po: ResponsePurchaseOrderDTO) => render(<AmendDrawer open onOpenChange={vi.fn()} po={po} />, { wrapper });
const typeQty = (value: string) => fireEvent.change(qtyInput(), { target: { value } });

describe("AmendDrawer split A/B (U8, U20)", () => {
    beforeEach(() => {
        amendMock.mockReset();
        itemOptionsMock.mockReset();
        notifyMock.mockReset();
    });

    test("AC33: the cell shows the movable quantity and a larger value names the maximum", () => {
        open(splitPo());
        expect(screen.getByText("maks. 5.000")).toBeDefined();
        typeQty("6000");
        expect(screen.getByText("Maksimal 5.000 dapat dipindah")).toBeDefined();
        typeQty("5000");
        expect(screen.queryByText("Maksimal 5.000 dapat dipindah")).toBeNull();
    });

    test("a PO without a movable quantity has no column", () => {
        const po = splitPo();
        open({ ...po, items: po.items?.map(({ splittable_qty: _unused, ...item }) => item) });
        expect(screen.queryByLabelText("Qty ke PO B SHR-10 Sachet Shrink 10")).toBeNull();
    });

    test("a quantity above 0 makes the other fields read-only, says why, and shows the two blocks", () => {
        open(splitPo());
        expect(screen.queryByText("Split diajukan terpisah dari perubahan lain")).toBeNull();
        expect(screen.queryByText("Biaya Tetap")).toBeNull();
        expect(screen.queryByText("Termin PO B")).toBeNull();
        expect((screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement).readOnly).toBe(false);
        typeQty("4000");
        expect(screen.getByText("Split diajukan terpisah dari perubahan lain")).toBeDefined();
        expect(screen.getByText("Biaya Tetap")).toBeDefined();
        expect(screen.getByText("Termin PO B")).toBeDefined();
        expect((screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement).readOnly).toBe(true);
        expect((screen.getByLabelText("Qty pesan SHR-10 Sachet Shrink 10") as HTMLInputElement).readOnly).toBe(true);
        expect(qtyInput().readOnly).toBe(false);
        expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).disabled).toBe(false);
    });

    test("emptying the quantity gives the fields back", () => {
        open(splitPo());
        typeQty("4000");
        typeQty("");
        expect(screen.queryByText("Biaya Tetap")).toBeNull();
        expect((screen.getByLabelText("Harga baru SHR-10 Sachet Shrink 10") as HTMLInputElement).readOnly).toBe(false);
    });

    test("AC38: the default keeps the FIXED charge on PO A; Dibagi shows Rp300.000 on PO A and Rp200.000 on PO B", async () => {
        open(splitPo());
        typeQty("4000");
        expect(screen.getByText("PO A Rp500.000 · PO B Rp0")).toBeDefined();
        fireEvent.click(screen.getByRole("combobox", { name: /Perlakuan Ongkos kirim/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Dibagi" }));
        expect(screen.getByText("PO A Rp300.000 · PO B Rp200.000")).toBeDefined();
        fireEvent.click(screen.getByRole("combobox", { name: /Perlakuan Ongkos kirim/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Pindah ke PO B" }));
        expect(screen.getByText("PO A Rp0 · PO B Rp500.000")).toBeDefined();
    });

    test("a percent charge shows one read-only line", () => {
        open(splitPo([FIXED, PERCENT]));
        typeQty("4000");
        expect(screen.getByText("Biaya persentase berlaku untuk tiap PO")).toBeDefined();
        expect(screen.getAllByRole("combobox", { name: /Perlakuan/ })).toHaveLength(1);
    });

    test("without a percent charge the line is absent", () => {
        open(splitPo());
        typeQty("4000");
        expect(screen.queryByText("Biaya persentase berlaku untuk tiap PO")).toBeNull();
    });

    test("AC39: Atur termin PO B shows the terms editor and no sum error while the terms add up", () => {
        open(splitPo());
        typeQty("4000");
        expect(screen.queryByText("Total termin harus sama dengan nilai PO B")).toBeNull();
        expect((screen.getByRole("radio", { name: "Salin pola PO A" }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true");
        fireEvent.click(screen.getByRole("radio", { name: "Atur termin PO B" }));
        expect(screen.queryByText("Total termin harus sama dengan nilai PO B")).toBeNull();
        expect(screen.getByLabelText("Nominal termin PO B 1")).toBeDefined();
        fireEvent.click(screen.getByRole("radio", { name: "Salin pola PO A" }));
        expect(screen.queryByText("Total termin harus sama dengan nilai PO B")).toBeNull();
    });

    test("BB50: Salin pola PO A shows the hint with the percent pattern of PO A, and Atur hides it", () => {
        open(splitPo());
        typeQty("4000");
        expect(screen.getByText("Termin PO B mengikuti pola PO A (100%)")).toBeDefined();
        fireEvent.click(screen.getByRole("radio", { name: "Atur termin PO B" }));
        expect(screen.queryByText(/Termin PO B mengikuti pola PO A/)).toBeNull();
    });

    test("the split request holds only the split fields", async () => {
        amendMock.mockResolvedValue({ ...splitPo(), revision_outcome: { revision_slug: "rev-1", type: "SPLIT", status: "PENDING", revision_no: null } });
        open(splitPo());
        typeQty("4000");
        fireEvent.click(screen.getByRole("combobox", { name: /Perlakuan Ongkos kirim/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Dibagi" }));
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Pecah kiriman" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        expect(amendMock.mock.calls[0]![0]).toBe("po-a");
        expect(amendMock.mock.calls[0]![1]).toMatchObject({
            expected_version: 3, reason: "Pecah kiriman",
            split_lines: [{ item_slug: "poi-1", quantity: 4000 }],
            split_charges: [{ charge_slug: "poc-0", mode: "DIVIDE" }],
            terms_b: { mode: "COPY_PATTERN" },
        });
        const body = amendMock.mock.calls[0]![1] as Record<string, unknown>;
        expect(Object.keys(body).filter((key) => key !== "idempotency_key").sort()).toEqual(["expected_version", "reason", "split_charges", "split_lines", "terms_b"]);
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith({ title: "Purchase Order", message: "Split A/B diajukan untuk persetujuan" }));
    });

    test("AC33: a 422 PO_SPLIT_QTY_EXCEEDED shows the maximum at the cell", async () => {
        amendMock.mockRejectedValueOnce(new ApiClientError(422, "Qty melebihi batas", {
            code: "PO_SPLIT_QTY_EXCEEDED", details: { lines: [{ item_slug: "poi-1", max_quantity: "3000" }] },
        }));
        open(splitPo());
        typeQty("4000");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Pecah kiriman" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Maksimal 3.000 dapat dipindah")).toBeDefined();
    });

    test("a split without a reason does not send", async () => {
        open(splitPo());
        typeQty("4000");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Catatan amend wajib diisi")).toBeDefined();
        expect(amendMock).not.toHaveBeenCalled();
    });

    test("a quantity above the movable quantity does not send", async () => {
        open(splitPo());
        typeQty("6000");
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Pecah kiriman" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(screen.getAllByText("Maksimal 5.000 dapat dipindah").length).toBeGreaterThan(0));
        expect(amendMock).not.toHaveBeenCalled();
    });
});
