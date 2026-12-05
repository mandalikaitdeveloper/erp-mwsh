/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { OutletReceiptDialog } from "@/features/warehouse/item-stock/outlet/components/outlet-receipt-dialog";
import { OUTLET_RECEIPT_SAVED } from "@/features/warehouse/item-stock/outlet/outlet-messages";
import { notificationAtom } from "@/shared/store";
import { ITEM_ID } from "./outlet-fixtures";
import { shipmentFixture } from "./outlet-transfer-fixtures";

// CODE review fe r1, c-F1 (FS12): the receipt dialog uses the outcome layer. The hook is mocked here;
// the hook tests (use.transfer.test.tsx) prove the key and the payload.
const outcome = vi.hoisted(() => ({
    status: "idle" as string,
    isSaving: false,
    canResend: false,
    resending: false,
    attempt: null as null | { payload: { expected_version: number; lines: { item_id: string; received_qty: number }[] } },
    firstSendFailure: null as null | { key: string; error: ApiClientError },
    postReplayRejection: null as null | { key: string; error: ApiClientError },
    acknowledge: vi.fn(),
    submit: vi.fn(),
    resend: vi.fn(),
    checkData: vi.fn(),
    hookArgs: [] as unknown[][],
}));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
    useActionTransferOutletReceipt: (...args: unknown[]) => { outcome.hookArgs.push(args); return outcome; },
}));

const slot = {} as never;
const renderDialog = (onOpenChange = vi.fn(), store = createStore()) => {
    render(<Provider store={store}><OutletReceiptDialog transfer={shipmentFixture()} slot={slot} onOpenChange={onOpenChange} /></Provider>);
    return { onOpenChange, store };
};
const input = () => screen.getByLabelText("Jumlah diterima Gor 30") as HTMLInputElement;

beforeEach(() => {
    Object.assign(outcome, { status: "idle", isSaving: false, canResend: false, resending: false, attempt: null, firstSendFailure: null, postReplayRejection: null, hookArgs: [] });
    outcome.submit.mockResolvedValue({ sent: true });
    outcome.resend.mockResolvedValue({ sent: true });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("OutletReceiptDialog", () => {
    it("hands the page slot and the transfer slug to the outcome hook", () => {
        renderDialog();
        expect(outcome.hookArgs[0]?.slice(0, 2)).toEqual(["trf-0007", slot]);
    });

    it("submits the received quantities, toasts the saved text, and closes after a confirmed save", async () => {
        const { onOpenChange, store } = renderDialog();
        fireEvent.change(input(), { target: { value: "9" } });
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));
        await waitFor(() => expect(outcome.submit).toHaveBeenCalledWith({ expected_version: 3, lines: [{ item_id: ITEM_ID, received_qty: 9 }] }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom)).toMatchObject({ title: "Transfer Stok", message: OUTLET_RECEIPT_SAVED });
    });

    it("neither closes nor toasts when the hook sent nothing", async () => {
        outcome.submit.mockResolvedValue({ sent: false, reason: "blocked" });
        const { onOpenChange, store } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));
        await waitFor(() => expect(outcome.submit).toHaveBeenCalledTimes(1));
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(store.get(notificationAtom).message).not.toBe(OUTLET_RECEIPT_SAVED);
    });

    it("stays open and shows a rejected first send", async () => {
        outcome.submit.mockRejectedValueOnce(new ApiClientError(409, "Dokumen berubah. Muat ulang.", { code: "STALE_VERSION" }));
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));
        expect(await screen.findByText("Dokumen berubah. Muat ulang.")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("locks the form while the answer is uncertain and offers Periksa Data and Kirim Ulang only", () => {
        Object.assign(outcome, { status: "uncertain", canResend: true });
        renderDialog();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(input().disabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Terima" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(outcome.checkData).toHaveBeenCalledTimes(1);
        expect((screen.getByRole("button", { name: "Kirim Ulang" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("restores the frozen payload of the held attempt", () => {
        Object.assign(outcome, { status: "uncertain", canResend: true, attempt: { payload: { expected_version: 3, lines: [{ item_id: ITEM_ID, received_qty: 4 }] } } });
        renderDialog();
        expect(input().value).toBe("4");
    });

    it("resends the same command and closes after the confirmed answer", async () => {
        Object.assign(outcome, { status: "uncertain", canResend: true });
        const { onOpenChange, store } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(outcome.resend).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(outcome.submit).not.toHaveBeenCalled();
        expect(store.get(notificationAtom)).toMatchObject({ message: OUTLET_RECEIPT_SAVED });
    });

    it("keeps the dialog locked after an unlisted resend rejection", async () => {
        Object.assign(outcome, { status: "uncertain", canResend: true });
        outcome.resend.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", {}));
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Terlalu banyak permintaan")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(input().disabled).toBe(true);
    });

    it("asks before it closes with an uncertain answer", () => {
        Object.assign(outcome, { status: "uncertain", canResend: true });
        const { onOpenChange } = renderDialog();
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Batal" }));
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("shows a confirmed rejection that the hook reports and acknowledges it", async () => {
        outcome.firstSendFailure = { key: "key-1", error: new ApiClientError(409, "Status transfer berubah", { code: "STOCK_TRANSFER_STATE_INVALID" }) };
        renderDialog();
        expect(await screen.findByText("Status transfer berubah")).toBeTruthy();
        expect(outcome.acknowledge).toHaveBeenCalledWith("key-1");
    });
});
