// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { buildLedgerPurchaseOrder } from "../fixtures";

const mutateAsync = vi.fn();
vi.mock("@/features/purchase/po/use.po", () => ({
    useActionPurchaseOrderPaymentCancel: () => ({ cancelPayment: { mutateAsync, isPending: false }, refreshAfterConflict: vi.fn() }),
}));

import { CancelPaymentDialog } from "@/features/purchase/po/components/payment/cancel-payment-dialog";

const order = buildLedgerPurchaseOrder({
    terms: [{ amount: 1000, paid_amount: 600 }, { amount: 1000 }],
    payments: [{ slug: "pay-a", amount: 600, paid_on: "2027-03-05" }],
});
const payment = order.payments![0]!;

let store: ReturnType<typeof createStore>;
const renderDialog = () => {
    const onOpenChange = vi.fn();
    render(<Provider store={store}><CancelPaymentDialog open onOpenChange={onOpenChange} po={order} payment={payment} /></Provider>);
    return onOpenChange;
};
const note = (value: string) => fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value } });

beforeEach(() => { store = createStore(); mutateAsync.mockReset(); });

describe("CancelPaymentDialog", () => {
    test("names the payment by amount and date and explains the recalculation", () => {
        renderDialog();
        expect(screen.getByRole("heading", { name: "Batalkan pembayaran Rp600 tanggal 05/03/2027?" })).toBeDefined();
        expect(screen.getByText("Termin dihitung ulang dari pembayaran yang tersisa.")).toBeDefined();
    });

    test("AC9: a missing note shows the field error and sends nothing", async () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        expect(await screen.findByText("Catatan pembatalan pembayaran wajib diisi")).toBeDefined();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("sends the note and the version, then closes with the success toast", async () => {
        mutateAsync.mockResolvedValue(order);
        const onOpenChange = renderDialog();
        note("Salah rekening");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(mutateAsync.mock.calls).toEqual([[{ slug: "po-new", paymentSlug: "pay-a", body: { note: "Salah rekening", expected_version: 3 } }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Pembayaran dibatalkan" });
    });

    test("a 422 detail of the server lands at Catatan", async () => {
        mutateAsync.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["note"], message: "Catatan pembatalan pembayaran maksimal 500 karakter" }] }));
        const onOpenChange = renderDialog();
        note("x");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        expect(await screen.findByText("Catatan pembatalan pembayaran maksimal 500 karakter")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("a stale version keeps the dialog open and asks to reload", async () => {
        mutateAsync.mockRejectedValue(new ApiClientError(409, "Versi PO berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        const onOpenChange = renderDialog();
        note("Salah rekening");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        expect(await screen.findByText("PO sudah berubah. Muat ulang lalu batalkan lagi.")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("a payment that is already cancelled shows the server message", async () => {
        mutateAsync.mockRejectedValue(new ApiClientError(409, "Pembayaran sudah dibatalkan", { code: "PAYMENT_ALREADY_CANCELLED" }));
        renderDialog();
        note("Salah rekening");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
        expect(await screen.findByText("Pembayaran sudah dibatalkan")).toBeDefined();
    });
});
