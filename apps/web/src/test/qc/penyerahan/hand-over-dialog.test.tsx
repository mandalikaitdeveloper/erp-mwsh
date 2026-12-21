/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

const { navigate, blocker } = vi.hoisted(() => ({ navigate: vi.fn(), blocker: vi.fn() }));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ listLots: vi.fn(), list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useBlocker: (options: unknown) => { blocker(options); return { status: "idle" }; },
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { wireItemFields } from "../qc.fixtures";
import { FG_WAREHOUSE, documentOf, documentPage, lotPage, wireHoldLot, wireReadyLot } from "./penyerahan.fixtures";
import { QC_STAFF, openPage, tableRow } from "./penyerahan.render";

const listLots = vi.mocked(penyerahanService.listLots);
const create = vi.mocked(penyerahanService.create);
const second = wireReadyLot({ slug: "lot-0015", lot_code: "LOT-0015", version: 7, available_qty: 500, ...wireItemFields({ sku: "RM05", name: "TUTUP BOTOL", unit: "Pcs" }) });
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
const refused = (status: number, code: string, message: string, details?: unknown) => new ApiClientError(status, message, { code, message, ...(details ? { details } : {}) });

const pick = async (code: string) => fireEvent.click(within((await tableRow(new RegExp(code))).row).getByRole("checkbox", { name: `Pilih ${code}` }));
const toolbar = () => screen.getByRole<HTMLButtonElement>("button", { name: "Serahkan" });
const openRow = async (code = "LOT-0012") => {
  fireEvent.click(within((await tableRow(new RegExp(code))).row).getByRole("button", { name: `Serahkan ${code}` }));
  return within(screen.getByRole("dialog", { name: /^Serahkan ke/ }));
};
type Dialog = Awaited<ReturnType<typeof openRow>>;
const qtyOf = (dialog: Dialog, code = "LOT-0012") => within(dialog.getByRole("group", { name: code })).getByRole<HTMLInputElement>("textbox", { name: "Jumlah diserahkan" });
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
const send = (dialog: Dialog) => fireEvent.click(dialog.getByRole("button", { name: "Serahkan" }));
const errorsOf = (dialog: Dialog, code = "LOT-0012") => dialog.getByRole("group", { name: code }).textContent;

beforeEach(() => {
  listLots.mockResolvedValue(lotPage([wireReadyLot(), second, wireHoldLot()]));
  vi.mocked(penyerahanService.list).mockResolvedValue(documentPage([]));
});
afterEach(() => { vi.resetAllMocks(); });

describe("selection (AC13, AC15)", () => {
  it("opens one dialog for the selected RELEASE lots, and a lot that waits for its release stays out with a message", async () => {
    openPage(QC_STAFF);
    await tableRow(/LOT-0012/);
    expect(toolbar().disabled).toBe(true);
    await pick("LOT-0013");
    expect(screen.getByText("1 lot yang menunggu keputusan rilis tidak ikut.")).toBeTruthy();
    expect(toolbar().disabled).toBe(true);
    await pick("LOT-0012");
    await pick("LOT-0015");
    expect(screen.getByText(/3 lot · 3 dipilih/)).toBeTruthy();
    fireEvent.click(toolbar());
    const dialog = within(screen.getByRole("dialog", { name: "Serahkan ke Kandangan" }));
    expect(dialog.getAllByRole("group", { name: /^LOT-/ }).map((line) => line.getAttribute("aria-label"))).toEqual(["LOT-0012", "LOT-0015"]);
    expect([qtyOf(dialog).value, qtyOf(dialog, "LOT-0015").value]).toEqual(["982", "500"]);
  });

  it("AC15 two warehouses give a message and no dialog", async () => {
    listLots.mockResolvedValue(lotPage([wireReadyLot(), { ...second, destination_warehouse: FG_WAREHOUSE }]));
    openPage(QC_STAFF);
    await pick("LOT-0012");
    await pick("LOT-0015");
    expect(screen.getByText("Pilih lot dengan gudang tujuan yang sama.")).toBeTruthy();
    expect(toolbar().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Batalkan Pilihan" }));
    expect(screen.queryByText(/dipilih/)).toBeNull();
  });

  it("the header checkbox takes the whole page", async () => {
    openPage(QC_STAFF);
    await tableRow(/LOT-0012/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua di halaman ini" }));
    expect(screen.getByText(/3 dipilih/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua di halaman ini" }));
    expect(screen.queryByText(/dipilih/)).toBeNull();
  });
});

describe("Serahkan (AC14, AC16, AC17)", () => {
  it("AC16 starts with 982, sends the lot with its version, and opens the document", async () => {
    create.mockResolvedValue(documentOf());
    const store = openPage(QC_STAFF);
    const dialog = await openRow();
    expect(dialog.getByText("Dapat diserahkan 982 Pcs")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Keluarkan LOT-0012" })).toBeNull();
    expect(qtyOf(dialog).value).toBe("982");
    send(dialog);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/qc/penyerahan/$slug", params: { slug: "qch-1" } }));
    expect(create.mock.calls.map(([body]) => body)).toEqual([{ idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/), items: [{ lot_slug: "lot-0012", expected_lot_version: 4, qty: 982 }] }]);
    expect(store.get(notificationAtom)).toMatchObject({ title: "Penyerahan QCH-202612-00001 tersimpan" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC14 refuses 583 of 582 at the line, and sends nothing", async () => {
    listLots.mockResolvedValue(lotPage([wireReadyLot({ handed_over_qty: 400, available_qty: 582 })]));
    openPage(QC_STAFF);
    const dialog = await openRow();
    type(qtyOf(dialog), "583");
    send(dialog);
    await waitFor(() => expect(errorsOf(dialog)).toContain("Paling banyak 582 Pcs."));
    expect(create).not.toHaveBeenCalled();
  });

  it("AC17 refuses 10,5 for an FG warehouse at the line, and shows the FG item itself (BR13)", async () => {
    listLots.mockResolvedValue(lotPage([wireReadyLot({ available_qty: 500, destination_warehouse: FG_WAREHOUSE, ...wireItemFields({ sku: "FG01", name: "KT SAKURA", type: "FG", unit: "Pcs" }) })]));
    openPage(QC_STAFF);
    const dialog = await openRow();
    expect(screen.getByRole("dialog", { name: "Serahkan ke Gudang FG" })).toBeTruthy();
    expect(dialog.getByText("KT SAKURA")).toBeTruthy();
    expect(dialog.queryByText(/Menjadi FG/)).toBeNull();
    type(qtyOf(dialog), "10,5");
    send(dialog);
    await waitFor(() => expect(errorsOf(dialog)).toContain("Jumlah harus bilangan bulat"));
    expect(create).not.toHaveBeenCalled();
  });

  it("a removed line is not sent, and the answer of the server goes to its line with the focus", async () => {
    create.mockRejectedValue(refused(422, "VALIDATION_ERROR", "Jumlah melebihi yang dapat diserahkan", [{ path: ["items", 0, "qty"], message: "Paling banyak 300 Pcs" }]));
    openPage(QC_STAFF);
    await pick("LOT-0012");
    await pick("LOT-0015");
    fireEvent.click(toolbar());
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Keluarkan LOT-0012" }));
    send(dialog);
    await waitFor(() => expect(errorsOf(dialog, "LOT-0015")).toContain("Paling banyak 300 Pcs"));
    expect(create.mock.calls[0]![0].items).toEqual([{ lot_slug: "lot-0015", expected_lot_version: 7, qty: 500 }]);
    await waitFor(() => expect(document.activeElement).toBe(qtyOf(dialog, "LOT-0015")));
  });

  it("a stock opname shows its message in the form", async () => {
    create.mockRejectedValue(refused(409, "STOCK_WAREHOUSE_FROZEN", "Kandangan sedang stock opname SO-1."));
    openPage(QC_STAFF);
    const dialog = await openRow();
    send(dialog);
    expect(await dialog.findByText("Kandangan sedang stock opname SO-1.")).toBeTruthy();
    expect(dialog.queryByText(/Data lot berubah/)).toBeNull();
  });
});

describe("changed data (409)", () => {
  it("reads the lots again: a typed quantity stays, an untouched one follows, and the next send has the new version", async () => {
    create.mockRejectedValueOnce(refused(409, "STALE_VERSION", "Data sudah berubah")).mockResolvedValue(documentOf());
    openPage(QC_STAFF);
    await pick("LOT-0012");
    await pick("LOT-0015");
    fireEvent.click(toolbar());
    const dialog = within(screen.getByRole("dialog"));
    type(qtyOf(dialog, "LOT-0015"), "450");
    listLots.mockReset().mockResolvedValue(lotPage([wireReadyLot({ version: 5, available_qty: 582 }), { ...second, version: 8, available_qty: 400 }]));
    send(dialog);
    expect(await dialog.findByText("Data lot berubah. Periksa lagi jumlahnya.")).toBeTruthy();
    await waitFor(() => expect(qtyOf(dialog).value).toBe("582"));
    expect(qtyOf(dialog, "LOT-0015").value).toBe("450");
    await waitFor(() => expect(errorsOf(dialog, "LOT-0015")).toContain("Paling banyak 400 Pcs."));
    // One read for both lots, then the list of the page. No search per lot.
    expect(listLots.mock.calls.map(([query]) => query)).toEqual([{ lots: "lot-0012,lot-0015", take: 40 }, { page: 1, take: 25 }]);

    type(qtyOf(dialog, "LOT-0015"), "400");
    send(dialog);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls[1]![0].items).toEqual([{ lot_slug: "lot-0012", expected_lot_version: 5, qty: 582 }, { lot_slug: "lot-0015", expected_lot_version: 8, qty: 400 }]);
    expect(create.mock.calls[1]![0].idempotency_key).not.toBe(create.mock.calls[0]![0].idempotency_key);
  });

  it("reads 50 lots in two parts, because one query value holds at most 40 slugs", async () => {
    const slugs = Array.from({ length: 50 }, (_value, index) => `qcl-${String(index).padStart(36, "0")}`);
    const many = slugs.map((slug, index) => wireReadyLot({ slug, lot_code: `LOT-1${String(index).padStart(3, "0")}` }));
    create.mockRejectedValueOnce(refused(409, "STALE_VERSION", "Data sudah berubah"));
    listLots.mockResolvedValue(lotPage(many));
    openPage(QC_STAFF);
    await tableRow(/LOT-1000/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua di halaman ini" }));
    fireEvent.click(toolbar());
    const dialog = within(screen.getByRole("dialog"));
    listLots.mockImplementation(async (query) => lotPage(many.filter((_lot, index) => query?.lots?.split(",").includes(slugs[index]!) ?? true).map((lot) => ({ ...lot, version: 9 }))));
    send(dialog);
    await waitFor(() => expect(dialog.queryByText("Memuat data lot…")).toBeNull());
    expect(await dialog.findByText("Data lot berubah. Periksa lagi jumlahnya.")).toBeTruthy();
    const parts = listLots.mock.calls.flatMap(([query]) => (query?.lots ? [query.lots.split(",")] : []));
    expect(parts.map((part) => part.length)).toEqual([40, 10]);
    expect(parts.flat()).toEqual(slugs);
    create.mockResolvedValue(documentOf());
    send(dialog);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(new Set(create.mock.calls[1]![0].items.map((item) => item.expected_lot_version))).toEqual(new Set([9]));
  });

  it("a lot that left the list has nothing left, and a failed read can be tried again", async () => {
    create.mockRejectedValueOnce(refused(400, "QC_STATE_INVALID", "Lot LOT-0012 masih HOLD. Putuskan HOLD itu dulu"));
    openPage(QC_STAFF);
    const dialog = await openRow();
    listLots.mockRejectedValue(new ApiClientError(503, "x"));
    send(dialog);
    expect(await dialog.findByText("Data lot terbaru gagal dimuat.")).toBeTruthy();
    listLots.mockResolvedValue(lotPage([]));
    fireEvent.click(dialog.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(errorsOf(dialog)).toContain("Tidak ada sisa lot LOT-0012. Keluarkan lot ini."));
  });
});

describe("close and lost answer (DS-O05, DS-M07, FS12)", () => {
  it("asks before it drops a typed quantity, and closes at once without one", async () => {
    openPage(QC_STAFF);
    const dialog = await openRow();
    type(qtyOf(dialog), "400");
    fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click((await openRow()).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a lost answer locks the lines, and Kirim Ulang sends the same key and lines", async () => {
    create.mockRejectedValueOnce(lost()).mockResolvedValue(documentOf());
    openPage(QC_STAFF);
    const dialog = await openRow();
    type(qtyOf(dialog), "400");
    send(dialog);
    expect(await dialog.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(dialog.getByRole("group", { name: "LOT-0012" }).closest("fieldset")?.disabled).toBe(true);
    expect(dialog.queryByRole("button", { name: "Serahkan" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[1]![0]).toEqual(create.mock.calls[0]![0]);
  });

  it("the attempt outlives the dialog, and another row opens the same attempt", async () => {
    create.mockRejectedValueOnce(lost()).mockResolvedValue(documentOf());
    openPage(QC_STAFF);
    const dialog = await openRow();
    type(qtyOf(dialog), "400");
    send(dialog);
    await dialog.findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
    const reads = listLots.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await waitFor(() => expect(listLots.mock.calls.length).toBeGreaterThan(reads));

    const again = await openRow("LOT-0015");
    expect(again.queryByRole("group", { name: "LOT-0015" })).toBeNull();
    expect(qtyOf(again).value).toBe("400");
    fireEvent.click(again.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[1]![0]).toEqual(create.mock.calls[0]![0]);
  });

  it("a refusal after the replay check ends the uncertainty", async () => {
    create.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refused(400, "QC_DESTINATION_MISMATCH", "Satu penyerahan hanya untuk satu gudang tujuan"));
    openPage(QC_STAFF);
    const dialog = await openRow();
    send(dialog);
    fireEvent.click(await dialog.findByRole("button", { name: "Kirim Ulang" }));
    expect(await dialog.findByText("Satu penyerahan hanya untuk satu gudang tujuan")).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Serahkan" })).toBeTruthy();
  });

  // Each of these can pass later without a new lot version, so the first request can still commit.
  it.each([[409, "STOCK_WAREHOUSE_FROZEN"], [400, "FG_PAIR_INVALID"], [400, "WAREHOUSE_ARCHIVED"], [400, "WAREHOUSE_STOCK_ROLE_INVALID"]])("a %i %s does not end the uncertainty", async (status, code) => {
    create.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refused(status, code, "Belum bisa diserahkan."));
    openPage(QC_STAFF);
    const dialog = await openRow();
    send(dialog);
    fireEvent.click(await dialog.findByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(await dialog.findByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  });
});
