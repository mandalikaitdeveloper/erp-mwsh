// @vitest-environment jsdom
// PU3 T57 (BR19, BR21, BR25, AC7, AC27, AC28, AC34): the read-only panel "Perbandingan Revisi" and "Cetak Usulan".
import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type {
    PurchaseOrderRevisionPrintModelDTO,
    ResponsePurchaseOrderRevisionDetailDTO,
} from "@erp/shared/purchase/po/revision/revision.schema";
import { buildPurchaseOrder } from "../fixtures";

const print = vi.hoisted(() => ({ printProposedPurchaseOrder: vi.fn(async () => undefined) }));
vi.mock("@/features/purchase/po/components/po-print", () => ({ printProposedPurchaseOrder: print.printProposedPurchaseOrder }));

import { RevisionComparePanel } from "@/features/purchase/po/revision/components/revision-compare-panel";

const po = { ...buildPurchaseOrder({ status: "ORDERED" }), revision_no: 0 };
const model: PurchaseOrderRevisionPrintModelDTO = { header: {}, lines: [], charges: [], payment_terms: [] };

const detail = (over: Partial<ResponsePurchaseOrderRevisionDetailDTO> = {}): ResponsePurchaseOrderRevisionDetailDTO => ({
    slug: "rev-1",
    type: "AMEND",
    status: "PENDING",
    revision_no: null,
    reason: "Salah input harga",
    requested_by: "budi@example.test",
    requested_by_name: "Budi",
    requested_at: new Date("2026-12-30T02:10:00.000Z"),
    decided_by: null,
    decided_by_name: null,
    decided_at: null,
    close_reason: null,
    child_po: null,
    changes: [],
    proposed: model,
    split: null,
    viewer_can_decide: true,
    viewer_can_withdraw: false,
    ...over,
});

const splitRead: NonNullable<ResponsePurchaseOrderRevisionDetailDTO["split"]> = {
    lines: [{ item_slug: "item-a", item_name: "Botol 30 ml", unit: "pcs", quantity_a: "5000", quantity_b: "3000" }],
    charges: [{ charge_slug: "poc-1", label: "Ongkir", charge_type: "FIXED", mode: "DIVIDE", amount_a: 100000, amount_b: 50000 }],
    terms_b_mode: "COPY_PATTERN",
    terms_b: [
        { percent_of_total: 30, due_date: new Date("2027-01-10T00:00:00.000Z"), amount: 900000 },
        { percent_of_total: 70, due_date: new Date("2027-02-09T00:00:00.000Z"), amount: 2100000 },
    ],
    proposed_b: model,
};

const renderPanel = (props: Partial<React.ComponentProps<typeof RevisionComparePanel>> = {}) =>
    render(
        <RevisionComparePanel open onOpenChange={vi.fn()} po={po} revision={detail()} isLoading={false} isError={false} onRetry={vi.fn()} {...props} />,
    );

const group = (name: string): HTMLElement => screen.getByRole("region", { name });

afterEach(() => vi.clearAllMocks());

describe("RevisionComparePanel", () => {
    test("AC27: an ETA change shows 'ETA 1 Feb 2027 → 10 Feb 2027' under Header", () => {
        renderPanel({
            revision: detail({
                status: "APPLIED", revision_no: 1, proposed: null,
                changes: [{ group: "HEADER", key: "expected_delivery_date", label: "ETA", line_slug: null, before: "2027-02-01", after: "2027-02-10" }],
            }),
        });
        expect(screen.getByRole("dialog").textContent).toContain("Rev 1");
        const header = group("Header");
        expect(within(header).getByText("ETA")).toBeTruthy();
        expect(header.textContent).toContain("1 Feb 2027");
        expect(header.textContent).toContain("10 Feb 2027");
        expect(header.textContent).toContain("1 Feb 2027 → 10 Feb 2027");
    });

    test("AC28: a pending row shows 'Usulan Rev 1' and 'Rp10.000 → Rp9.500' under Baris", () => {
        renderPanel({
            revision: detail({
                changes: [{ group: "LINE", key: "unit_price", label: "Botol 30 ml · Harga", line_slug: "poi-a", before: 10000, after: 9500 }],
            }),
        });
        expect(screen.getByRole("dialog").textContent).toContain("Usulan Rev 1");
        expect(screen.getByRole("dialog").textContent).toContain("Menunggu Persetujuan");
        expect(screen.getByRole("dialog").textContent).toContain("Salah input harga");
        expect(group("Baris").textContent).toContain("Rp10.000 → Rp9.500");
    });

    test("BB34: a line row reads '<item> · <field>' even when the wire label is '<field> <item>'", () => {
        renderPanel({
            revision: detail({
                changes: [
                    { group: "LINE", key: "unit_price", label: "Harga KERTAS TESTER BESAR HOLY SWEET @150", line_slug: "poi-a", before: 10000, after: 9500 },
                    { group: "LINE", key: "cancelled_qty", label: "Qty batal Botol 30 ml", line_slug: "poi-b", before: 0, after: 5 },
                ],
            }),
        });
        const text = group("Baris").textContent ?? "";
        expect(text).toContain("KERTAS TESTER BESAR HOLY SWEET @150 · Harga");
        expect(text).toContain("Botol 30 ml · Qty batal");
        expect(text).not.toContain("Harga KERTAS");
    });

    test("BR19: groups follow Header, Baris, Biaya, Termin and an empty group is not shown", () => {
        renderPanel({
            revision: detail({
                changes: [
                    { group: "TERM", key: "amount", label: "Termin 2 · Jumlah", line_slug: null, before: 7000000, after: 6650000 },
                    { group: "CHARGE", key: "amount", label: "Ongkir · Jumlah", line_slug: null, before: 100000, after: 120000 },
                ],
            }),
        });
        const names = screen.getAllByRole("region").map((node) => node.getAttribute("aria-label"));
        expect(names).toEqual(["Biaya", "Termin"]);
        expect(group("Termin").textContent).toContain("Rp7.000.000 → Rp6.650.000");
        expect(group("Biaya").textContent).toContain("Rp100.000 → Rp120.000");
    });

    test("AC34: a split row shows PO A and PO B columns, the charge amounts, and the PO B terms", () => {
        renderPanel({ revision: detail({ type: "SPLIT", split: splitRead }) });
        const lines = group("Baris");
        expect(within(lines).getByRole("columnheader", { name: "PO A" })).toBeTruthy();
        expect(within(lines).getByRole("columnheader", { name: "PO B" })).toBeTruthy();
        expect(lines.textContent).toContain("Botol 30 ml");
        expect(lines.textContent).toContain("5.000");
        expect(lines.textContent).toContain("3.000");
        const charges = group("Biaya");
        expect(within(charges).getByRole("columnheader", { name: "PO A" })).toBeTruthy();
        expect(charges.textContent).toContain("Ongkir");
        expect(charges.textContent).toContain("Rp100.000");
        expect(charges.textContent).toContain("Rp50.000");
        const terms = group("Termin PO B");
        expect(terms.textContent).toContain("30%");
        expect(terms.textContent).toContain("10 Jan 2027");
        expect(terms.textContent).toContain("Rp900.000");
        expect(terms.textContent).toContain("70%");
        expect(terms.textContent).toContain("Rp2.100.000");
    });

    test("BR21: Cetak Usulan shows for a pending AMEND and prints one document from the proposed state", async () => {
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: "Cetak Usulan" }));
        expect(print.printProposedPurchaseOrder).toHaveBeenCalledWith(po, { proposed: model, split: null });
    });

    test("BR25: Cetak Usulan of a pending SPLIT passes the split, so it prints two documents", () => {
        renderPanel({ revision: detail({ type: "SPLIT", split: splitRead }) });
        fireEvent.click(screen.getByRole("button", { name: "Cetak Usulan" }));
        expect(print.printProposedPurchaseOrder).toHaveBeenCalledWith(po, { proposed: model, split: splitRead });
    });

    test.each([
        ["an applied row", detail({ status: "APPLIED", revision_no: 1, proposed: null })],
        ["a returned row", detail({ status: "RETURNED", proposed: null })],
        ["a pending cancel of the remainder", detail({ type: "CANCEL_REMAINDER", proposed: null })],
    ])("Cetak Usulan is hidden for %s", (_name, revision) => {
        renderPanel({ revision });
        expect(screen.queryByRole("button", { name: "Cetak Usulan" })).toBeNull();
    });

    test("ui.md → States: loading shows skeleton groups, error shows the Alert with Coba Lagi, and no change shows the empty text", () => {
        const onRetry = vi.fn();
        const { unmount } = renderPanel({ revision: undefined, isLoading: true });
        expect(screen.getByTestId("revision-compare-loading")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Cetak Usulan" })).toBeNull();
        unmount();

        const failed = renderPanel({ revision: undefined, isError: true, onRetry });
        expect(screen.getByRole("alert").textContent).toContain("Perbandingan gagal dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
        failed.unmount();

        renderPanel();
        expect(screen.getByText("Tidak ada perubahan nilai")).toBeTruthy();
    });

    test("DS-F04: the panel is read-only and closes with Tutup", () => {
        const onOpenChange = vi.fn();
        renderPanel({ onOpenChange });
        expect(screen.queryByRole("textbox")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});
