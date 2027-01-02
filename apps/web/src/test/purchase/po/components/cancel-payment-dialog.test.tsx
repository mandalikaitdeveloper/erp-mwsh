// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { buildLedgerPurchaseOrder } from "../fixtures";

const submit = vi.fn();
const resend = vi.fn();
const checkData = vi.fn();
const discard = vi.fn();
const acknowledge = vi.fn();
const baseOutcome = () => ({
    status: "idle" as string, error: null as unknown, reloadError: null as unknown, isSaving: false, attempt: null, postReplayRejection: null as unknown,
    firstSendFailure: null as unknown, resending: false, canResend: false, submit, resend, checkData, discard, acknowledge,
});
let outcome = baseOutcome();
const useFormCancel = vi.fn((_slug: string, _paymentSlug: string, _onRefreshResult?: (fresh: boolean) => void) => outcome);
vi.mock("@/features/purchase/po/use.po", () => ({
    useFormPurchaseOrderPaymentCancel: (slug: string, paymentSlug: string, onRefreshResult?: (fresh: boolean) => void) => useFormCancel(slug, paymentSlug, onRefreshResult),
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
const confirmCancel = () => fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));

beforeEach(() => {
    store = createStore();
    outcome = baseOutcome();
    for (const fn of [submit, resend, checkData, discard, acknowledge, useFormCancel]) fn.mockClear();
});

describe("CancelPaymentDialog", () => {
    test("names the payment by amount and date and explains the recalculation", () => {
        renderDialog();
        expect(screen.getByRole("heading", { name: "Batalkan pembayaran Rp600 tanggal 05/03/2027?" })).toBeDefined();
        expect(screen.getByText("Termin dihitung ulang dari pembayaran yang tersisa.")).toBeDefined();
        expect(useFormCancel).toHaveBeenCalledWith("po-new", "pay-a", undefined);
    });

    test("AC10: the payment that created a term names the term that the cancel removes", () => {
        const withCreated = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 700, planned_amount: 1000, paid_amount: 700 }, { amount: 300, planned_amount: 0, created_by_payment_slug: "pay-b" }],
            payments: [{ slug: "pay-a", amount: 1000, paid_on: "2027-03-01" }, { slug: "pay-b", amount: 700, paid_on: "2027-03-05" }],
        });
        const view = render(<Provider store={store}><CancelPaymentDialog open onOpenChange={vi.fn()} po={withCreated} payment={withCreated.payments![1]!} /></Provider>);
        expect(screen.getByText(/Termin 3 \(tambahan\) ikut dihapus\./)).toBeDefined();
        view.unmount();
        render(<Provider store={store}><CancelPaymentDialog open onOpenChange={vi.fn()} po={withCreated} payment={withCreated.payments![0]!} /></Provider>);
        expect(screen.getByText("Termin dihitung ulang dari pembayaran yang tersisa.")).toBeDefined();
        expect(screen.queryByText(/ikut dihapus/)).toBeNull();
    });

    test("AC9: a missing note shows the field error and sends nothing", async () => {
        renderDialog();
        confirmCancel();
        expect(await screen.findByText("Catatan pembatalan pembayaran wajib diisi")).toBeDefined();
        expect(submit).not.toHaveBeenCalled();
    });

    test("sends the note and the version, then closes with the success toast", async () => {
        submit.mockResolvedValue({ sent: true, response: order });
        const onOpenChange = renderDialog();
        note("Salah rekening");
        confirmCancel();
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(submit.mock.calls).toEqual([[{ body: { note: "Salah rekening", expected_version: 3 } }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Pembayaran dibatalkan" });
    });

    test("a 422 detail of the server lands at Catatan", async () => {
        const error = new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["note"], message: "Catatan pembatalan pembayaran maksimal 500 karakter" }] });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k1", error, attempt: {} } };
        const onOpenChange = renderDialog();
        expect(await screen.findByText("Catatan pembatalan pembayaran maksimal 500 karakter")).toBeDefined();
        expect(acknowledge).toHaveBeenCalledWith("k1");
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("a stale version keeps the dialog open and asks to reload", async () => {
        const error = new ApiClientError(409, "Versi PO berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k2", error, attempt: {} } };
        const onOpenChange = renderDialog();
        expect(await screen.findByText("PO sudah berubah. Muat ulang lalu batalkan lagi.")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("a payment that is already cancelled shows the server message", async () => {
        const error = new ApiClientError(409, "Pembayaran sudah dibatalkan", { code: "PAYMENT_ALREADY_CANCELLED" });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k3", error, attempt: {} } };
        renderDialog();
        expect(await screen.findByText("Pembayaran sudah dibatalkan")).toBeDefined();
    });
});

describe("CancelPaymentDialog uncertain outcome (AC8b, DS-M07)", () => {
    beforeEach(() => { outcome = { ...baseOutcome(), status: "uncertain", canResend: true }; });

    test("keeps the dialog open with a read-only note and offers Kirim Ulang instead of a new cancel", () => {
        renderDialog();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect((screen.getByLabelText(/Catatan/) as HTMLTextAreaElement).disabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Batalkan Pembayaran" })).toBeNull();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
    });

    test("closing asks Tutup tanpa memastikan status? and drops the attempt only on Tutup", async () => {
        discard.mockReturnValue(true);
        const onOpenChange = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        const question = await screen.findByText("Tutup tanpa memastikan status?");
        const confirm = question.closest("[role=dialog]") as HTMLElement;
        expect(within(confirm).getByText("Periksa Riwayat Pembayaran sebelum membatalkan lagi agar tidak ganda.")).toBeDefined();
        fireEvent.click(within(confirm).getByRole("button", { name: "Kembali" }));
        expect(discard).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        fireEvent.click(within(await screen.findByText("Tutup tanpa memastikan status?").then((node) => node.closest("[role=dialog]") as HTMLElement)).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(discard).toHaveBeenCalledTimes(1));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("Kirim Ulang resends the held attempt and closes on a confirmed cancel", async () => {
        resend.mockResolvedValue({ sent: true, response: order });
        const onOpenChange = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(resend).toHaveBeenCalledTimes(1);
        expect(submit).not.toHaveBeenCalled();
        expect(store.get(notificationAtom)).toMatchObject({ message: "Pembayaran dibatalkan" });
    });
});
