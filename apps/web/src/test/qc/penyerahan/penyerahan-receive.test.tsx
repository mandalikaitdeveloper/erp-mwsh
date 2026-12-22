/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: vi.fn() }));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ receive: vi.fn(), reverse: vi.fn(), detail: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

import { ApiClientError } from "@/lib/api";
import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components/penyerahan-detail";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { leaveUnknown, setupQueryClient } from "../qc.render";
import { documentOf, FG_WAREHOUSE, wireLine, wireSent } from "./penyerahan.fixtures";

// "Terima" by the warehouse (final-decision BR37 to BR40, AC46 to AC49).
const receive = vi.mocked(penyerahanService.receive);
const detail = vi.mocked(penyerahanService.detail);
const reverse = vi.mocked(penyerahanService.reverse);
const WAREHOUSE = ["qc:penyerahan:read", "qc:penyerahan:receive", "warehouse:read:wh-rm"];
const LINES = [wireLine({ received_qty: null }), wireLine({ slug: "qchi-2", qty: 50, received_qty: null, lot: { slug: "lot-0014", lot_code: "LOT-0014", supplier_batch: null } })];
beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { vi.resetAllMocks(); });

async function show(fields: Record<string, unknown> = {}, grants = WAREHOUSE) {
  const setup = setupQueryClient();
  detail.mockResolvedValue(documentOf(wireSent({ can_receive: true, ...fields })));
  render(<Provider store={signInWith(grants)}><PenyerahanDetailPage slug="qch-1" /></Provider>, { wrapper: setup.wrapper });
  await screen.findByRole("button", { name: "Cetak" });
  return setup.invalidate;
}
const open = () => {
  fireEvent.click(screen.getByRole("button", { name: "Terima" }));
  const dialog = within(screen.getByRole("dialog", { name: "Terima QCH-202612-00001" }));
  const quantity = (lot: string) => within(dialog.getByRole("group", { name: lot })).getByRole<HTMLInputElement>("textbox", { name: "Jumlah diterima" });
  return { dialog, quantity, type: (lot: string, value: string) => fireEvent.change(quantity(lot), { target: { value } }), press: (name: string) => fireEvent.click(dialog.getByRole("button", { name })) };
};

it("AC46 the dialog starts with the sent quantity, and Terima sends it without a reason", async () => {
  const invalidate = await show();
  expect(screen.getByText("Menunggu diterima gudang")).toBeTruthy();
  const { dialog, quantity, press } = open();
  expect(quantity("LOT-0012").value).toBe("982");
  expect(dialog.getByText("Jumlah sesuai")).toBeTruthy();
  expect(dialog.queryByRole("textbox", { name: "Alasan selisih" })).toBeNull();
  receive.mockResolvedValue(documentOf());
  detail.mockResolvedValue(documentOf());
  press("Terima");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(receive.mock.calls).toEqual([["qch-1", { expected_version: 1, items: [{ item_slug: "qchi-1", received_qty: 982 }], idempotency_key: expect.any(String) }, expect.any(Function)]]);
  expect(await screen.findByText(/^gudang@example.com · /)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Terima" })).toBeNull();
  const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
  for (const key of ["qc.penyerahan", "qc.incoming", "warehouse.item-stock", "warehouse.item-stock.tab"]) expect(keys).toContain(key);
});

it("AC58 the line shows the supplier batch of the final decision, B-2412, not the batch before the change", async () => {
  await show({ items: [wireLine({ received_qty: null, lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "B-2412" } })] });
  const row = screen.getByRole("row", { name: /LOT-0012/ });
  expect(within(row).getByText("B-2412")).toBeTruthy();
  expect(screen.queryByText("B-2411")).toBeNull();
});

it("BR60 the Batch cell shows an internal number with Tanpa batch supplier, and a supplier batch without it", async () => {
  await show({ items: [
    wireLine({ received_qty: null, lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true } }),
    wireLine({ slug: "qchi-2", received_qty: null, lot: { slug: "lot-0014", lot_code: "LOT-0014", supplier_batch: "B-2413", supplier_batch_internal: false } }),
  ] });
  const marked = within(screen.getByRole("row", { name: /LOT-0012/ }));
  expect(marked.getByText("SJ-2612-IMP-001")).toBeTruthy();
  expect(marked.getByText("Tanpa batch supplier")).toBeTruthy();
  const plain = within(screen.getByRole("row", { name: /LOT-0014/ }));
  expect(plain.getByText("B-2413")).toBeTruthy();
  expect(plain.queryByText("Tanpa batch supplier")).toBeNull();
});

// BR1-S2-04: I17 allows inner spaces, and "B  1" and "B 1" are two batches of one item (BR47), as FE1-06 on the Incoming.
it("AC58 the Batch cell keeps the inner spaces of the supplier batch", async () => {
  await show({ items: [wireLine({ received_qty: null, lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "B  1" } })] });
  const row = screen.getByRole("row", { name: /LOT-0012/ });
  const shown = within(row).getByText("B  1", { normalizer: (text) => text });
  expect(shown.className).toContain("whitespace-pre-wrap");
});

it("AC47 a short line needs a reason and shows the difference", async () => {
  await show({ items: LINES });
  const { dialog, type, press } = open();
  type("LOT-0012", "955");
  expect(dialog.getByText("Selisih 27 Pcs kembali ke Gudang QC")).toBeTruthy();
  press("Terima");
  expect(await dialog.findByText("Alasan selisih wajib diisi")).toBeTruthy();
  expect(receive).not.toHaveBeenCalled();
  fireEvent.change(dialog.getByRole("textbox", { name: "Alasan selisih" }), { target: { value: " Kurang satu box " } });
  receive.mockResolvedValue(documentOf());
  press("Terima");
  await waitFor(() => expect(receive).toHaveBeenCalledTimes(1));
  expect(receive.mock.calls[0]![1]).toMatchObject({ items: [{ item_slug: "qchi-1", received_qty: 955 }, { item_slug: "qchi-2", received_qty: 50 }], reason: "Kurang satu box" });
});

it("AC48 nothing arrived: the button says Tolak Semua", async () => {
  await show();
  const { type, press, dialog } = open();
  type("LOT-0012", "0");
  fireEvent.change(dialog.getByRole("textbox", { name: "Alasan selisih" }), { target: { value: "Salah barang" } });
  receive.mockResolvedValue(documentOf({ status: "REJECTED", items: [wireLine({ received_qty: 0 })] }));
  press("Tolak Semua");
  await waitFor(() => expect(receive.mock.calls[0]?.[1]).toMatchObject({ items: [{ received_qty: 0 }], reason: "Salah barang" }));
});

it("more than QC sent, an empty field, and a fraction for an FG warehouse are refused at the line", async () => {
  await show({ destination_warehouse: FG_WAREHOUSE });
  const { dialog, type, press } = open();
  for (const [value, message] of [["983", "Paling banyak 982 Pcs."], ["", "Isi 0 kalau barang tidak datang."], ["10,5", "Jumlah harus bilangan bulat"]] as const) {
    type("LOT-0012", value);
    press("Terima");
    expect(await dialog.findByText(message)).toBeTruthy();
  }
  expect(receive).not.toHaveBeenCalled();
});

it("AB13 a person who cannot receive sees why, and has no button", async () => {
  await show({ can_receive: false });
  expect(screen.queryByRole("button", { name: "Terima" })).toBeNull();
  expect(screen.getByText(/Orang yang merilis atau menyerahkan barang tidak dapat menerimanya\./)).toBeTruthy();
});

it("the refusal of the server shows at its line", async () => {
  receive.mockRejectedValue(new ApiClientError(422, "x", { code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "received_qty"], message: "Paling banyak 900" }] }));
  await show();
  const { dialog, press } = open();
  press("Terima");
  expect(await dialog.findByText("Paling banyak 900")).toBeTruthy();
});

it("FS12 a lost answer keeps the values, and Kirim Ulang sends the same request", async () => {
  receive.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await show();
  const first = open();
  first.type("LOT-0012", "900");
  fireEvent.change(first.dialog.getByRole("textbox", { name: "Alasan selisih" }), { target: { value: "Kurang" } });
  first.press("Terima");
  expect(await first.dialog.findByText("Status penyimpanan belum pasti")).toBeTruthy();
  first.press("Tutup");
  await leaveUnknown();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const again = open();
  expect(again.quantity("LOT-0012").value).toBe("900");
  receive.mockResolvedValueOnce(documentOf());
  again.press("Kirim Ulang");
  await waitFor(() => expect(receive).toHaveBeenCalledTimes(2));
  expect(receive.mock.calls[1]!.slice(0, 2)).toEqual(receive.mock.calls[0]!.slice(0, 2));
});

it("AC49 Kepala QC takes a waiting document back, and the goods stay in Gudang QC", async () => {
  await show({ can_receive: false }, ["qc:penyerahan:read", "qc:penyerahan:reverse", "purchase:po:local:read"]);
  fireEvent.click(screen.getByRole("button", { name: "Batalkan Penyerahan" }));
  const dialog = within(screen.getByRole("alertdialog"));
  expect(dialog.getByText("982 Pcs tetap di Gudang QC dan dapat diserahkan lagi.")).toBeTruthy();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Salah gudang" } });
  const cancelled = documentOf(wireSent({ status: "CANCELLED", version: 2, reversed_by: "kepala@example.com", reversed_at: "2026-12-16T05:00:00.000Z", reverse_reason: "Salah gudang" }));
  reverse.mockResolvedValue(cancelled);
  detail.mockResolvedValue(cancelled);
  fireEvent.click(dialog.getByRole("button", { name: "Batalkan Penyerahan" }));
  expect(await screen.findByText(/^Dibatalkan oleh kepala@example.com/)).toBeTruthy();
});

it("DS-O04: a refusal of the form, then one of the server, focuses its line after the form opens again", async () => {
  await show({ items: LINES });
  const { dialog, quantity, type, press } = open();
  type("LOT-0014", "51");
  dialog.getByRole("button", { name: "Terima" }).focus();
  press("Terima");
  await waitFor(() => expect(document.activeElement).toBe(quantity("LOT-0014")));
  expect(receive).not.toHaveBeenCalled();

  receive.mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR", details: [{ path: ["items", 1, "received_qty"], message: "Jumlah tidak sesuai" }] }));
  type("LOT-0014", "50");
  dialog.getByRole("button", { name: "Terima" }).focus();
  press("Terima");
  await dialog.findByText("Jumlah tidak sesuai");
  await waitFor(() => expect(document.activeElement).toBe(quantity("LOT-0014")));
});
