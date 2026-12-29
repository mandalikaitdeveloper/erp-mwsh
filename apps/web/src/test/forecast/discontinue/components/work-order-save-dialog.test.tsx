/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseDiscontinueWorkOrderSaveDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { notificationAtom } from "@/shared/store";
import { ALKOHOL_ITEM_ID, BOTOL_ITEM_ID, FG_ITEM_ID, PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({ useSave: vi.fn(), submit: vi.fn(), resend: vi.fn(), checkData: vi.fn(), acknowledge: vi.fn(), discard: vi.fn() }));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/discontinue/use.discontinue-material")>()),
    useActionDiscontinueWorkOrderSave: mocks.useSave,
}));

import { WorkOrderSaveDialog } from "@/features/forecast/discontinue/components/work-order-save-dialog";

const SAVED: ResponseDiscontinueWorkOrderSaveDTO = { created: 1, updated: 0, deleted: 0, skipped: [], replayed: false };

const outcome = (overrides: Record<string, unknown> = {}) => ({
    status: "idle",
    error: null,
    reloadError: null,
    isSaving: false,
    attempt: null,
    postReplayRejection: null,
    firstSendFailure: null,
    resending: false,
    canResend: false,
    submit: mocks.submit,
    resend: mocks.resend,
    checkData: mocks.checkData,
    acknowledge: mocks.acknowledge,
    discard: mocks.discard,
    ...overrides,
});

const uncertain = () => outcome({ status: "uncertain", error: new ApiOutcomeUnknownError("network", new TypeError("x")), canResend: true });

function renderDialog(period = PERIOD, onClose = vi.fn(), store = createStore()) {
    const wrap = (children: ReactNode) => <JotaiProvider store={store}>{children}</JotaiProvider>;
    const view = render(wrap(<WorkOrderSaveDialog period={period} onClose={onClose} />));
    return { ...view, onClose, store, rerenderWith: (next: typeof PERIOD) => view.rerender(wrap(<WorkOrderSaveDialog period={next} onClose={onClose} />)) };
}

function renderDialogWithSlot(slot: CommandAttemptSlot<{ month: number; year: number }, string | null, string>) {
    return render(<JotaiProvider store={createStore()}><WorkOrderSaveDialog period={PERIOD} slot={slot} onClose={vi.fn()} /></JotaiProvider>);
}

afterEach(() => vi.resetAllMocks());

describe("WorkOrderSaveDialog", () => {
    it("saves the period on confirm and shows the result with a success notification", async () => {
        mocks.useSave.mockReturnValue(outcome());
        mocks.submit.mockResolvedValueOnce({ sent: true, response: SAVED });

        const { store, onClose } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("1 dibuat, 0 diperbarui, 0 dihapus, 0 dilewati.")).toBeTruthy();
        expect(mocks.submit.mock.calls).toEqual([[PERIOD]]);
        expect(store.get(notificationAtom).message).toBe("1 dibuat, 0 diperbarui, 0 dihapus, 0 dilewati");
        expect(onClose).not.toHaveBeenCalled();
    });

    it("keeps the period of the open when the page period changes", async () => {
        mocks.useSave.mockReturnValue(outcome());
        mocks.submit.mockResolvedValueOnce({ sent: true, response: SAVED });

        const { rerenderWith } = renderDialog();
        rerenderWith({ month: 12, year: 2026 });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(mocks.submit.mock.calls).toEqual([[PERIOD]]));
        expect(screen.getByText("Nov 2026")).toBeTruthy();
    });

    it("disables both buttons while the save runs", () => {
        mocks.useSave.mockReturnValue(outcome({ status: "saving", isSaving: true }));

        renderDialog();

        expect(screen.getByRole("button", { name: "Menyimpan..." })).toHaveProperty("disabled", true);
        expect(screen.getByRole("button", { name: "Batal" })).toHaveProperty("disabled", true);
    });

    it("FS12: an uncertain outcome shows the notice, replaces Simpan with Kirim Ulang, and resends only the same pair", async () => {
        mocks.useSave.mockReturnValue(uncertain());
        mocks.resend.mockResolvedValueOnce({ sent: true, response: SAVED });

        renderDialog();

        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(mocks.resend).toHaveBeenCalledTimes(1));
        expect(mocks.submit).not.toHaveBeenCalled();
        expect(await screen.findByText("1 dibuat, 0 diperbarui, 0 dihapus, 0 dilewati.")).toBeTruthy();
    });

    it("FS12: Batal during an uncertain outcome asks for confirmation, then discards the attempt and closes", () => {
        mocks.useSave.mockReturnValue(uncertain());
        mocks.discard.mockReturnValue(true);

        const { onClose } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        expect(onClose).not.toHaveBeenCalled();
        expect(mocks.discard).not.toHaveBeenCalled();
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(mocks.discard).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("FS12: the confirmed close keeps the dialog open when the attempt cannot be discarded", () => {
        mocks.useSave.mockReturnValue(uncertain());
        mocks.discard.mockReturnValue(false);

        const { onClose } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

        expect(mocks.discard).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
    });

    it("FS12: no close and no confirm is offered while a resend is in flight", () => {
        mocks.useSave.mockReturnValue(outcome({ status: "saving", isSaving: true, resending: true, canResend: true }));

        const { onClose } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();
        expect(mocks.discard).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it("FS12: a dialog that mounts over a held attempt takes its period and passes the slot to the hook", () => {
        const slot = { attempt: null } as unknown as CommandAttemptSlot<{ month: number; year: number }, string | null, string>;
        mocks.useSave.mockReturnValue(outcome({ ...uncertain(), attempt: { payload: { month: 10, year: 2026 } } }));

        renderDialogWithSlot(slot);

        expect(mocks.useSave.mock.calls[0]).toEqual([slot]);
        expect(screen.getByText("Okt 2026")).toBeTruthy();
    });

    it("FS12: Periksa Data checks the saved state while uncertain", () => {
        mocks.useSave.mockReturnValue(uncertain());
        mocks.checkData.mockResolvedValue(true);

        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));

        expect(mocks.checkData).toHaveBeenCalledTimes(1);
    });

    it("shows a confirmed failure, acknowledges it, and keeps Simpan for a retry", async () => {
        const error = new ApiClientError(422, "Periode tidak valid", { success: false, code: "VALIDATION_ERROR" });
        mocks.useSave.mockReturnValue(outcome({ status: "failure", error, firstSendFailure: { key: "k1", error } }));

        renderDialog();

        expect(await screen.findByText("Periode tidak valid")).toBeTruthy();
        await waitFor(() => expect(mocks.acknowledge.mock.calls).toEqual([["k1"]]));
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });

    it("AC20: a 409 WORK_ORDER_LINKED_TO_PO shows the PO number and the way out", async () => {
        const error = new ApiClientError(409, "server text", { success: false, code: "WORK_ORDER_LINKED_TO_PO", details: { po_numbers: ["PO-0012"] } });
        mocks.useSave.mockReturnValue(outcome({ status: "failure", error, firstSendFailure: { key: "k2", error } }));

        renderDialog();

        expect(await screen.findByText("WO terhubung ke PO PO-0012. Minta koreksi PO atau batalkan sisa PO terlebih dahulu")).toBeTruthy();
    });

    it("AC11: lists the counts and each skipped material by SKU with its reason", async () => {
        mocks.useSave.mockReturnValue(outcome());
        mocks.submit.mockResolvedValueOnce({
            sent: true,
            response: {
                created: 2, updated: 1, deleted: 0, replayed: false,
                skipped: [
                    { item_id: ALKOHOL_ITEM_ID, sku: "RM-1", code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" },
                    { item_id: BOTOL_ITEM_ID, sku: "RM-2", code: "ITEM_PERIOD_FINALIZED" },
                    { item_id: FG_ITEM_ID, sku: "FG-1", code: "WORK_ORDER_APPROVED" },
                ],
            },
        });

        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("2 dibuat, 1 diperbarui, 0 dihapus, 3 dilewati.")).toBeTruthy();
        expect(screen.getByText("RM-1: Work Order sudah dialokasikan ke PO")).toBeTruthy();
        expect(screen.getByText("RM-2: Periode material sudah difinalisasi")).toBeTruthy();
        expect(screen.getByText("FG-1: Work Order sudah disetujui")).toBeTruthy();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("tells the user that a replay returned the first result", async () => {
        mocks.useSave.mockReturnValue(outcome());
        mocks.submit.mockResolvedValueOnce({ sent: true, response: { ...SAVED, replayed: true } });

        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect((await screen.findByRole("status")).textContent).toContain("sudah tersimpan sebelumnya");
    });
});
