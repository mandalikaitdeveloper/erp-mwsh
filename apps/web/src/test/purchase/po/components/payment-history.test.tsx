// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PaymentHistory } from "@/features/purchase/po/components/payment/payment-history";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildLedgerPurchaseOrder } from "../fixtures";

const grants = new Set<string>(["purchase:po:local:pay"]);
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => grants.has(key), hasAny: () => false, hasAll: () => false }),
}));

const renderHistory = (po: ResponsePurchaseOrderDTO, options: { enabled?: boolean; onCancel?: () => void } = {}) =>
    render(<PaymentHistory po={po} paymentActionsEnabled={options.enabled ?? true} paymentPermission="purchase:po:local:pay" onCancel={options.onCancel ?? vi.fn()} />);

const withHistory = (overrides: Partial<Parameters<typeof buildLedgerPurchaseOrder>[0]> = {}) => buildLedgerPurchaseOrder({
    terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000 }],
    payments: [
        { slug: "pay-2", amount: 400, paid_on: "2027-03-06", note: "Transfer BCA", created_by: "buyer@test.local" },
        { slug: "pay-1", amount: 600, paid_on: "2027-03-05", status: "CANCELLED", cancel_note: "Salah rekening", cancelled_by: "fin@test.local", cancelled_at: "2027-03-07T03:00:00.000Z" },
    ],
    ...overrides,
});

describe("PaymentHistory rows (AC8, AC13)", () => {
    test("shows every field of an active row", () => {
        renderHistory(withHistory());
        const row = screen.getByText("06/03/2027").closest("li") as HTMLElement;
        expect(within(row).getByText("Rp400")).toBeDefined();
        expect(within(row).getByText("Transfer BCA")).toBeDefined();
        expect(within(row).getByText(/buyer@test\.local/)).toBeDefined();
        expect(within(row).getByText("Aktif")).toBeDefined();
    });

    test("shows a cancelled row with its status, note, actor, and time, and no cancel button", () => {
        renderHistory(withHistory());
        const row = screen.getByText("05/03/2027").closest("li") as HTMLElement;
        expect(within(row).getByText("Dibatalkan")).toBeDefined();
        expect(within(row).getByText(/Salah rekening/)).toBeDefined();
        expect(within(row).getByText(/fin@test\.local/)).toBeDefined();
        expect(within(row).getByText(/Mar 2027/)).toBeDefined();
        expect(within(row).queryByRole("button", { name: "Batalkan Pembayaran" })).toBeNull();
    });

    test("shows amount_idr only on a non-IDR PO", () => {
        const usd = buildLedgerPurchaseOrder({ currency: "USD", exchange_rate: 15000, terms: [{ amount: 100 }], payments: [{ amount: 60, paid_on: "2027-03-05" }] });
        const { unmount } = renderHistory(usd);
        expect(screen.getByText("$60,00")).toBeDefined();
        expect(screen.getByText("Rp900.000")).toBeDefined();
        unmount();
        renderHistory(withHistory());
        expect(screen.queryByText(/Rp400.*Rp400/)).toBeNull();
        expect(screen.getAllByText("Rp400")).toHaveLength(1);
    });

    test("labels a legacy row with its term", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000 }, { amount: 1000, paid_amount: 1000 }],
            payments: [{ amount: 1000, paid_on: "2027-03-01", source: "LEGACY", term_index: 2 }],
        });
        renderHistory(po);
        expect(screen.getByText("Termin 2")).toBeDefined();
    });

    test("shows the empty text when no payment exists, and nothing while the ledger is not loaded", () => {
        const { unmount } = renderHistory(buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }));
        expect(screen.getByText("Belum ada pembayaran.")).toBeDefined();
        unmount();
        const po = buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] });
        renderHistory({ ...po, payments: undefined } as ResponsePurchaseOrderDTO);
        expect(screen.queryByText("Riwayat Pembayaran")).toBeNull();
    });
});

describe("PaymentHistory Batalkan Pembayaran (AC11, AC12)", () => {
    test("opens the dialog for the active row of a payable PO", () => {
        const onCancel = vi.fn();
        renderHistory(withHistory(), { onCancel });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ slug: "pay-2" }));
    });

    test("is hidden without the category pay key", () => {
        grants.delete("purchase:po:local:pay");
        renderHistory(withHistory());
        expect(screen.queryByRole("button", { name: "Batalkan Pembayaran" })).toBeNull();
        grants.add("purchase:po:local:pay");
    });

    test("is hidden on a PO that is not payable", () => {
        renderHistory(withHistory(), { enabled: false });
        expect(screen.queryByRole("button", { name: "Batalkan Pembayaran" })).toBeNull();
    });
});
