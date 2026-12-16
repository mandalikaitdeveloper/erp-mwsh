/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ reverse: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { PenyerahanActions } from "@/features/qc/penyerahan/components/penyerahan-actions";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { documentOf, wireReversed } from "./penyerahan.fixtures";
import { QC_STAFF, READER } from "./penyerahan.render";

const reverse = vi.mocked(penyerahanService.reverse);
const HEAD = [...QC_STAFF, "qc:penyerahan:reverse"];
let invalidate: ReturnType<typeof setupQueryClient>["invalidate"];
function show(grants: string[], fields: Record<string, unknown> = {}) {
  const setup = setupQueryClient();
  invalidate = setup.invalidate;
  render(<Provider store={signInWith(grants)}><PenyerahanActions document={documentOf(fields)} /></Provider>, { wrapper: setup.wrapper });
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
  show(READER);
  fireEvent.click(screen.getByRole("button", { name: "Cetak" }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  expect(await printMock.mock.calls[0]![0]()).toContain("QCH-202612-00001");
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
});

it("permission matrix: QC staff cannot reverse, and nobody reverses twice (AC19)", () => {
  show(QC_STAFF);
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  document.body.innerHTML = "";
  show(HEAD, wireReversed());
  expect(screen.queryByRole("button", { name: "Batalkan Penyerahan" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cetak" })).toBeTruthy();
});

it("AC19 Kepala QC reverses with a reason, and the lots, the stocks, and the document read again", async () => {
  reverse.mockResolvedValue(documentOf(wireReversed()));
  show(HEAD);
  const { dialog, confirm } = ask("");
  expect(dialog.getByText("982 Pcs kembali ke Gudang QC.")).toBeTruthy();
  confirm();
  expect(await dialog.findByText(/^Alasan .*wajib/)).toBeTruthy();
  expect(reverse).not.toHaveBeenCalled();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Salah gudang" } });
  confirm();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(reverse.mock.calls).toEqual([["qch-1", { expected_version: 1, reason: "Salah gudang", idempotency_key: expect.any(String) }]]);
  const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
  for (const key of ["qc.penyerahan", "qc.incoming", "purchase-po", "inventory.rm.stock", "inventory.fg.stock"]) expect(keys).toContain(key);
});

it("AC20 a warehouse that holds less shows the message of the server", async () => {
  reverse.mockRejectedValue(new ApiClientError(400, "Stok Kandangan tidak mencukupi untuk membatalkan penyerahan ini", { code: "STOCK_INSUFFICIENT" }));
  show(HEAD);
  const { dialog, confirm } = ask("Salah gudang");
  confirm();
  expect(await dialog.findByText("Stok Kandangan tidak mencukupi untuk membatalkan penyerahan ini")).toBeTruthy();
});

it("FS10 after a lost answer the second try sends the same key", async () => {
  reverse.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(documentOf(wireReversed()));
  show(HEAD);
  const { dialog, confirm } = ask("Salah gudang");
  confirm();
  expect(await dialog.findByText(/^Status pembatalan belum pasti/)).toBeTruthy();
  confirm();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(reverse.mock.calls[1]).toEqual(reverse.mock.calls[0]);
});
