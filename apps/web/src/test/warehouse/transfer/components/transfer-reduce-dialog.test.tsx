/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { notificationAtom } from "@/shared/store";
import { describe, expect, it, vi } from "vitest";
import { TransferReduceDialog } from "@/features/warehouse/transfer/components/transfer-reduce-dialog";

const mutate = vi.hoisted(() => vi.fn(async () => ({ sent: true })));
const outcome = vi.hoisted(() => ({ status: "idle", isSaving: false, canResend: false, resend: vi.fn(), firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({ useActionReduceTransferReservation: () => ({ ...outcome, submit: mutate }) }));

describe("TransferReduceDialog", () => {
  it("submits changed quantities and reason", async () => { const close = vi.fn(); const store = createStore(); render(<Provider store={store}><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={close} /></Provider>); fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } }); fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } }); fireEvent.click(screen.getByRole("button", { name: "Simpan" })); await waitFor(() => expect(mutate).toHaveBeenCalledWith({ lines: [{ line_id: "00000000-0000-4000-8000-000000000001", reserved_qty: 6 }], reason: "Perubahan", expected_version: 1 })); expect(close).toHaveBeenCalledWith(false); expect(store.get(notificationAtom)).toMatchObject({ message: "Reservasi dikurangi" }); });
  it("validates the reason and the prepared quantity", async () => {
    mutate.mockClear();
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Alasan wajib diisi")).toBeDefined());
    expect(screen.getByText("Tidak boleh kurang dari jumlah disiapkan (5)")).toBeDefined();
    expect(mutate).not.toHaveBeenCalled();
  });
  it("does not expose unknown error details", async () => {
    mutate.mockRejectedValueOnce(new Error("internal secret"));
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Gagal menyimpan. Coba lagi.")).toBeDefined();
    expect(screen.queryByText("internal secret")).toBeNull();
  });

  it("locks the dialog while an answer is uncertain", () => {
    outcome.status = "uncertain"; outcome.canResend = true;
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("disabled", true);
    outcome.status = "idle"; outcome.canResend = false;
  });

  it("restores the held reduction after the dialog reopens", () => {
    outcome.status = "uncertain"; outcome.canResend = true;
    Object.assign(outcome, { attempt: { payload: { lines: [{ line_id: "00000000-0000-4000-8000-000000000001", reserved_qty: 6 }], reason: "Perubahan", expected_version: 1 } } });
    const props = { open: true, slug: "transfer", version: 1, documentNumber: "TRF-1", items: [{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }], onOpenChange: vi.fn() };
    const view = render(<Provider><TransferReduceDialog {...props} /></Provider>);
    expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("value", "6");
    view.unmount();
    render(<Provider><TransferReduceDialog {...props} /></Provider>);
    expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("value", "6");
    expect(screen.getByRole("textbox", { name: "Alasan*" })).toHaveProperty("value", "Perubahan");
    Object.assign(outcome, { attempt: null }); outcome.status = "idle"; outcome.canResend = false;
  });

});
