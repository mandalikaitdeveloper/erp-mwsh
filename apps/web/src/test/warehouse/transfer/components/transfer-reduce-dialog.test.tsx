/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { describe, expect, it, vi } from "vitest";
import { TransferReduceDialog } from "@/features/warehouse/transfer/components/transfer-reduce-dialog";

const query = vi.hoisted(() => ({ invalidate: vi.fn(async () => undefined), fetch: vi.fn(async () => ({ version: 2, status: "DRAFT", items: [{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }] })) }));
vi.mock("@tanstack/react-query", async (original) => ({ ...await original<typeof import("@tanstack/react-query")>(), useQueryClient: () => ({ invalidateQueries: query.invalidate, query: query.fetch }) }));
const mutate = vi.hoisted(() => vi.fn(async (_body: { lines: { line_id: string; reserved_qty: number }[]; reason: string; expected_version: number }) => ({ sent: true })));
const outcome = vi.hoisted(() => ({ status: "idle", isSaving: false, canResend: false, resend: vi.fn(), checkData: vi.fn(), firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({ useActionReduceTransferReservation: () => ({ ...outcome, submit: mutate }) }));

describe("TransferReduceDialog", () => {
  it("submits changed quantities and reason", async () => { const close = vi.fn(); const store = createStore(); render(<Provider store={store}><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={close} /></Provider>); fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } }); fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } }); fireEvent.click(screen.getByRole("button", { name: "Simpan" })); await waitFor(() => expect(mutate).toHaveBeenCalledWith({ lines: [{ line_id: "00000000-0000-4000-8000-000000000001", reserved_qty: 6 }], reason: "Perubahan", expected_version: 1 })); expect(close).toHaveBeenCalledWith(false); expect(store.get(notificationAtom)).toMatchObject({ message: "Reservasi dikurangi" }); });
  it("uses whole units for FG reservations", () => {
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" entityType="FG" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    expect(screen.getByLabelText("Dipesan baru Barang").getAttribute("step")).toBe("1");
  });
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

  it("closes and reports the server message when the fresh transfer cannot be reduced", async () => {
    mutate.mockRejectedValueOnce(new ApiClientError(409, "Transfer sudah dikirim", { code: "STOCK_TRANSFER_STATE_INVALID" }));
    query.fetch.mockResolvedValueOnce({ version: 2, status: "IN_TRANSIT", items: [] });
    const close = vi.fn(); const store = createStore();
    render(<Provider store={store}><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={close} /></Provider>);
    fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    expect(store.get(notificationAtom).message).toBe("Transfer sudah dikirim");
  });

  it("reloads the version after a stale reduction", async () => {
    mutate.mockClear(); query.invalidate.mockClear();
    mutate.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" })).mockResolvedValueOnce({ sent: true });
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Versi lama");
    await waitFor(() => expect(query.invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["warehouse.transfer", "detail", "transfer"] })));
    await waitFor(() => expect(query.fetch).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["warehouse.transfer", "detail", "transfer"], staleTime: 0 })));
    await waitFor(() => expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("value", "8"));
    fireEvent.change(screen.getByLabelText("Dipesan baru Barang"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
    expect(mutate.mock.calls[1]?.[0]).toMatchObject({ expected_version: 2 });
  });

  it("locks the dialog while an answer is uncertain", () => {
    outcome.status = "uncertain"; outcome.canResend = true;
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    expect(outcome.checkData).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("disabled", true);
    outcome.status = "idle"; outcome.canResend = false;
  });

  it("shows an unlisted resend rejection and keeps the dialog locked", async () => {
    outcome.status = "uncertain"; outcome.canResend = true;
    outcome.resend.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan"));
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect(await screen.findByText("Terlalu banyak permintaan")).toBeDefined();
    expect(screen.getByLabelText("Dipesan baru Barang")).toHaveProperty("disabled", true);
    outcome.status = "idle"; outcome.canResend = false;
  });

  it.each(["firstSendFailure", "postReplayRejection"] as const)("maps and acknowledges %s", async (kind) => {
    const failure = { key: "attempt-1", error: new ApiClientError(422, "Tidak valid", { details: [{ path: ["reason"], message: "Alasan ditolak" }] }) };
    Object.assign(outcome, { [kind]: failure }); outcome.acknowledge.mockClear();
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    expect(await screen.findByText("Alasan ditolak")).toBeDefined();
    expect(outcome.acknowledge.mock.calls).toEqual([["attempt-1"]]);
    Object.assign(outcome, { [kind]: null });
  });

  it("requires at least one lower reservation", async () => {
    mutate.mockClear();
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang" }, reserved_qty: 8, prepared_qty: 5 }]} onOpenChange={() => undefined} /></Provider>);
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Perubahan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Isi minimal satu Dipesan baru yang lebih kecil")).toBeDefined();
    expect(mutate.mock.calls).toEqual([]);
  });
  it("confirms close while uncertain", () => {
    outcome.status = "uncertain"; outcome.canResend = true; const close = vi.fn();
    render(<Provider><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[]} onOpenChange={close} /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" })).toBeDefined();
    expect(close.mock.calls).toEqual([]);
    outcome.status = "idle"; outcome.canResend = false;
  });
  it("closes and announces a successful resend", async () => {
    outcome.status = "uncertain"; outcome.canResend = true; outcome.resend.mockReset(); outcome.resend.mockResolvedValueOnce({ sent: true });
    const close = vi.fn(); const store = createStore();
    render(<Provider store={store}><TransferReduceDialog open slug="transfer" version={1} documentNumber="TRF-1" items={[]} onOpenChange={close} /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(close.mock.calls).toEqual([[false]]));
    expect(outcome.resend.mock.calls).toEqual([[]]);
    expect(store.get(notificationAtom).message).toBe("Reservasi dikurangi");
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
