// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { POPaymentTermsCard, type POPaymentTermsCardProps } from "@/features/purchase/po/components/po-payment-terms-card";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildLedgerPurchaseOrder } from "../fixtures";

const grants = new Set<string>(["purchase:po:local:pay", "purchase:po:local:document"]);
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => grants.has(key), hasAny: () => false, hasAll: () => false }),
}));

// AC3 state: 600 paid, term 1 closed at 600, term 2 holds 1.400, remaining 2.400.
const afterPartialPayment = () => buildLedgerPurchaseOrder({
    terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000 }, { amount: 1000 }],
    payments: [{ amount: 600, paid_on: "2027-03-05" }],
});
const props = (po: ResponsePurchaseOrderDTO, overrides: Partial<POPaymentTermsCardProps> = {}): POPaymentTermsCardProps => ({
    po, paymentActionsEnabled: true, documentActionsEnabled: true,
    paymentPermission: "purchase:po:local:pay", documentPermission: "purchase:po:local:document",
    onRecordPayment: vi.fn(), onCancelPayment: vi.fn(), onAddDocument: vi.fn(), ...overrides,
});
const rowOf = (label: string): HTMLElement => screen.getByText(new RegExp(`^${label} —`)).closest("div.rounded-md") as HTMLElement;

describe("POPaymentTermsCard summary and term rows (AC1–AC3, AC7)", () => {
    test("shows the summary line from payment_summary", () => {
        render(<POPaymentTermsCard {...props(afterPartialPayment())} />);
        const summary = screen.getByText(/Total Termin/).textContent ?? "";
        expect(summary).toContain("Total Termin Rp3.000");
        expect(summary).toContain("Dibayar Rp600");
        expect(summary).toContain("Sisa Rp2.400");
    });

    test("labels each term and marks an adjusted term with the chip and the planned amount", () => {
        render(<POPaymentTermsCard {...props(afterPartialPayment())} />);
        const first = within(rowOf("Termin 1"));
        expect(first.getByText("Lunas")).toBeDefined();
        expect(first.getByText("Disesuaikan")).toBeDefined();
        expect(first.getByText("Rencana Rp1.000")).toBeDefined();
        const second = within(rowOf("Termin 2"));
        expect(second.getByText("Belum Dibayar")).toBeDefined();
        expect(second.getByText("Disesuaikan")).toBeDefined();
        const third = within(rowOf("Termin 3"));
        expect(third.getByText("Belum Dibayar")).toBeDefined();
        expect(third.queryByText("Disesuaikan")).toBeNull();
        expect(third.queryByText(/^Rencana/)).toBeNull();
    });

    test("labels a term that is paid in part Dibayar Sebagian (AC4)", () => {
        const po = buildLedgerPurchaseOrder({ terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000, paid_amount: 400 }], payments: [{ amount: 1400, paid_on: "2027-03-05" }] });
        render(<POPaymentTermsCard {...props(po)} />);
        const last = within(rowOf("Termin 2"));
        expect(last.getByText("Dibayar Sebagian")).toBeDefined();
        expect(last.getByText(/Dibayar Rp400/)).toBeDefined();
    });

    test("does not crash and shows no summary or history while the ledger fields are not loaded", () => {
        const po = afterPartialPayment();
        const unloaded = { ...po, payments: undefined, payment_summary: undefined, payment_terms: po.payment_terms?.map(({ planned_amount: _a, planned_amount_idr: _b, paid_amount: _c, paid_amount_idr: _d, ...term }) => term) } as ResponsePurchaseOrderDTO;
        render(<POPaymentTermsCard {...props(unloaded)} />);
        expect(screen.queryByText(/Total Termin/)).toBeNull();
        expect(screen.queryByText("Riwayat Pembayaran")).toBeNull();
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
        expect(screen.getAllByText("Belum Dibayar").length).toBeGreaterThan(0);
    });

    test("keeps the document controls of each term and drops the per-term pay buttons", () => {
        const onAddDocument = vi.fn();
        render(<POPaymentTermsCard {...props(afterPartialPayment(), { onAddDocument })} />);
        expect(screen.queryByRole("button", { name: "Bayar" })).toBeNull();
        expect(within(rowOf("Termin 1")).queryByRole("button", { name: "Batalkan Pembayaran" })).toBeNull();
        fireEvent.click(within(rowOf("Termin 1")).getByRole("button", { name: "Tambah dokumen" }));
        expect(onAddDocument).toHaveBeenCalledWith(expect.objectContaining({ slug: "pot-1" }));
    });

    test("shows the empty text when the PO has no terms", () => {
        render(<POPaymentTermsCard {...props(buildLedgerPurchaseOrder({ terms: [] }))} />);
        expect(screen.getByText(/^Belum ada termin pembayaran\./)).toBeDefined();
    });

    test("a payable PO without terms says that no payment can be recorded and where to add terms (BR6)", () => {
        render(<POPaymentTermsCard {...props(buildLedgerPurchaseOrder({ terms: [] }), { paymentActionsEnabled: true })} />);
        expect(screen.getByText(/Pembayaran belum bisa dicatat\. Tambahkan termin lewat Ubah PO\./)).toBeDefined();
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
    });

    test("a PO that is not payable yet (a draft) shows no payment hint", () => {
        render(<POPaymentTermsCard {...props(buildLedgerPurchaseOrder({ terms: [] }), { paymentActionsEnabled: false })} />);
        expect(screen.queryByText(/Pembayaran belum bisa dicatat/)).toBeNull();
    });
});

describe("POPaymentTermsCard created term (po-payment-term BR6)", () => {
    const CAPTION = "Termin tambahan dari sisa pembayaran";

    test("shows the caption only on a term that a payment created", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 700, planned_amount: 1000, paid_amount: 700 }, { amount: 300, planned_amount: 0, created_by_payment_slug: "pay-2" }],
            payments: [{ amount: 1000, paid_on: "2027-03-01" }, { amount: 700, paid_on: "2027-03-02" }],
        });
        render(<POPaymentTermsCard {...props(po)} />);
        expect(screen.getAllByText(CAPTION)).toHaveLength(1);
        expect(within(rowOf("Termin 3")).getByText(CAPTION)).toBeDefined();
    });

    test("shows no Disesuaikan chip on a created term and keeps it on an adjusted planned term", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 700, planned_amount: 1000, paid_amount: 700 }, { amount: 300, planned_amount: 0, created_by_payment_slug: "pay-1" }],
            payments: [{ amount: 700, paid_on: "2027-03-02" }],
        });
        render(<POPaymentTermsCard {...props(po)} />);
        const created = within(rowOf("Termin 2"));
        expect(created.getByText(CAPTION)).toBeDefined();
        expect(created.queryByText("Disesuaikan")).toBeNull();
        expect(created.queryByText(/^Rencana/)).toBeNull();
        expect(rowOf("Termin 2").textContent).toContain("Jatuh tempo 1/4/2027");
        const adjusted = within(rowOf("Termin 1"));
        expect(adjusted.getByText("Disesuaikan")).toBeDefined();
        expect(adjusted.getByText("Rencana Rp1.000")).toBeDefined();
    });

    test("shows no caption on planned terms", () => {
        render(<POPaymentTermsCard {...props(afterPartialPayment())} />);
        expect(screen.queryByText(CAPTION)).toBeNull();
    });
});

describe("POPaymentTermsCard Catat Pembayaran (AC11, AC12)", () => {
    test("is one header button that opens the dialog", () => {
        const onRecordPayment = vi.fn();
        render(<POPaymentTermsCard {...props(afterPartialPayment(), { onRecordPayment })} />);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(onRecordPayment).toHaveBeenCalledTimes(1);
    });

    test("is hidden from a user without the category pay key", () => {
        grants.delete("purchase:po:local:pay");
        render(<POPaymentTermsCard {...props(afterPartialPayment())} />);
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
        grants.add("purchase:po:local:pay");
    });

    test("is hidden on a PO that is not payable", () => {
        render(<POPaymentTermsCard {...props(afterPartialPayment(), { paymentActionsEnabled: false })} />);
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
    });

    test("is hidden on a fully paid PO", () => {
        const po = buildLedgerPurchaseOrder({ terms: [{ amount: 1000, paid_amount: 1000 }], payments: [{ amount: 1000, paid_on: "2027-03-05" }] });
        render(<POPaymentTermsCard {...props(po)} />);
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
        expect(screen.getByText("Riwayat Pembayaran")).toBeDefined();
    });
});
