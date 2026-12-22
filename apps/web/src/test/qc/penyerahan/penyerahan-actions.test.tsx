/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ reverse: vi.fn(), detail: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

import { ApiClientError } from "@/lib/api";
import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components/penyerahan-detail";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";
import { documentOf, wireReversed } from "./penyerahan.fixtures";
import { QC_STAFF, READER } from "./penyerahan.render";

const reverse = vi.mocked(penyerahanService.reverse);
const HEAD = [...QC_STAFF, "qc:penyerahan:reverse"];
const detail = vi.mocked(penyerahanService.detail);
let invalidate: ReturnType<typeof setupQueryClient>["invalidate"];
/** The detail page: it owns the attempt of the reversal. */
async function show(grants: string[], fields: Record<string, unknown> = {}) {
  const setup = setupQueryClient();
  const store = signInWith(grants);
  invalidate = setup.invalidate;
  detail.mockResolvedValue(documentOf(fields));
  render(<Provider store={store}><PenyerahanDetailPage slug="qch-1" /></Provider>, { wrapper: setup.wrapper });
  await screen.findByRole("button", { name: "Cetak" });
  return store;
}
const ask = (reason: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Batalkan Penyerahan" }));
  const dialog = within(screen.getByRole("alertdialog", { name: "Batalkan Penyerahan QCH-202612-00001?" }));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: reason } });
  return { dialog, confirm: () => fireEvent.click(dialog.getByRole("button", { name: "Batalkan Penyerahan" })) };
};
beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { vi.resetAllMocks(); });

it("AC18 a reader prints the document and cannot reverse it", async () => {
  await show(READER);
  fireEvent.click(screen.getByRole("button", { name: "Cetak" }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  expect(await printMock.mock.calls[0]![0]()).toContain("QCH-202612-00001");
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
});

it("permission matrix: QC staff cannot reverse, and nobody reverses twice (AC19)", async () => {
  await show(QC_STAFF);
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  cleanup();
  await show(HEAD, wireReversed());
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cetak" })).toBeTruthy();
});

it("AC19 Kepala QC reverses with a reason, and the lots, the stocks, and the document read again", async () => {
  reverse.mockResolvedValue(documentOf(wireReversed()));
  await show(HEAD);
  const { dialog, confirm } = ask("");
  expect(dialog.getByText("982 Pcs kembali ke Gudang QC.")).toBeTruthy();
  confirm();
  expect(await dialog.findByText(/^Alasan .*wajib/)).toBeTruthy();
  expect(reverse).not.toHaveBeenCalled();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Salah gudang" } });
  confirm();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(reverse.mock.calls).toEqual([["qch-1", { expected_version: 1, reason: "Salah gudang", idempotency_key: expect.any(String) }, expect.any(Function)]]);
  const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
  for (const key of ["qc.penyerahan", "qc.incoming", "purchase-po", "warehouse.item-stock", "warehouse.item-stock.tab"]) expect(keys).toContain(key);
});

it("AC20 a warehouse that holds less shows the message of the server", async () => {
  reverse.mockRejectedValue(new ApiClientError(400, "Stok Kandangan tidak mencukupi untuk membatalkan penyerahan ini", { code: "STOCK_INSUFFICIENT" }));
  await show(HEAD);
  const { dialog, confirm } = ask("Salah gudang");
  confirm();
  expect(await dialog.findByText("Stok Kandangan tidak mencukupi untuk membatalkan penyerahan ini")).toBeTruthy();
});

const lose = async (reason = "Salah gudang") => {
  reverse.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const store = await show(HEAD);
  const { dialog, confirm } = ask(reason);
  confirm();
  expect(await dialog.findByText("Status penyimpanan belum pasti")).toBeTruthy();
  return { dialog, store };
};

it("FS12 a lost answer locks the reason through a close, and Kirim Ulang sends the same request", async () => {
  const { dialog } = await lose();
  expect(dialog.getByRole<HTMLTextAreaElement>("textbox").closest("fieldset")?.disabled).toBe(true);
  expect(dialog.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
  await leaveUnknown();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Batalkan Penyerahan" }));
  const again = within(screen.getByRole("alertdialog"));
  expect(again.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Salah gudang");
  reverse.mockResolvedValueOnce(documentOf(wireReversed()));
  detail.mockResolvedValue(documentOf(wireReversed()));
  fireEvent.click(again.getByRole("button", { name: "Kirim Ulang" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(reverse.mock.calls[1]!.slice(0, 2)).toEqual(reverse.mock.calls[0]!.slice(0, 2));
  expect(await screen.findByText(/^Dibatalkan oleh/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
});

it("DS-M07 Escape asks before it leaves an unknown reversal, and Kembali keeps the dialog", async () => {
  const { dialog } = await lose();
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  await stayUnknown();
  expect(dialog.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
});

it("FS12 an answer that proves nothing stays readable, and an already cancelled document ends the attempt", async () => {
  const { dialog } = await lose();
  reverse.mockRejectedValueOnce(new ApiClientError(409, "Kandangan sedang stock opname SO-1.", { code: "STOCK_WAREHOUSE_FROZEN" }));
  fireEvent.click(dialog.getByRole("button", { name: "Kirim Ulang" }));
  expect(await dialog.findByText(/Kandangan sedang stock opname SO-1\./)).toBeTruthy();
  expect(dialog.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  reverse.mockRejectedValueOnce(new ApiClientError(400, "Penyerahan sudah dibatalkan", { code: "QC_STATE_INVALID" }));
  fireEvent.click(dialog.getByRole("button", { name: "Kirim Ulang" }));
  expect(await dialog.findByText("Penyerahan sudah dibatalkan")).toBeTruthy();
  expect(dialog.queryByText("Status penyimpanan belum pasti")).toBeNull();
});

it("FS12 a saved reversal with a failed refresh cannot start again, and Muat Ulang reads the document", async () => {
  await show(HEAD);
  reverse.mockResolvedValueOnce(documentOf(wireReversed()));
  detail.mockRejectedValueOnce(new ApiClientError(503, "x"));
  ask("Salah gudang").confirm();
  expect(await screen.findByText("Pembatalan tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  detail.mockResolvedValue(documentOf(wireReversed()));
  fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
  expect(await screen.findByText(/^Dibatalkan oleh/)).toBeTruthy();
  expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull();
});

it("another session starts a clean page without the attempt", async () => {
  const { store } = await lose();
  act(() => store.set(currentUserAtom, testUser(HEAD, { id: "other" })));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  expect(reverse).toHaveBeenCalledTimes(1);
});

it("DS-O04: a refusal of the form focuses the reason, and one of the server without a field focuses its message", async () => {
  await show(HEAD);
  const { dialog, confirm } = ask("");
  // Radix focuses the reason at the open, so each save starts from its button.
  const save = () => { dialog.getByRole("button", { name: "Batalkan Penyerahan" }).focus(); confirm(); };
  save();
  await waitFor(() => expect(dialog.getByRole("textbox").getAttribute("aria-invalid")).toBe("true"));
  await waitFor(() => expect(document.activeElement).toBe(dialog.getByRole("textbox")));
  expect(reverse).not.toHaveBeenCalled();

  reverse.mockRejectedValueOnce(new ApiClientError(409, "Stok gudang tidak cukup", { code: "STOCK_INSUFFICIENT" }));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Salah gudang" } });
  save();
  const message = await dialog.findByText("Stok gudang tidak cukup");
  await waitFor(() => expect(document.activeElement).toBe(message.closest("[data-form-error]")));
});
