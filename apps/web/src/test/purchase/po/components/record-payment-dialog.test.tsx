// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { PURCHASE_ORDER_PAYMENT_TERM_LIMIT, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildLedgerPurchaseOrder } from "../fixtures";

// Radix measures the radio group; jsdom has no ResizeObserver.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const grants = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => grants.has(key), hasAny: () => false, hasAll: () => false }),
}));

const submit = vi.fn();
const resend = vi.fn();
const checkData = vi.fn();
const discard = vi.fn();
const acknowledge = vi.fn();
const uploadMutate = vi.fn();
const baseOutcome = () => ({
    status: "idle" as string, error: null as unknown, reloadError: null as unknown, isSaving: false, attempt: null, postReplayRejection: null as unknown,
    firstSendFailure: null as unknown, resending: false, canResend: false, submit, resend, checkData, discard, acknowledge,
});
let outcome = baseOutcome();
const useFormPayment = vi.fn((_slug: string, _onRefreshResult?: (fresh: boolean) => void) => outcome);
vi.mock("@/features/purchase/po/use.po", () => ({
    useFormPurchaseOrderPayment: (slug: string, onRefreshResult?: (fresh: boolean) => void) => useFormPayment(slug, onRefreshResult),
    useActionPurchaseOrderTermDocument: () => ({ upload: { mutate: uploadMutate, isPending: false } }),
}));

import { RecordPaymentDialog } from "@/features/purchase/po/components/payment/record-payment-dialog";

// Terms 1.000 / 1.000 / 1.000 after a 600 payment: term 1 closed at 600, term 2 holds 1.400 (AC3 state), remaining 2.400.
const po = (): ResponsePurchaseOrderDTO => buildLedgerPurchaseOrder({
    terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000 }, { amount: 1000 }],
    payments: [{ amount: 600, paid_on: "2027-03-01" }],
});
const PAY = "purchase:po:local:pay";
const DOC = "purchase:po:local:document";

let store: ReturnType<typeof createStore>;
const renderDialog = (options: { onOpenChange?: (open: boolean) => void; order?: ResponsePurchaseOrderDTO; onRefreshResult?: (fresh: boolean) => void } = {}) => {
    const onOpenChange = options.onOpenChange ?? vi.fn();
    render(<Provider store={store}><RecordPaymentDialog open onOpenChange={onOpenChange} po={options.order ?? po()} onRefreshResult={options.onRefreshResult} /></Provider>);
    return onOpenChange;
};
const amountInput = () => screen.getByLabelText("Nominal") as HTMLInputElement;
const type = (value: string) => fireEvent.change(amountInput(), { target: { value } });

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-05T03:00:00.000Z"));
    store = createStore();
    grants.clear();
    grants.add(PAY);
    outcome = baseOutcome();
    for (const fn of [submit, resend, checkData, discard, acknowledge, uploadMutate, useFormPayment]) fn.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("RecordPaymentDialog fields", () => {
    test("shows the remaining payable and defaults Tanggal Bayar to today in Asia/Jakarta", () => {
        renderDialog();
        expect(screen.getByRole("heading", { name: "Catat Pembayaran" })).toBeDefined();
        expect(screen.getByText(/Sisa pembayaran PO/)).toBeDefined();
        expect(screen.getByText(/Rp2\.400/)).toBeDefined();
        expect(screen.getByRole("button", { name: "Tanggal Bayar" }).textContent).toContain("5 Maret 2027");
    });

    test("Tanggal Bayar can be edited; a day after today cannot be picked", async () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Tanggal Bayar" }));
        const earlier = await screen.findByRole("button", { name: "Kamis, 4 Maret 2027" });
        expect(screen.getByRole("button", { name: "Sabtu, 6 Maret 2027" }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(earlier);
        await waitFor(() => expect(screen.getByRole("button", { name: "Tanggal Bayar" }).textContent).toContain("4 Maret 2027"));
    });

    test("AC7: Bayar Lunas fills Nominal with the remaining payable", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Bayar Lunas" }));
        expect(amountInput().value).toBe("2.400");
        expect(screen.getAllByText(/→ Lunas/)).toHaveLength(2);
    });

    test("Pratinjau alokasi lists the terms the payment touches from the shared allocation", () => {
        renderDialog();
        expect(screen.queryByText("Pratinjau alokasi")).toBeNull();
        type("2.000");
        expect(screen.getByText("Pratinjau alokasi")).toBeDefined();
        expect(screen.getByText("Termin 2").parentElement?.textContent).toContain("Rp1.400 → Lunas");
        expect(screen.getByText("Termin 3").parentElement?.textContent).toContain("Rp600 → Dibayar Sebagian, sisa Rp400");
    });
});

describe("RecordPaymentDialog preview rows of AC1 to AC4 (T14)", () => {
    const terms = [{ amount: 1000 }, { amount: 1000 }, { amount: 1000 }];
    const rowText = (label: string) => screen.getByText(label).parentElement?.textContent ?? "";
    const rows = () => within(screen.getByRole("region", { name: "Pratinjau alokasi" })).getAllByRole("listitem").map((item) => item.textContent);

    test("AC1: 2.000 pays terms 1 and 2 and leaves term 3 out", () => {
        renderDialog({ order: buildLedgerPurchaseOrder({ terms }) });
        type("2.000");
        expect(rows()).toEqual(["Termin 1Rp1.000 → Lunas", "Termin 2Rp1.000 → Lunas"]);
        expect(screen.queryByText("Termin 3")).toBeNull();
    });

    test("po-payment-term BR4: 1.500 closes term 1 and leaves the rest on term 2", () => {
        renderDialog({ order: buildLedgerPurchaseOrder({ terms }) });
        type("1.500");
        expect(rowText("Termin 1")).toContain("Rp1.000 → Lunas");
        expect(rowText("Termin 2")).toContain("Rp500 → Dibayar Sebagian, sisa Rp500");
        expect(screen.queryByText("Termin 3")).toBeNull();
    });

    test("po-payment-term BR5: 600 stays on term 1 by default", () => {
        renderDialog({ order: buildLedgerPurchaseOrder({ terms }) });
        type("600");
        expect(rowText("Termin 1")).toContain("Rp600 → Dibayar Sebagian, sisa Rp400");
        expect(screen.queryByText("Termin 2")).toBeNull();
    });

    test("AC4: 600 on the last open term leaves 400", () => {
        renderDialog({ order: buildLedgerPurchaseOrder({
            terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000, paid_amount: 1000 }, { amount: 1000 }],
            payments: [{ amount: 2000, paid_on: "2027-03-01" }],
        }) });
        type("600");
        expect(rows()).toEqual(["Termin 3Rp600 → Dibayar Sebagian, sisa Rp400"]);
    });
});

describe("RecordPaymentDialog target term and remainder choice (po-payment-term BR1, BR5, BR6, BR9)", () => {
    const pair = () => buildLedgerPurchaseOrder({ terms: [{ amount: 10_000_000 }, { amount: 10_000_000 }] });
    const lastOpen = () => buildLedgerPurchaseOrder({
        terms: [{ amount: 10_000_000, paid_amount: 10_000_000 }, { amount: 10_000_000 }],
        payments: [{ amount: 10_000_000, paid_on: "2027-03-01" }],
    });
    const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLButtonElement;
    const rows = () => within(screen.getByRole("region", { name: "Pratinjau alokasi" })).getAllByRole("listitem").map((item) => item.textContent);
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));

    test("AC1: names the target term and its remainder, with no term picker", () => {
        renderDialog({ order: pair() });
        expect(screen.getByText("Untuk: Termin 1 · sisa Rp10.000.000")).toBeDefined();
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(screen.queryByRole("radio")).toBeNull();
    });

    test("AC12: an underpayment asks for the choice, KEEP selected, and the preview keeps the remainder on Termin 1", () => {
        renderDialog({ order: pair() });
        type("4.000.000");
        expect(screen.getByRole("radiogroup", { name: "Sisa termin" })).toBeDefined();
        expect(radio("Tetap di termin ini").getAttribute("aria-checked")).toBe("true");
        expect(radio("Pindah ke termin berikutnya").getAttribute("aria-checked")).toBe("false");
        expect(screen.getByText("Termin 1 tetap terbuka, sisa Rp6.000.000")).toBeDefined();
        expect(screen.getByText("Termin 1 ditutup Rp4.000.000, sisa Rp6.000.000 masuk Termin 2")).toBeDefined();
        expect(rows()).toEqual(["Termin 1Rp4.000.000 → Dibayar Sebagian, sisa Rp6.000.000"]);
    });

    test.each(["10.000.000", "12.000.000"])("AC8: %s asks no remainder choice", (amount) => {
        renderDialog({ order: pair() });
        type(amount);
        expect(screen.queryByRole("radio")).toBeNull();
        expect(screen.getByRole("region", { name: "Pratinjau alokasi" })).toBeDefined();
    });

    test("AC13: Pindah raises Termin 2 in the preview and sends MOVE without a due date", async () => {
        submit.mockResolvedValue({ sent: true, response: pair() });
        renderDialog({ order: pair() });
        type("4.000.000");
        fireEvent.click(radio("Pindah ke termin berikutnya"));
        expect(rows()).toEqual([
            "Termin 1Rp4.000.000 → Lunas, termin menjadi Rp4.000.000",
            "Termin 2bertambah Rp6.000.000 dari termin sebelumnya, menjadi Rp16.000.000",
        ]);
        expect(screen.queryByRole("button", { name: "Jatuh Tempo Termin Baru" })).toBeNull();
        save();
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
        expect(submit.mock.calls[0]?.[0]).toEqual({ body: { amount: "4000000", paid_on: "2027-03-05", expected_version: 3, term_slug: "pot-1", remainder_choice: "MOVE" } });
    });

    test("AC7: Pindah on the last term needs a due date; without it nothing is sent", async () => {
        submit.mockResolvedValue({ sent: true, response: lastOpen() });
        renderDialog({ order: lastOpen() });
        type("7.000.000");
        expect(screen.queryByRole("button", { name: "Jatuh Tempo Termin Baru" })).toBeNull();
        fireEvent.click(radio("Pindah ke termin berikutnya"));
        expect(screen.getByText("Termin 2 ditutup Rp7.000.000, sisa Rp3.000.000 masuk termin baru (Termin 3)")).toBeDefined();
        expect(rows().at(-1)).toBe("Termin 3 (baru)Rp3.000.000, jatuh tempo belum diisi");
        save();
        expect(await screen.findByText("Jatuh tempo termin baru wajib diisi")).toBeDefined();
        expect(submit).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Jatuh Tempo Termin Baru" }));
        expect(((await screen.findByRole("button", { name: "Kamis, 4 Maret 2027" })) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Rabu, 31 Maret 2027" }));
        await waitFor(() => expect(rows().at(-1)).toBe("Termin 3 (baru)Rp3.000.000, jatuh tempo 31/3/2027"));
        save();
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
        expect(submit.mock.calls[0]?.[0]).toEqual({ body: { amount: "7000000", paid_on: "2027-03-05", expected_version: 3, term_slug: "pot-2", remainder_choice: "MOVE", new_term_due_date: "2027-03-31" } });
    });

    test("AC2: a 422 for a term that is not the target shows in the alert line", async () => {
        const error = new ApiClientError(422, "Lunasi Termin 1 dulu", { code: "PAYMENT_TERM_NOT_PAYABLE" });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k1", error, attempt: {} } };
        renderDialog({ order: pair() });
        expect((await screen.findByRole("alert")).textContent).toBe("Lunasi Termin 1 dulu");
    });

    test("the choice and the due date are read-only while the outcome is uncertain", () => {
        submit.mockResolvedValue({ sent: false, reason: "blocked" });
        const view = render(<Provider store={store}><RecordPaymentDialog open onOpenChange={vi.fn()} po={lastOpen()} /></Provider>);
        type("7.000.000");
        fireEvent.click(radio("Pindah ke termin berikutnya"));
        outcome = { ...baseOutcome(), status: "uncertain", canResend: true };
        view.rerender(<Provider store={store}><RecordPaymentDialog open onOpenChange={vi.fn()} po={lastOpen()} /></Provider>);
        expect(radio("Tetap di termin ini").disabled).toBe(true);
        expect(radio("Pindah ke termin berikutnya").disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Jatuh Tempo Termin Baru" }) as HTMLButtonElement).disabled).toBe(true);
    });
});

describe("RecordPaymentDialog payment term limit (po-payment-term BR6, api.md row 10)", () => {
    const LIMIT_HELP = "Maksimal 20 termin pembayaran; sisa tetap di termin ini";
    // `count` terms of 1.000; every term is paid except the last one, so `MOVE` needs a new term.
    const lastOpenOf = (count: number) => buildLedgerPurchaseOrder({
        terms: Array.from({ length: count }, (_, index) => ({ amount: 1000, due_date: "2027-12-31T00:00:00.000Z", ...(index < count - 1 ? { paid_amount: 1000 } : {}) })),
        payments: [{ amount: (count - 1) * 1000, paid_on: "2027-03-01" }],
    });
    const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLButtonElement;
    const dialog = (order: ResponsePurchaseOrderDTO) => <Provider store={store}><RecordPaymentDialog open onOpenChange={vi.fn()} po={order} /></Provider>;

    test("at the limit, Pindah is disabled with its reason and Tetap stays selected", () => {
        renderDialog({ order: lastOpenOf(PURCHASE_ORDER_PAYMENT_TERM_LIMIT) });
        type("600");
        expect(radio("Pindah ke termin berikutnya").disabled).toBe(true);
        expect(screen.getByText(LIMIT_HELP)).toBeDefined();
        expect(radio("Tetap di termin ini").getAttribute("aria-checked")).toBe("true");
        expect(radio("Tetap di termin ini").disabled).toBe(false);
    });

    test("one term below the limit keeps Pindah enabled", () => {
        renderDialog({ order: lastOpenOf(PURCHASE_ORDER_PAYMENT_TERM_LIMIT - 1) });
        type("600");
        expect(radio("Pindah ke termin berikutnya").disabled).toBe(false);
        expect(screen.queryByText(LIMIT_HELP)).toBeNull();
    });

    test("a reloaded PO at the limit drops a chosen Pindah and sends KEEP", async () => {
        submit.mockResolvedValue({ sent: false, reason: "blocked" });
        const view = render(dialog(lastOpenOf(PURCHASE_ORDER_PAYMENT_TERM_LIMIT - 1)));
        type("600");
        fireEvent.click(radio("Pindah ke termin berikutnya"));
        view.rerender(dialog(lastOpenOf(PURCHASE_ORDER_PAYMENT_TERM_LIMIT)));
        await waitFor(() => expect(radio("Tetap di termin ini").getAttribute("aria-checked")).toBe("true"));
        expect(screen.queryByRole("button", { name: "Jatuh Tempo Termin Baru" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
        expect(submit.mock.calls[0]?.[0]).toMatchObject({ body: { remainder_choice: "KEEP" } });
    });

    test("a 422 on remainder_choice shows its message under Sisa termin", async () => {
        const message = "Maksimal 20 termin pembayaran; pilih Tetap di termin ini";
        const order = lastOpenOf(PURCHASE_ORDER_PAYMENT_TERM_LIMIT - 1);
        const view = render(dialog(order));
        type("600");
        fireEvent.click(radio("Pindah ke termin berikutnya"));
        const error = new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["remainder_choice"], message }] });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k-limit", error, attempt: {} } };
        view.rerender(dialog(order));
        expect(await screen.findByText(message)).toBeDefined();
        expect(screen.getByRole("radiogroup", { name: "Sisa termin" }).getAttribute("aria-describedby")).toBe(screen.getByText(message).id);
    });
});

describe("RecordPaymentDialog save", () => {
    test("hands the page the refresh result of a saved payment (DS-M07: the page shows the warning)", () => {
        const onRefreshResult = vi.fn();
        renderDialog({ onRefreshResult });
        expect(useFormPayment).toHaveBeenCalledWith("po-new", onRefreshResult);
    });

    test("BR29: tells the page once after a confirmed save, and not after a failed one", async () => {
        const onRecorded = vi.fn();
        submit.mockResolvedValueOnce({ sent: false, reason: "blocked" });
        render(<Provider store={store}><RecordPaymentDialog open onOpenChange={vi.fn()} po={po()} onRecorded={onRecorded} /></Provider>);
        type("2.000");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
        expect(onRecorded).not.toHaveBeenCalled();
        submit.mockResolvedValue({ sent: true, response: po() });
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));
    });

    test("sends the wire body once and closes with the success toast", async () => {
        submit.mockResolvedValue({ sent: true, response: po() });
        const onOpenChange = renderDialog();
        type("2.000");
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Transfer BCA" } });
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(submit.mock.calls).toEqual([[{ body: { amount: "2000", paid_on: "2027-03-05", note: "Transfer BCA", expected_version: 3, term_slug: "pot-2", remainder_choice: "KEEP" } }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Pembayaran dicatat" });
    });

    test("A12: a PO dated next month still accepts today (the bound is the creation day, not po_date)", async () => {
        submit.mockResolvedValue({ sent: true, response: po() });
        const onOpenChange = renderDialog({ order: { ...po(), po_date: new Date("2027-04-10T00:00:00.000Z") } });
        type("2.000");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(submit.mock.calls[0]?.[0]).toMatchObject({ body: { paid_on: "2027-03-05" } });
    });

    test("AC5: an amount above the remaining payable shows the field error and sends nothing", async () => {
        renderDialog();
        type("2.400,01");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(await screen.findByText("Nominal melebihi sisa pembayaran PO (2.400,00)")).toBeDefined();
        expect(submit).not.toHaveBeenCalled();
    });

    test("AC5: 3.000,01 against a remaining payable of 3.000 shows the field error and sends nothing", async () => {
        renderDialog({ order: buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }, { amount: 1000 }, { amount: 1000 }] }) });
        type("3.000,01");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(await screen.findByText("Nominal melebihi sisa pembayaran PO (3.000,00)")).toBeDefined();
        expect(submit).not.toHaveBeenCalled();
        type("3.000");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    });

    test("AC5: a 422 detail of the server lands at Nominal", async () => {
        const error = new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["amount"], message: "Nominal melebihi sisa pembayaran PO (2.400,00)" }] });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k1", error, attempt: {} } };
        renderDialog();
        expect(await screen.findByText("Nominal melebihi sisa pembayaran PO (2.400,00)")).toBeDefined();
        expect(acknowledge).toHaveBeenCalledWith("k1");
    });

    test("a stale version tells the user to reload and records again", async () => {
        const error = new ApiClientError(409, "Versi PO berubah", { code: "STALE_PURCHASE_ORDER_VERSION" });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k2", error, attempt: {} } };
        renderDialog();
        expect(await screen.findByText("PO sudah berubah. Muat ulang lalu catat lagi.")).toBeDefined();
    });

    test("shows Menyimpan... while the request runs and blocks a second click", () => {
        outcome = { ...baseOutcome(), status: "saving", isSaving: true };
        renderDialog();
        const button = screen.getByRole("button", { name: "Menyimpan..." });
        expect(button.hasAttribute("disabled")).toBe(true);
    });
});

describe("RecordPaymentDialog uncertain outcome (DS-M07, AB2)", () => {
    beforeEach(() => { outcome = { ...baseOutcome(), status: "uncertain", canResend: true }; });

    test("keeps the dialog open with read-only fields and the exact text", () => {
        renderDialog();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByText("Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Pembayaran tidak akan tercatat dua kali.")).toBeDefined();
        expect(amountInput().disabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
    });

    test("Kirim Ulang resends the held attempt and closes on a confirmed save", async () => {
        resend.mockResolvedValue({ sent: true, response: po() });
        const onOpenChange = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(resend).toHaveBeenCalledTimes(1);
        expect(submit).not.toHaveBeenCalled();
    });

    test("closing asks Tutup tanpa memastikan status? and drops the attempt only on Tutup", async () => {
        discard.mockReturnValue(true);
        const onOpenChange = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        const question = await screen.findByText("Tutup tanpa memastikan status?");
        const confirm = question.closest("[role=dialog]") as HTMLElement;
        expect(within(confirm).getByText("Periksa Riwayat Pembayaran sebelum mencatat lagi agar tidak ganda.")).toBeDefined();
        fireEvent.click(within(confirm).getByRole("button", { name: "Kembali" }));
        expect(discard).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        fireEvent.click(within(await screen.findByText("Tutup tanpa memastikan status?").then((node) => node.closest("[role=dialog]") as HTMLElement)).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(discard).toHaveBeenCalledTimes(1));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});

describe("RecordPaymentDialog document section (moved from pay-term-dialog, N7)", () => {
    test("hides the optional document step from a payer without the document key", () => {
        renderDialog();
        expect(screen.queryByText("Dokumen (opsional)")).toBeNull();
        expect(screen.queryByRole("button", { name: "Pilih file" })).toBeNull();
        expect(screen.getByRole("button", { name: "Catat Pembayaran" })).toBeDefined();
    });

    test("locks the dropzone and the document fields while saving or uncertain", () => {
        grants.add(DOC);
        for (const state of [{ status: "saving", isSaving: true }, { status: "uncertain", canResend: true }]) {
            outcome = { ...baseOutcome(), ...state };
            const view = render(<Provider store={createStore()}><RecordPaymentDialog open onOpenChange={vi.fn()} po={po()} /></Provider>);
            expect(screen.getByRole("button", { name: "Pilih file" }).hasAttribute("disabled")).toBe(true);
            expect((document.body.querySelector('input[type="file"]') as HTMLInputElement).disabled).toBe(true);
            expect((screen.getByLabelText("Judul") as HTMLInputElement).disabled).toBe(true);
            view.unmount();
        }
    });

    test("keeps the dropzone usable while the dialog is idle", () => {
        grants.add(DOC);
        renderDialog();
        expect(screen.getByRole("button", { name: "Pilih file" }).hasAttribute("disabled")).toBe(false);
    });

    test("shows the optional document step when the payer also holds the document key", () => {
        grants.add(DOC);
        renderDialog();
        expect(screen.getByText("Dokumen (opsional)")).toBeDefined();
        expect(screen.getByRole("button", { name: "Pilih file" })).toBeDefined();
    });

    const chooseFile = (container: HTMLElement) => {
        const input = container.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["x"], "bukti.pdf", { type: "application/pdf" })] } });
    };

    test("uploads after the save to the first term the payment touched; a failure keeps the saved state", async () => {
        grants.add(DOC);
        const saved = buildLedgerPurchaseOrder({
            terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000, paid_amount: 1400 }, { amount: 1000, paid_amount: 600 }],
            payments: [{ amount: 600, paid_on: "2027-03-01" }, { amount: 2000, paid_on: "2027-03-05" }],
        });
        submit.mockResolvedValue({ sent: true, response: { ...saved, recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onError: (error: Error) => void }) => options.onError(new Error("Ukuran terlalu besar")));
        const onOpenChange = vi.fn();
        const { container } = render(<Provider store={store}><RecordPaymentDialog open onOpenChange={onOpenChange} po={po()} /></Provider>);
        type("2.000");
        chooseFile(document.body);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(await screen.findByText("Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: Ukuran terlalu besar")).toBeDefined();
        expect(uploadMutate.mock.calls[0]?.[0]).toMatchObject({ slug: "po-new", termSlug: "pot-2", document_type: "PAYMENT_PROOF", title: "bukti" });
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Coba unggah lagi" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
        expect(container).toBeDefined();
    });

    test("the upload sends one idempotency_key and Coba unggah lagi sends the same key", async () => {
        grants.add(DOC);
        const saved = buildLedgerPurchaseOrder({
            terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000, paid_amount: 1400 }, { amount: 1000, paid_amount: 600 }],
            payments: [{ amount: 600, paid_on: "2027-03-01" }, { amount: 2000, paid_on: "2027-03-05" }],
        });
        submit.mockResolvedValue({ sent: true, response: { ...saved, recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onError: (error: Error) => void }) => options.onError(new Error("Gagal")));
        render(<Provider store={store}><RecordPaymentDialog open onOpenChange={vi.fn()} po={po()} /></Provider>);
        type("2.000");
        chooseFile(document.body);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await screen.findByRole("button", { name: "Coba unggah lagi" });
        fireEvent.click(screen.getByRole("button", { name: "Coba unggah lagi" }));
        await waitFor(() => expect(uploadMutate).toHaveBeenCalledTimes(2));
        const first = uploadMutate.mock.calls[0]?.[0] as { idempotency_key?: string };
        const second = uploadMutate.mock.calls[1]?.[0] as { idempotency_key?: string };
        expect(first.idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        expect(second.idempotency_key).toBe(first.idempotency_key);
    });

    test("F3: uploads to recorded_payment.first_term_slug, not to a term found by diffing", async () => {
        grants.add(DOC);
        const saved = buildLedgerPurchaseOrder({
            terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000, paid_amount: 1400 }, { amount: 1000, paid_amount: 600 }],
            payments: [{ amount: 600, paid_on: "2027-03-01" }, { amount: 2000, paid_on: "2027-03-05" }],
        });
        submit.mockResolvedValue({ sent: true, response: { ...saved, recorded_payment: { slug: "pay-2", first_term_slug: "pot-3" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onSuccess: () => void }) => options.onSuccess());
        const onOpenChange = renderDialog();
        type("2.000");
        chooseFile(document.body);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(uploadMutate.mock.calls[0]?.[0]).toMatchObject({ slug: "po-new", termSlug: "pot-3" });
    });

    test("F3: a null first_term_slug uploads nothing and says why; the saved state stays", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: { ...po(), recorded_payment: { slug: "pay-2", first_term_slug: null } } });
        const onOpenChange = renderDialog();
        type("2.000");
        chooseFile(document.body);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(await screen.findByText("Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: termin tujuan tidak ditemukan")).toBeDefined();
        expect(uploadMutate).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("F3: a response without recorded_payment uploads nothing and says why", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: po() });
        renderDialog();
        type("2.000");
        chooseFile(document.body);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(await screen.findByText("Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: termin tujuan tidak ditemukan")).toBeDefined();
        expect(uploadMutate).not.toHaveBeenCalled();
    });
});

describe("RecordPaymentDialog Tanggal Bayar lower bound (A12, AC1b)", () => {
    test("a day before the PO creation day cannot be picked; the creation day itself can", async () => {
        renderDialog({ order: { ...po(), created_at: new Date("2027-03-02T20:00:00.000Z") } });
        fireEvent.click(screen.getByRole("button", { name: "Tanggal Bayar" }));
        expect(((await screen.findByRole("button", { name: "Selasa, 2 Maret 2027" })) as HTMLButtonElement).disabled).toBe(true);
        const sameDay = screen.getByRole("button", { name: "Rabu, 3 Maret 2027" }) as HTMLButtonElement;
        expect(sameDay.disabled).toBe(false);
        fireEvent.click(sameDay);
        await waitFor(() => expect(screen.getByRole("button", { name: "Tanggal Bayar" }).textContent).toContain("3 Maret 2027"));
    });

    test("a 422 at paid_on lands at Tanggal Bayar", async () => {
        const error = new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["paid_on"], message: "Tanggal bayar tidak boleh sebelum tanggal PO" }] });
        outcome = { ...baseOutcome(), status: "failure", firstSendFailure: { key: "k9", error, attempt: {} } };
        renderDialog();
        expect(await screen.findByText("Tanggal bayar tidak boleh sebelum tanggal PO")).toBeDefined();
        expect(acknowledge).toHaveBeenCalledWith("k9");
    });
});

describe("RecordPaymentDialog invoice fields of the document step (BR10, BR11, T36)", () => {
    // jsdom has no pointer capture or scrollIntoView; the Radix Select reads them.
    beforeAll(() => {
        Element.prototype.hasPointerCapture = () => false;
        Element.prototype.releasePointerCapture = () => undefined;
        Element.prototype.scrollIntoView = () => undefined;
    });
    const saved = () => buildLedgerPurchaseOrder({
        terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000, paid_amount: 1400 }, { amount: 1000, paid_amount: 600 }],
        payments: [{ amount: 600, paid_on: "2027-03-01" }, { amount: 2000, paid_on: "2027-03-05" }],
    });
    const chooseFile = () => {
        const input = document.body.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [new File(["x"], "inv.pdf", { type: "application/pdf" })] } });
    };
    const chooseType = async (label: string) => {
        fireEvent.keyDown(screen.getByRole("combobox", { name: "Jenis dokumen" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("option", { name: label }));
        // The closing Select gives the focus back to its trigger; a popover opened before that would close on the focus change.
        await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    };
    const pickInvoiceDate = async (name: string) => {
        fireEvent.click(screen.getByRole("button", { name: "Tanggal Invoice" }));
        fireEvent.click(await screen.findByRole("button", { name }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Tanggal Invoice" }).textContent).not.toContain("Pilih tanggal"));
    };
    const pay = () => {
        type("2.000");
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
    };

    test("shows the invoice number and date only for Invoice Supplier", async () => {
        grants.add(DOC);
        renderDialog();
        expect(screen.queryByLabelText("Nomor Invoice")).toBeNull();
        await chooseType("Invoice Supplier");
        expect(screen.getByLabelText("Nomor Invoice")).toBeDefined();
        expect(screen.getByRole("button", { name: "Tanggal Invoice" })).toBeDefined();
        await chooseType("Lainnya");
        expect(screen.queryByLabelText("Nomor Invoice")).toBeNull();
    });

    test("BR10: a payment without a document saves and uploads nothing", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: { ...saved(), recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        const onOpenChange = renderDialog();
        await chooseType("Invoice Supplier");
        pay();
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(submit).toHaveBeenCalledTimes(1);
        expect(uploadMutate).not.toHaveBeenCalled();
    });

    test("BR11: an invoice file without number and date stops before the payment is sent", async () => {
        grants.add(DOC);
        renderDialog();
        await chooseType("Invoice Supplier");
        chooseFile();
        pay();
        expect(await screen.findByText("Nomor invoice wajib diisi")).toBeDefined();
        expect(screen.getByText("Tanggal invoice wajib diisi")).toBeDefined();
        expect(submit).not.toHaveBeenCalled();
    });

    test("the upload carries the invoice fields and the one idempotency_key of the dialog", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: { ...saved(), recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onError: (error: Error) => void }) => options.onError(new Error("Gagal")));
        renderDialog();
        await chooseType("Invoice Supplier");
        fireEvent.change(screen.getByLabelText("Nomor Invoice"), { target: { value: "INV-2027-001" } });
        await pickInvoiceDate("Rabu, 3 Maret 2027");
        chooseFile();
        pay();
        await screen.findByRole("button", { name: "Coba unggah lagi" });
        fireEvent.click(screen.getByRole("button", { name: "Coba unggah lagi" }));
        await waitFor(() => expect(uploadMutate).toHaveBeenCalledTimes(2));
        const first = uploadMutate.mock.calls[0]?.[0] as { idempotency_key?: string };
        expect(first).toMatchObject({ document_type: "SUPPLIER_INVOICE", invoice_number: "INV-2027-001", invoice_date: "2027-03-03" });
        expect(uploadMutate.mock.calls[1]?.[0]).toEqual(first);
    });

    test("F1: an edited draft sends a new key; an unchanged retry keeps the key", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: { ...saved(), recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onError: (error: Error) => void }) => options.onError(new Error("Gagal")));
        renderDialog();
        chooseFile();
        pay();
        await screen.findByRole("button", { name: "Coba unggah lagi" });
        fireEvent.click(screen.getByRole("button", { name: "Coba unggah lagi" }));
        await waitFor(() => expect(uploadMutate).toHaveBeenCalledTimes(2));
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Judul baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Coba unggah lagi" }));
        await waitFor(() => expect(uploadMutate).toHaveBeenCalledTimes(3));
        const keys = uploadMutate.mock.calls.map((call) => (call[0] as { idempotency_key: string }).idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[1]);
    });

    test("a Bukti Pembayaran upload carries no invoice fields", async () => {
        grants.add(DOC);
        submit.mockResolvedValue({ sent: true, response: { ...saved(), recorded_payment: { slug: "pay-2", first_term_slug: "pot-2" } } });
        uploadMutate.mockImplementation((_input: unknown, options: { onSuccess: () => void }) => options.onSuccess());
        renderDialog();
        chooseFile();
        pay();
        await waitFor(() => expect(uploadMutate).toHaveBeenCalledTimes(1));
        const input = uploadMutate.mock.calls[0]?.[0] as Record<string, unknown>;
        expect(input.document_type).toBe("PAYMENT_PROOF");
        expect("invoice_number" in input).toBe(false);
        expect("invoice_date" in input).toBe(false);
    });
});
